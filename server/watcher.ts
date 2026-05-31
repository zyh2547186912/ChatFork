import chokidar from 'chokidar';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { setCommit } from './commit-map.js';

const CLAUDE_PROJECTS_DIR = join(homedir(), '.claude', 'projects');

interface FileState {
  lastSize: number;
  cwd: string | null;
  sessionId: string | null;
  pendingFileChange: boolean;
  lastAssistantNodeId: string | null;
}

const fileStates = new Map<string, FileState>();

// Debounce timers per file to batch rapid changes
const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const DEBOUNCE_MS = 2000;

/**
 * Check if a directory is a git repository
 */
function isGitRepo(dir: string): boolean {
  return existsSync(join(dir, '.git'));
}

/**
 * Check if git working tree has changes to commit
 */
function hasGitChanges(cwd: string): boolean {
  try {
    const status = execSync('git status --porcelain', { cwd, encoding: 'utf-8' });
    return status.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Perform auto-commit in the project directory
 */
function autoCommit(cwd: string, sessionId: string, nodeId: string): string | null {
  try {
    if (!isGitRepo(cwd)) {
      console.log(`[watcher] skip: ${cwd} is not a git repo`);
      return null;
    }

    if (!hasGitChanges(cwd)) {
      console.log(`[watcher] skip: no changes in ${cwd}`);
      return null;
    }

    const shortNode = nodeId.slice(0, 8);
    const message = `chatfork: auto-commit after turn ${shortNode}`;

    execSync('git add -A', { cwd, encoding: 'utf-8' });
    execSync(`git commit -m "${message}"`, { cwd, encoding: 'utf-8' });

    const hash = execSync('git rev-parse HEAD', { cwd, encoding: 'utf-8' }).trim();
    console.log(`[watcher] auto-commit: ${hash.slice(0, 8)} in ${cwd} (node: ${shortNode})`);
    return hash;
  } catch (err: any) {
    console.error(`[watcher] commit failed:`, err.message);
    return null;
  }
}

/**
 * Process new lines added to a JSONL file
 */
async function processNewLines(filePath: string): Promise<void> {
  let state = fileStates.get(filePath);
  if (!state) {
    state = { lastSize: 0, cwd: null, sessionId: null, pendingFileChange: false, lastAssistantNodeId: null };
    fileStates.set(filePath, state);
  }

  let content: string;
  try {
    content = await readFile(filePath, 'utf-8');
  } catch {
    return;
  }

  const allBytes = Buffer.byteLength(content, 'utf-8');
  if (allBytes <= state.lastSize) return;

  // Get new portion of the file
  const newContent = Buffer.from(content, 'utf-8').subarray(state.lastSize).toString('utf-8');
  state.lastSize = allBytes;

  const newLines = newContent.split('\n').filter(Boolean);

  // Extract cwd and sessionId from the file if not yet known
  if (!state.cwd || !state.sessionId) {
    const fullLines = content.split('\n').filter(Boolean);
    for (const line of fullLines) {
      try {
        const obj = JSON.parse(line);
        if (obj.cwd && !state.cwd) state.cwd = obj.cwd;
        if (obj.sessionId && !state.sessionId) state.sessionId = obj.sessionId;
        if (state.cwd && state.sessionId) break;
      } catch {}
    }
  }

  // Process new lines
  for (const line of newLines) {
    try {
      const obj = JSON.parse(line);

      // Detect file-history-snapshot → files were modified
      if (obj.type === 'file-history-snapshot') {
        state.pendingFileChange = true;
      }

      // Detect assistant message completion
      if (obj.message?.role === 'assistant' && obj.uuid) {
        state.lastAssistantNodeId = obj.uuid;
      }

      // Detect a user message after an assistant message → the assistant turn is complete
      // This is a better signal that the turn is done
      if (obj.message?.role === 'user' && state.lastAssistantNodeId && state.pendingFileChange) {
        triggerCommit(filePath, state);
      }
    } catch {}
  }

  // Also trigger if we see file changes and an assistant node at end of file
  // (handles the case where the session ends without a follow-up user message)
  if (state.pendingFileChange && state.lastAssistantNodeId) {
    scheduleDebouncedCommit(filePath, state);
  }
}

function triggerCommit(filePath: string, state: FileState): void {
  // Clear any pending debounce
  const timer = debounceTimers.get(filePath);
  if (timer) {
    clearTimeout(timer);
    debounceTimers.delete(filePath);
  }
  doCommit(state);
}

function scheduleDebouncedCommit(filePath: string, state: FileState): void {
  if (debounceTimers.has(filePath)) return; // already scheduled

  const timer = setTimeout(() => {
    debounceTimers.delete(filePath);
    doCommit(state);
  }, DEBOUNCE_MS);

  debounceTimers.set(filePath, timer);
}

async function doCommit(state: FileState): Promise<void> {
  if (!state.cwd || !state.sessionId || !state.lastAssistantNodeId || !state.pendingFileChange) return;

  const nodeId = state.lastAssistantNodeId;
  const sessionId = state.sessionId;
  const cwd = state.cwd;

  // Reset state
  state.pendingFileChange = false;

  const hash = autoCommit(cwd, sessionId, nodeId);
  if (hash) {
    await setCommit(sessionId, nodeId, hash);
  }
}

/**
 * Start watching Claude session files for changes
 */
export function startWatcher(): void {
  const watchPattern = join(CLAUDE_PROJECTS_DIR, '**', '*.jsonl').replace(/\\/g, '/');

  console.log(`[watcher] monitoring: ${watchPattern}`);

  const watcher = chokidar.watch(watchPattern, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 500,
      pollInterval: 100,
    },
  });

  watcher.on('change', (filePath: string) => {
    processNewLines(filePath);
  });

  watcher.on('add', (filePath: string) => {
    // Initialize state for new files
    processNewLines(filePath);
  });

  watcher.on('error', (err) => {
    console.error('[watcher] error:', err);
  });
}
