import { Router } from 'express';
import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { listCodexProjects } from '../codex.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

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

      sessions.push({
        id: sessionId,
        file,
        size: fileStat.size,
        lastModified: fileStat.mtime.toISOString(),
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
