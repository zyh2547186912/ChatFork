import { Router } from 'express';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { listCodexProjects } from '../codex.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

router.get('/', async (_req, res) => {
  try {
    const projects: { id: string; path: string; sessionCount: number; source: string }[] = [];

    // Claude Code projects
    if (existsSync(CLAUDE_DIR)) {
      const folders = await readdir(CLAUDE_DIR);
      await Promise.all(
        folders
          .filter(f => !f.startsWith('.'))
          .map(async folder => {
            const dir = join(CLAUDE_DIR, folder);
            let sessionCount = 0;
            try {
              const files = await readdir(dir);
              sessionCount = files.filter(f => f.endsWith('.jsonl')).length;
            } catch {}
            if (sessionCount > 0) {
              projects.push({
                id: folder,
                path: folder,
                sessionCount,
                source: 'claude',
              });
            }
          })
      );
    }

    // Codex projects
    try {
      const codexProjects = await listCodexProjects();
      for (const cp of codexProjects) {
        projects.push({
          id: `codex:${cp.id}`,
          path: cp.cwd,
          sessionCount: cp.sessionCount,
          source: 'codex',
        });
      }
    } catch {}

    res.json(projects);
  } catch (err) {
    res.status(500).json({ error: 'Failed to list projects' });
  }
});

export default router;
