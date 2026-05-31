import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

const COMMIT_MAP_PATH = join(homedir(), '.claude', 'chatfork-commits.json');

interface CommitMapData {
  [key: string]: string; // "sessionId:nodeId" → commitHash
}

let cache: CommitMapData | null = null;

async function loadMap(): Promise<CommitMapData> {
  if (cache) return cache;
  try {
    if (existsSync(COMMIT_MAP_PATH)) {
      const raw = await readFile(COMMIT_MAP_PATH, 'utf-8');
      cache = JSON.parse(raw);
      return cache!;
    }
  } catch {}
  cache = {};
  return cache;
}

async function saveMap(data: CommitMapData): Promise<void> {
  const dir = join(homedir(), '.claude');
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  await writeFile(COMMIT_MAP_PATH, JSON.stringify(data, null, 2), 'utf-8');
  cache = data;
}

export async function setCommit(sessionId: string, nodeId: string, commitHash: string): Promise<void> {
  const data = await loadMap();
  data[`${sessionId}:${nodeId}`] = commitHash;
  await saveMap(data);
}

export async function getCommit(sessionId: string, nodeId: string): Promise<string | null> {
  const data = await loadMap();
  return data[`${sessionId}:${nodeId}`] || null;
}

/**
 * Find the closest commit for a node by walking up the ancestor path.
 * Returns the commit hash for the node itself, or null if not found.
 */
export async function findCommitForNode(sessionId: string, nodeId: string): Promise<string | null> {
  return getCommit(sessionId, nodeId);
}

export { COMMIT_MAP_PATH };
