import { Router } from 'express';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { parseCodexJsonl } from '../parser/codex.js';
import { buildTree } from '../parser/tree-builder.js';
import { collectClaudeFamily } from '../fork-family.js';
import { getCommitsByNode } from '../commit-map.js';
import type { ConversationTree } from '../parser/tree-builder.js';
import { getCodexSessionFile } from '../codex.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

/**
 * For every node, resolve the nearest commit at-or-above it (ancestor fallback)
 * so the UI can offer a `git checkout <hash>` that reflects the code state at
 * that turn. Returns {} when no commits are recorded (the common case).
 */
function resolveNodeCommits(tree: ConversationTree, byNode: Map<string, string>): Record<string, string> {
  const commits: Record<string, string> = {};
  if (byNode.size === 0) return commits;

  const memo = new Map<string, string | null>();
  const effective = (start: string): string | null => {
    const chain: string[] = [];
    let cur: string | null = start;
    const seen = new Set<string>();
    let found: string | null = null;
    while (cur && !seen.has(cur)) {
      if (memo.has(cur)) { found = memo.get(cur)!; break; }
      const direct = byNode.get(cur);
      if (direct) { found = direct; break; }
      seen.add(cur);
      chain.push(cur);
      cur = tree.nodes[cur]?.parentId ?? null;
    }
    for (const id of chain) memo.set(id, found);
    return found;
  };

  for (const id of Object.keys(tree.nodes)) {
    const hash = effective(id);
    if (hash) commits[id] = hash;
  }
  return commits;
}

/**
 * GET /api/tree/:projectId/:sessionId
 *
 * Loads a Claude session together with its entire fork family (forks, and
 * forks-of-forks) merged into one real tree. Fork branches attach to their
 * fork-point node as additional children — no flattening, no forced sidechain.
 */
router.get('/:projectId/:sessionId', async (req, res) => {
  try {
    const { projectId, sessionId } = req.params;

    // Codex sessions: linear, no fork concept
    if (projectId.startsWith('codex:')) {
      const filePath = await getCodexSessionFile(sessionId);
      if (!filePath || !existsSync(filePath)) {
        return res.status(404).json({ error: 'Codex session not found' });
      }
      const { messages, allParents } = await parseCodexJsonl(filePath);
      const tree = buildTree(messages, allParents);
      return res.json({ ...tree, forkMap: {}, nodeSession: {}, commits: {}, baseSessionId: sessionId });
    }

    const sessionPath = join(CLAUDE_DIR, projectId, `${sessionId}.jsonl`);
    if (!existsSync(sessionPath)) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const family = await collectClaudeFamily(projectId, sessionId);
    const commits = resolveNodeCommits(family.tree, await getCommitsByNode());

    res.json({
      ...family.tree,
      forkMap: family.forkMap,
      nodeSession: Object.fromEntries(family.nodeSession),
      commits,
      baseSessionId: family.baseSessionId,
    });
  } catch (err) {
    console.error('[tree] Failed to parse session:', err);
    res.status(500).json({ error: 'Failed to parse session' });
  }
});

export default router;
