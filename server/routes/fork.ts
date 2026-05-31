import { Router } from 'express';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';
import { findCommitForNode } from '../commit-map.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

/**
 * POST /api/fork
 * Body: { projectId, sessionId, nodeId }
 *
 * Creates a new session JSONL file containing all messages
 * from root to the specified node. The user can then resume
 * from this point with `claude --resume <new-session-id>`.
 *
 * If a git auto-commit exists for this node, also checks out
 * a new branch at that commit.
 */
router.post('/', async (req, res) => {
  try {
    const { projectId, sessionId, nodeId } = req.body;

    if (!projectId || !sessionId || !nodeId) {
      return res.status(400).json({ error: '缺少参数: projectId, sessionId, nodeId' });
    }

    const filePath = join(CLAUDE_DIR, projectId, `${sessionId}.jsonl`);
    if (!existsSync(filePath)) {
      return res.status(404).json({ error: '会话文件不存在' });
    }

    // Read all lines and index by uuid
    const content = await readFile(filePath, 'utf-8');
    const lines = content.split('\n').filter(Boolean);

    const lineByUuid = new Map<string, string>();
    const parentMap = new Map<string, string | null>();

    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj.uuid) {
          lineByUuid.set(obj.uuid, line);
          parentMap.set(obj.uuid, obj.parentUuid || null);
        }
      } catch {}
    }

    if (!lineByUuid.has(nodeId)) {
      return res.status(404).json({ error: '目标节点不存在' });
    }

    // Walk from nodeId back to root
    const pathIds: string[] = [];
    let current: string | null = nodeId;
    const visited = new Set<string>();
    while (current) {
      if (visited.has(current)) break;
      visited.add(current);
      pathIds.unshift(current);
      current = parentMap.get(current) || null;
    }

    // Build new session content
    const newSessionId = randomUUID();
    const outputLines: string[] = [];

    for (const id of pathIds) {
      const rawLine = lineByUuid.get(id);
      if (!rawLine) continue;
      try {
        const obj = JSON.parse(rawLine);
        obj.sessionId = newSessionId;
        outputLines.push(JSON.stringify(obj));
      } catch {
        outputLines.push(rawLine);
      }
    }

    // Write new session file
    const newFilePath = join(CLAUDE_DIR, projectId, `${newSessionId}.jsonl`);
    const metadataLine = JSON.stringify({
      type: 'fork-metadata',
      sourceSessionId: sessionId,
      sourceNodeId: nodeId,
      timestamp: new Date().toISOString(),
    });
    await writeFile(newFilePath, metadataLine + '\n' + outputLines.join('\n') + '\n', 'utf-8');

    // Try git checkout if auto-commit exists for this node
    let gitBranch: string | null = null;
    let gitSwitched = false;

    let cwd = '';
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj.cwd) { cwd = obj.cwd; break; }
      } catch {}
    }

    if (cwd && existsSync(join(cwd, '.git'))) {
      const commitHash = await findCommitForNode(sessionId, nodeId);
      if (commitHash) {
        try {
          // Stash uncommitted changes if any
          const status = execSync('git status --porcelain', { cwd, encoding: 'utf-8' }).trim();
          if (status.length > 0) {
            execSync('git stash push -m "chatfork: auto-stash before fork checkout"', { cwd, encoding: 'utf-8' });
          }

          const branchName = `chatfork/${newSessionId.slice(0, 8)}`;
          execSync(`git checkout -b ${branchName} ${commitHash}`, { cwd, encoding: 'utf-8' });
          gitBranch = branchName;
          gitSwitched = true;
          console.log(`[fork] checked out branch ${branchName} at ${commitHash.slice(0, 8)}`);
        } catch (err: any) {
          console.error('[fork] git checkout failed:', err.message);
        }
      }
    }

    res.json({
      success: true,
      newSessionId,
      messageCount: outputLines.length,
      resumeCommand: `claude --resume ${newSessionId}`,
      filePath: newFilePath,
      gitBranch,
      gitSwitched,
    });
  } catch (err) {
    console.error('Fork error:', err);
    res.status(500).json({ error: 'Fork 失败' });
  }
});

export default router;
