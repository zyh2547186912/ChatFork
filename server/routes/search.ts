import { Router } from 'express';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

interface SearchResult {
  projectId: string;
  sessionId: string;
  nodeId: string;
  role: string;
  content: string;       // matched content snippet
  timestamp: string;
  matchContext: string;  // surrounding text around match
}

/**
 * GET /api/search?q=keyword&project=optional-project-filter
 *
 * Search across all sessions for messages containing the keyword.
 * Returns up to 50 results with context.
 */
router.get('/', async (req, res) => {
  try {
    const query = (req.query.q as string || '').trim();
    const projectFilter = req.query.project as string | undefined;

    if (!query || query.length < 2) {
      return res.status(400).json({ error: '搜索关键词至少 2 个字符' });
    }

    if (!existsSync(CLAUDE_DIR)) {
      return res.json({ results: [], total: 0 });
    }

    const queryLower = query.toLowerCase();
    const results: SearchResult[] = [];
    const MAX_RESULTS = 50;

    const projects = await readdir(CLAUDE_DIR);
    const targetProjects = projectFilter
      ? projects.filter(p => p === projectFilter)
      : projects.filter(p => !p.startsWith('.'));

    for (const projectId of targetProjects) {
      if (results.length >= MAX_RESULTS) break;

      const projectDir = join(CLAUDE_DIR, projectId);
      let files: string[];
      try {
        files = (await readdir(projectDir)).filter(f => f.endsWith('.jsonl'));
      } catch { continue; }

      for (const file of files) {
        if (results.length >= MAX_RESULTS) break;

        const sessionId = file.replace('.jsonl', '');
        const filePath = join(projectDir, file);

        let content: string;
        try { content = await readFile(filePath, 'utf-8'); } catch { continue; }

        const lines = content.split('\n').filter(Boolean);

        for (const line of lines) {
          if (results.length >= MAX_RESULTS) break;

          let obj: any;
          try { obj = JSON.parse(line); } catch { continue; }

          if (!obj.uuid || !obj.message) continue;

          // Extract text content
          let text = '';
          if (typeof obj.message.content === 'string') {
            text = obj.message.content;
          } else if (Array.isArray(obj.message.content)) {
            for (const block of obj.message.content) {
              if (block.type === 'text' && block.text) text += block.text + ' ';
            }
          }

          if (!text) continue;

          const textLower = text.toLowerCase();
          const matchIdx = textLower.indexOf(queryLower);
          if (matchIdx === -1) continue;

          // Extract context around match
          const contextStart = Math.max(0, matchIdx - 50);
          const contextEnd = Math.min(text.length, matchIdx + query.length + 50);
          const matchContext = (contextStart > 0 ? '...' : '') +
            text.slice(contextStart, contextEnd) +
            (contextEnd < text.length ? '...' : '');

          results.push({
            projectId,
            sessionId,
            nodeId: obj.uuid,
            role: obj.message.role || obj.type,
            content: text.slice(0, 200),
            timestamp: obj.timestamp || '',
            matchContext,
          });
        }
      }
    }

    res.json({ results, total: results.length, query });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: '搜索失败' });
  }
});

export default router;
