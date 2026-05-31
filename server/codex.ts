import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

const CODEX_DIR = join(homedir(), '.codex');
const SESSIONS_DIR = join(CODEX_DIR, 'sessions');
const INDEX_FILE = join(CODEX_DIR, 'session_index.jsonl');

export interface CodexSession {
  id: string;
  threadName: string;
  updatedAt: string;
  filePath: string;
  size: number;
  cwd?: string;
}

export interface CodexProject {
  id: string;
  cwd: string;
  sessionCount: number;
  sessions: CodexSession[];
}

function encodeCwd(cwd: string): string {
  return cwd.replace(/[:\\\/]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

// Cache: sessionId → filePath
let fileIndexCache: Map<string, string> | null = null;
let fileIndexTime = 0;
const CACHE_TTL = 60_000; // 1 minute

/**
 * Build an index of all session files: sessionId → filePath
 */
async function buildFileIndex(): Promise<Map<string, string>> {
  const now = Date.now();
  if (fileIndexCache && (now - fileIndexTime) < CACHE_TTL) {
    return fileIndexCache;
  }

  const index = new Map<string, string>();
  if (!existsSync(SESSIONS_DIR)) return index;

  const years = await readdir(SESSIONS_DIR).catch(() => []);
  for (const year of years) {
    const yearDir = join(SESSIONS_DIR, year);
    const months = await readdir(yearDir).catch(() => []);
    for (const month of months) {
      const monthDir = join(yearDir, month);
      const days = await readdir(monthDir).catch(() => []);
      for (const day of days) {
        const dayDir = join(monthDir, day);
        const files = await readdir(dayDir).catch(() => []);
        for (const file of files) {
          if (!file.endsWith('.jsonl')) continue;
          // Extract session ID from filename: rollout-YYYY-MM-DDTHH-MM-SS-<uuid>.jsonl
          const match = file.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/);
          if (match) {
            index.set(match[1], join(dayDir, file));
          }
        }
      }
    }
  }

  fileIndexCache = index;
  fileIndexTime = now;
  return index;
}

/**
 * Get cwd from a Codex session file (read only first line)
 */
async function getSessionCwd(filePath: string): Promise<string | null> {
  try {
    // The first line can be very large (contains system prompt), so read enough
    const fd = await import('node:fs').then(fs =>
      fs.promises.open(filePath, 'r')
    );
    const buf = Buffer.alloc(64 * 1024); // 64KB should cover the first line
    const { bytesRead } = await fd.read(buf, 0, buf.length, 0);
    await fd.close();

    const text = buf.toString('utf-8', 0, bytesRead);
    const firstLine = text.split('\n')[0];
    if (!firstLine) return null;
    const obj = JSON.parse(firstLine);
    if (obj.type === 'session_meta' && obj.payload?.cwd) {
      return obj.payload.cwd;
    }
  } catch {}
  return null;
}

/**
 * List all Codex sessions, grouped by project (cwd).
 */
export async function listCodexProjects(): Promise<CodexProject[]> {
  if (!existsSync(INDEX_FILE)) return [];

  const indexContent = await readFile(INDEX_FILE, 'utf-8');
  const indexLines = indexContent.split('\n').filter(Boolean);

  // Parse index entries
  const entries: { id: string; threadName: string; updatedAt: string }[] = [];
  for (const line of indexLines) {
    try {
      const obj = JSON.parse(line);
      if (obj.id) {
        entries.push({
          id: obj.id,
          threadName: obj.thread_name || '',
          updatedAt: obj.updated_at || '',
        });
      }
    } catch {}
  }

  // Build file index once
  const fileIndex = await buildFileIndex();

  // Resolve sessions
  const sessions: CodexSession[] = [];
  for (const entry of entries) {
    const filePath = fileIndex.get(entry.id);
    if (!filePath) continue;

    const fileStat = await stat(filePath).catch(() => null);
    if (!fileStat) continue;

    const cwd = await getSessionCwd(filePath);

    sessions.push({
      id: entry.id,
      threadName: entry.threadName,
      updatedAt: entry.updatedAt,
      filePath,
      size: fileStat.size,
      cwd: cwd || undefined,
    });
  }

  // Group by cwd
  const projectMap = new Map<string, CodexProject>();
  for (const session of sessions) {
    const cwd = session.cwd || 'unknown';
    const projectId = encodeCwd(cwd);

    if (!projectMap.has(projectId)) {
      projectMap.set(projectId, {
        id: projectId,
        cwd,
        sessionCount: 0,
        sessions: [],
      });
    }

    const project = projectMap.get(projectId)!;
    project.sessions.push(session);
    project.sessionCount++;
  }

  for (const project of projectMap.values()) {
    project.sessions.sort((a, b) =>
      new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  return [...projectMap.values()];
}

/**
 * Get a specific Codex session's file path by ID
 */
export async function getCodexSessionFile(sessionId: string): Promise<string | null> {
  const fileIndex = await buildFileIndex();
  return fileIndex.get(sessionId) || null;
}

export { CODEX_DIR, SESSIONS_DIR };
