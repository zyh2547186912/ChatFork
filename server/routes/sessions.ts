import { Router } from 'express';
import { readdir, stat, unlink, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { listCodexProjects } from '../codex.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

interface SessionMeta {
  title: string;
  messageCount: number;
  cwd: string | null;
  forkOf: { sessionId: string; nodeId: string } | null;
}

const SKIP_TYPES = new Set(['file-history-snapshot', 'progress', 'queue-operation', 'last-prompt', 'fork-metadata']);

/** Pull readable text out of a Claude message content (string or block array). */
function firstText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    for (const b of content as any[]) {
      if (b?.type === 'text' && b.text) return b.text;
    }
  }
  return '';
}

/** Collapse whitespace and trim a derived title to a sane length. */
function cleanTitle(s: string): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, 80);
}

// mtime-keyed cache so re-listing a project doesn't re-read unchanged files.
const metaCache = new Map<string, { mtimeMs: number; meta: SessionMeta }>();

async function getClaudeSessionMeta(filePath: string, mtimeMs: number): Promise<SessionMeta> {
  const cached = metaCache.get(filePath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.meta;

  let content: string;
  try { content = await readFile(filePath, 'utf-8'); } catch {
    const empty: SessionMeta = { title: '', messageCount: 0, cwd: null, forkOf: null };
    return empty;
  }

  const lines = content.split('\n').filter(Boolean);
  let title = '';
  let messageCount = 0;
  let cwd: string | null = null;
  let forkOf: SessionMeta['forkOf'] = null;

  for (let i = 0; i < lines.length; i++) {
    let obj: any;
    try { obj = JSON.parse(lines[i]); } catch { continue; }

    if (i === 0 && obj.type === 'fork-metadata' && obj.sourceSessionId && obj.sourceNodeId) {
      forkOf = { sessionId: obj.sourceSessionId, nodeId: obj.sourceNodeId };
      continue;
    }
    if (!cwd && obj.cwd) cwd = obj.cwd;
    if (!obj.uuid || SKIP_TYPES.has(obj.type) || !obj.message) continue;

    messageCount++;
    if (!title && obj.message.role === 'user') {
      const t = cleanTitle(firstText(obj.message.content));
      // skip tool-result-only / empty user turns
      if (t) title = t;
    }
  }

  const meta: SessionMeta = { title, messageCount, cwd, forkOf };
  metaCache.set(filePath, { mtimeMs, meta });
  return meta;
}

router.get('/:projectId', async (req, res) => {
  try {
    const projectId = req.params.projectId;

    // Codex project
    if (projectId.startsWith('codex:')) {
      const codexProjectId = projectId.slice(6);
      const codexProjects = await listCodexProjects();
      const project = codexProjects.find(p => p.id === codexProjectId);
      if (!project) {
        return res.status(404).json({ error: 'Codex project not found' });
      }

      const sessions = project.sessions.map(s => ({
        id: s.id,
        file: s.filePath,
        size: s.size,
        lastModified: s.updatedAt,
        threadName: s.threadName,
        title: s.title || s.threadName || '',
        cwd: s.cwd,
        source: 'codex',
      }));

      return res.json(sessions);
    }

    // Claude Code project
    const projectDir = join(CLAUDE_DIR, projectId);
    if (!existsSync(projectDir)) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const files = await readdir(projectDir);
    const sessions = [];

    for (const file of files) {
      if (!file.endsWith('.jsonl')) continue;

      const filePath = join(projectDir, file);
      const fileStat = await stat(filePath);
      const sessionId = file.replace('.jsonl', '');
      const meta = await getClaudeSessionMeta(filePath, fileStat.mtimeMs);

      sessions.push({
        id: sessionId,
        file,
        size: fileStat.size,
        lastModified: fileStat.mtime.toISOString(),
        title: meta.title,
        messageCount: meta.messageCount,
        cwd: meta.cwd || undefined,
        forkOf: meta.forkOf || undefined,
        isFork: !!meta.forkOf,
        source: 'claude',
      });
    }

    sessions.sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime());
    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: 'Failed to list sessions' });
  }
});

/**
 * DELETE /api/sessions/:projectId/:sessionId
 * Deletes a session JSONL file (Claude Code only)
 */
router.delete('/:projectId/:sessionId', async (req, res) => {
  try {
    const { projectId, sessionId } = req.params;

    if (projectId.startsWith('codex:')) {
      return res.status(400).json({ error: 'Codex 会话不支持从此处删除' });
    }

    const filePath = join(CLAUDE_DIR, projectId, `${sessionId}.jsonl`);

    if (!existsSync(filePath)) {
      return res.status(404).json({ error: '会话文件不存在' });
    }

    await unlink(filePath);
    res.json({ success: true, deleted: sessionId });
  } catch (err) {
    res.status(500).json({ error: '删除失败' });
  }
});

export default router;
