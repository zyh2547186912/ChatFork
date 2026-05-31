import { Router } from 'express';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { parseJsonl } from '../parser/jsonl.js';
import { parseCodexJsonl } from '../parser/codex.js';
import { buildTree } from '../parser/tree-builder.js';
import type { ConversationTree, TreeNode } from '../parser/tree-builder.js';
import { getCodexSessionFile } from '../codex.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

interface ForkInfo {
  forkSessionId: string;
  sourceNodeId: string;
}

/**
 * Scan sibling session files for fork-metadata lines that reference this session.
 * Returns fork info list.
 */
async function findForks(projectId: string, sessionId: string): Promise<ForkInfo[]> {
  const projectDir = join(CLAUDE_DIR, projectId);
  const forks: ForkInfo[] = [];

  try {
    const files = await readdir(projectDir);
    const jsonlFiles = files.filter(f => f.endsWith('.jsonl') && f !== `${sessionId}.jsonl`);

    for (const file of jsonlFiles) {
      try {
        const content = await readFile(join(projectDir, file), 'utf-8');
        const lines = content.split('\n').slice(0, 5);
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const obj = JSON.parse(line);
            if (obj.type === 'fork-metadata' && obj.sourceSessionId === sessionId && obj.sourceNodeId) {
              forks.push({
                forkSessionId: file.replace('.jsonl', ''),
                sourceNodeId: obj.sourceNodeId,
              });
            }
          } catch {}
        }
      } catch {}
    }
  } catch {}

  return forks;
}

/**
 * Merge fork session messages into the main tree.
 * For each fork, parse its JSONL and find messages that don't exist in the main tree.
 * These new messages are attached as children of the fork point node.
 */
async function mergeForkBranches(
  tree: ConversationTree,
  forks: ForkInfo[],
  projectId: string
): Promise<{ tree: ConversationTree; forkMap: Record<string, string[]> }> {
  const forkMap: Record<string, string[]> = {};

  for (const fork of forks) {
    // Record in forkMap
    if (!forkMap[fork.sourceNodeId]) forkMap[fork.sourceNodeId] = [];
    forkMap[fork.sourceNodeId].push(fork.forkSessionId);

    // Parse the fork session
    const forkFilePath = join(CLAUDE_DIR, projectId, `${fork.forkSessionId}.jsonl`);
    if (!existsSync(forkFilePath)) continue;

    try {
      const { messages, allParents } = await parseJsonl(forkFilePath);

      // Find messages in the fork that are NOT in the main tree
      // These are the "new" messages added after forking
      const newMessages = messages.filter(msg => msg.uuid && !tree.nodes[msg.uuid]);

      if (newMessages.length === 0) continue;

      // Build nodes for the new messages
      const newNodeIds = new Set(newMessages.map(m => m.uuid));

      for (const msg of newMessages) {
        if (!msg.uuid) continue;

        // Extract content (reuse the same logic as tree-builder)
        let content = '';
        let thinking: string | undefined;
        let toolUse: { name: string; input: unknown }[] | undefined;

        if (msg.message) {
          if (typeof msg.message.content === 'string') {
            content = msg.message.content;
          } else if (Array.isArray(msg.message.content)) {
            const blocks = msg.message.content as any[];
            const texts: string[] = [];
            const tools: { name: string; input: unknown }[] = [];
            for (const block of blocks) {
              if (block.type === 'text' && block.text) texts.push(block.text);
              else if (block.type === 'thinking' && block.thinking) thinking = block.thinking;
              else if (block.type === 'tool_use' && block.name) tools.push({ name: block.name, input: block.input });
            }
            content = texts.join('');
            if (tools.length > 0) toolUse = tools;
          }
        }

        const tokens = msg.message?.usage
          ? { input: msg.message.usage.input_tokens, output: msg.message.usage.output_tokens }
          : undefined;

        // Determine parent: if parentUuid exists in main tree, use it.
        // If parentUuid is another new message, use it.
        // Otherwise, fall back to the fork source node.
        let parentId: string | null = null;
        if (msg.parentUuid) {
          if (tree.nodes[msg.parentUuid]) {
            parentId = msg.parentUuid;
          } else if (newNodeIds.has(msg.parentUuid)) {
            parentId = msg.parentUuid;
          } else {
            // Walk up allParents to find a node in the main tree
            let walk: string | null = msg.parentUuid;
            const visited = new Set<string>();
            while (walk) {
              if (tree.nodes[walk]) { parentId = walk; break; }
              if (visited.has(walk)) break;
              visited.add(walk);
              walk = allParents.get(walk) || null;
            }
            if (!parentId) parentId = fork.sourceNodeId;
          }
        } else {
          parentId = fork.sourceNodeId;
        }

        const newNode: TreeNode = {
          id: msg.uuid,
          parentId,
          children: [],
          role: msg.message?.role || msg.type,
          type: msg.type,
          content,
          thinking,
          toolUse,
          model: msg.message?.model,
          tokens,
          timestamp: msg.timestamp,
          isSidechain: true, // Mark fork branches as sidechains
        };

        tree.nodes[msg.uuid] = newNode;
        tree.messageCount++;
        if (tokens) {
          tree.totalTokens.input += tokens.input;
          tree.totalTokens.output += tokens.output;
        }
      }

      // Build parent-child relationships for new nodes
      for (const msg of newMessages) {
        if (!msg.uuid) continue;
        const node = tree.nodes[msg.uuid];
        if (node.parentId && tree.nodes[node.parentId]) {
          // Avoid duplicate children
          if (!tree.nodes[node.parentId].children.includes(node.id)) {
            tree.nodes[node.parentId].children.push(node.id);
          }
        }
      }
    } catch {}
  }

  return { tree, forkMap };
}

router.get('/:projectId/:sessionId', async (req, res) => {
  try {
    const { projectId, sessionId } = req.params;

    // Codex session
    if (projectId.startsWith('codex:')) {
      const filePath = await getCodexSessionFile(sessionId);
      if (!filePath || !existsSync(filePath)) {
        return res.status(404).json({ error: 'Codex session not found' });
      }

      const { messages, allParents } = await parseCodexJsonl(filePath);
      const tree = buildTree(messages, allParents);
      return res.json({ ...tree, forkMap: {} });
    }

    // Claude Code session
    const filePath = join(CLAUDE_DIR, projectId, `${sessionId}.jsonl`);

    if (!existsSync(filePath)) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const { messages, allParents } = await parseJsonl(filePath);
    const tree = buildTree(messages, allParents);

    // Find and merge fork branches
    const forks = await findForks(projectId, sessionId);
    const { tree: mergedTree, forkMap } = await mergeForkBranches(tree, forks, projectId);

    res.json({ ...mergedTree, forkMap });
  } catch (err) {
    res.status(500).json({ error: 'Failed to parse session' });
  }
});

export default router;
