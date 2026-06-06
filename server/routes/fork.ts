import { Router } from 'express';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolveCommitForChain } from '../commit-map.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

/**
 * POST /api/fork
 * Body: { projectId, sessionId, nodeId }
 *
 * Creates a new session JSONL file containing all messages from root to the
 * specified node. The user resumes with `claude --resume <new-session-id>`.
 *
 * The code itself is a single shared working tree — we do NOT auto-checkout.
 * Instead, if an auto-commit anchor exists at/above the fork point, we return
 * copy-paste git commands so the user decides when to align the working tree.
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

    // Resolve the closest commit at/above the fork point (ancestor fallback).
    // chain is nearest-first: [nodeId, parent, ..., root].
    const ancestorChain = [...pathIds].reverse();
    const resolved = await resolveCommitForChain(ancestorChain);

    let cwd = '';
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj.cwd) { cwd = obj.cwd; break; }
      } catch {}
    }

    const branchName = `chatfork/${newSessionId.slice(0, 8)}`;
    const gitCommands: string[] = [];
    if (resolved) {
      gitCommands.push(`git stash push -u -m "wip before chatfork branch"   # 仅当工作区有未提交改动`);
      gitCommands.push(`git checkout -b ${branchName} ${resolved.commit}`);
    }

    res.json({
      success: true,
      newSessionId,
      messageCount: outputLines.length,
      resumeCommand: `claude --resume ${newSessionId}`,
      filePath: newFilePath,
      cwd: cwd || null,
      targetCommit: resolved?.commit || null,
      gitBranch: resolved ? branchName : null,
      gitCommands,
    });
  } catch (err) {
    console.error('Fork error:', err);
    res.status(500).json({ error: 'Fork 失败' });
  }
});

export default router;

