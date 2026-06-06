import { Router } from 'express';
import { readFile, writeFile, appendFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execSync } from 'node:child_process';
import { convertClaudeToCodex, convertCodexToClaude } from '../convert.js';
import { getCodexSessionFile } from '../codex.js';
import { collectClaudeFamily, enumerateLeafPaths, type LeafPath } from '../fork-family.js';
import type { ConversationTree } from '../parser/tree-builder.js';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');
const CODEX_SESSIONS_DIR = join(homedir(), '.codex', 'sessions');
const CODEX_INDEX = join(homedir(), '.codex', 'session_index.jsonl');
const CODEX_DB = join(homedir(), '.codex', 'state_5.sqlite');

interface SessionResult {
  newSessionId: string;
  resumeCommand: string;
  filePath: string;
  label: string;
  messageCount: number;
}

/**
 * POST /api/convert
 * Body: { projectId, sessionId, direction }
 */
router.post('/', async (req, res) => {
  try {
    const { projectId, sessionId, direction } = req.body;

    if (!projectId || !sessionId || !direction) {
      return res.status(400).json({ error: '缺少参数: projectId, sessionId, direction' });
    }

    if (direction === 'claude-to-codex') {
      return handleClaudeToCodex(projectId, sessionId, res);
    } else if (direction === 'codex-to-claude') {
      return handleCodexToClaude(projectId, sessionId, res);
    } else {
      return res.status(400).json({ error: 'direction 必须是 claude-to-codex 或 codex-to-claude' });
    }
  } catch (err: any) {
    console.error('[convert] error:', err.message);
    res.status(500).json({ error: '转换失败: ' + err.message });
  }
});

/**
 * Claude → Codex. Since Codex sessions are linear (no fork concept), the full
 * tree is exported as one resumable Codex session per root→leaf branch.
 */
async function handleClaudeToCodex(projectId: string, sessionId: string, res: any) {
  const family = await collectClaudeFamily(projectId, sessionId);
  const paths = enumerateLeafPaths(family.tree);
  if (paths.length === 0) {
    return res.status(404).json({ error: '会话为空或无法解析' });
  }

  const now = new Date();
  const sessions: SessionResult[] = [];
  const threadRows: ThreadRow[] = [];

  for (const path of paths) {
    const lines = path.uuids
      .map(u => family.rawByUuid.get(u))
      .filter((l): l is string => Boolean(l));
    if (lines.length === 0) continue;

    const pathJsonl = lines.join('\n') + '\n';
    const newSessionId = randomUUID();
    const codexJsonl = convertClaudeToCodex(pathJsonl, newSessionId);

    const written = await writeCodexSession({
      codexJsonl,
      newSessionId,
      sourceSessionId: family.baseSessionId,
      infoJsonl: pathJsonl,
      now,
    });
    threadRows.push(written.threadRow);

    sessions.push({
      newSessionId: written.newSessionId,
      resumeCommand: written.resumeCommand,
      filePath: written.filePath,
      label: pathLabel(family.tree, path),
      messageCount: lines.length,
    });
  }

  // One subprocess for all rows instead of one per branch
  await insertCodexThreads(threadRows, now);

  res.json({
    success: true,
    direction: 'claude-to-codex',
    branchCount: sessions.length,
    sessions,
  });
}

async function handleCodexToClaude(projectId: string, sessionId: string, res: any) {
  const filePath = await getCodexSessionFile(sessionId);
  if (!filePath || !existsSync(filePath)) {
    return res.status(404).json({ error: 'Codex 会话文件不存在' });
  }

  const codexJsonl = await readFile(filePath, 'utf-8');

  const newSessionId = randomUUID();
  const { jsonl: claudeJsonl } = convertCodexToClaude(codexJsonl, newSessionId);

  let claudeProjectId = projectId;
  if (claudeProjectId.startsWith('codex:')) {
    claudeProjectId = projectId.slice(6);
  }

  const claudeDir = join(CLAUDE_DIR, claudeProjectId);
  if (!existsSync(claudeDir)) mkdirSync(claudeDir, { recursive: true });
  const targetPath = join(claudeDir, `${newSessionId}.jsonl`);
  await writeFile(targetPath, claudeJsonl, 'utf-8');

  const messageCount = claudeJsonl.split('\n').filter(Boolean).length;

  // Codex sessions are linear, so there is always exactly one branch.
  res.json({
    success: true,
    direction: 'codex-to-claude',
    branchCount: 1,
    sessions: [{
      newSessionId,
      resumeCommand: `claude --resume ${newSessionId}`,
      filePath: targetPath,
      label: '会话',
      messageCount,
    }],
  });
}

// --- Helpers ---

interface ThreadRow {
  id: string;
  rolloutPath: string;
  cwd: string;
  title: string;
  firstUserMessage: string;
}

interface CodexWriteResult {
  newSessionId: string;
  resumeCommand: string;
  filePath: string;
  threadRow: ThreadRow;
}

/** Write one Codex rollout file + index entry; return the data needed for the DB row. */
async function writeCodexSession(opts: {
  codexJsonl: string;
  newSessionId: string;
  sourceSessionId: string;
  infoJsonl: string;
  now: Date;
}): Promise<CodexWriteResult> {
  const { codexJsonl, newSessionId, sourceSessionId, infoJsonl, now } = opts;

  const dateStr = now.toISOString().replace(/:/g, '-').replace(/\..+/, '');
  const fileName = `rollout-${dateStr}-${newSessionId}.jsonl`;

  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dir = join(CODEX_SESSIONS_DIR, year, month, day);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const targetPath = join(dir, fileName);
  await writeFile(targetPath, codexJsonl, 'utf-8');

  // Append to session_index.jsonl (Codex uses 7-digit fractional seconds)
  const pad7 = (n: number) => String(n).padStart(7, '0');
  const updatedAt = now.toISOString().replace(/\.(\d+)Z/, (_, f) => `.${pad7(Number(f))}Z`);
  await appendFile(CODEX_INDEX, JSON.stringify({
    id: newSessionId,
    thread_name: `ChatFork import: ${sourceSessionId.slice(0, 8)}`,
    updated_at: updatedAt,
  }) + '\n', 'utf-8');

  const { cwd, firstUserMsg } = extractInfo(infoJsonl);

  return {
    newSessionId,
    resumeCommand: `codex resume ${newSessionId}`,
    filePath: targetPath,
    threadRow: {
      id: newSessionId,
      rolloutPath: targetPath,
      cwd: cwd || '',
      title: firstUserMsg?.slice(0, 100) || 'ChatFork import',
      firstUserMessage: firstUserMsg || '',
    },
  };
}

function extractInfo(jsonl: string): { cwd: string; firstUserMsg: string | null } {
  let cwd = '';
  let firstUserMsg: string | null = null;
  for (const line of jsonl.split('\n')) {
    try {
      const obj = JSON.parse(line);
      if (obj.cwd && !cwd) cwd = obj.cwd;
      if (!firstUserMsg && obj.message?.role === 'human') {
        firstUserMsg = typeof obj.message.content === 'string'
          ? obj.message.content
          : Array.isArray(obj.message.content)
            ? obj.message.content.find((b: any) => b.type === 'text')?.text || ''
            : '';
      }
      if (cwd && firstUserMsg) break;
    } catch {}
  }
  return { cwd, firstUserMsg };
}

/** Label a branch by its last user message (falls back to the leaf content). */
function pathLabel(tree: ConversationTree, path: LeafPath): string {
  const clean = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, 36);

  for (let i = path.uuids.length - 1; i >= 0; i--) {
    const node = tree.nodes[path.uuids[i]];
    if (node && (node.role === 'human' || node.role === 'user') && node.content.trim()) {
      return clean(node.content);
    }
  }
  const leaf = tree.nodes[path.leafId];
  return (leaf?.content ? clean(leaf.content) : '') || '分支';
}

/**
 * Insert all converted sessions into Codex's SQLite threads table in a single
 * subprocess. Uses node:sqlite (experimental). Best-effort: a failure here only
 * means the sessions won't show in `codex` listings — the rollout files still resume.
 */
async function insertCodexThreads(rows: ThreadRow[], now: Date): Promise<void> {
  if (rows.length === 0) return;
  if (!existsSync(CODEX_DB)) {
    console.warn('[convert] Codex SQLite db not found, skipping thread insert');
    return;
  }

  const nowSec = Math.floor(now.getTime() / 1000);
  const nowMs = now.getTime();

  const payload = rows.map(r => ({
    id: r.id,
    rolloutPath: r.rolloutPath,
    cwd: r.cwd,
    title: r.title,
    sandboxPolicy: JSON.stringify({ type: 'workspace-write', writable_roots: [r.cwd] }),
    firstUserMessage: r.firstUserMessage,
    preview: (r.firstUserMessage || '').slice(0, 200),
  }));

  // .cjs so require() works regardless of the package's "type": "module"
  const tmpFile = join(homedir(), '.codex', `_cf_insert_${Date.now()}.cjs`);
  const script = [
    `const { DatabaseSync } = require('node:sqlite');`,
    `const db = new DatabaseSync(${JSON.stringify(CODEX_DB)});`,
    `const rows = ${JSON.stringify(payload)};`,
    `const nowSec = ${nowSec}, nowMs = ${nowMs};`,
    `const stmt = db.prepare(\`INSERT INTO threads`,
    `  (id, rollout_path, created_at, updated_at, source, model_provider, cwd, title,`,
    `   sandbox_policy, approval_mode, tokens_used, has_user_event, archived, cli_version,`,
    `   first_user_message, created_at_ms, updated_at_ms, preview)`,
    `  VALUES (?, ?, ?, ?, 'cli', 'openai', ?, ?, ?, 'on-request', 0, 0, 0, '0.133.0', ?, ?, ?, ?)\`);`,
    `for (const r of rows) {`,
    `  stmt.run(r.id, r.rolloutPath, nowSec, nowSec, r.cwd, r.title, r.sandboxPolicy, r.firstUserMessage, nowMs, nowMs, r.preview);`,
    `}`,
    `db.close();`,
  ].join('\n');

  await writeFile(tmpFile, script, 'utf-8');

  try {
    execSync(`node --experimental-sqlite "${tmpFile}"`, { encoding: 'utf-8', timeout: 10000 });
    console.log(`[convert] inserted ${rows.length} thread(s) → Codex db`);
  } catch (err: any) {
    console.error('[convert] db insert failed:', err.message);
  } finally {
    await unlink(tmpFile).catch(() => {});
  }
}

export default router;
