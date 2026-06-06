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
 * Index the commit map by nodeId alone. Claude uuids are globally unique, so a
 * node's commit can be found regardless of which session committed it — this is
 * what makes commit lookup survive forks (a shared node committed under the base
 * session is still found when viewed inside a fork).
 */
export async function getCommitsByNode(): Promise<Map<string, string>> {
  const data = await loadMap();
  const byNode = new Map<string, string>();
  for (const [key, hash] of Object.entries(data)) {
    const sep = key.lastIndexOf(':');
    if (sep >= 0) byNode.set(key.slice(sep + 1), hash);
  }
  return byNode;
}

/**
 * Resolve a commit for a node, walking up its ancestor chain until one is found.
 * `chain` must be ordered nearest-first: [nodeId, parentId, ..., rootId].
 * Returns the matched node + commit, or null. A node with no commit of its own
 * falls back to the most recent committed ancestor (the code state at that turn).
 */
export async function resolveCommitForChain(chain: string[]): Promise<{ nodeId: string; commit: string } | null> {
  const byNode = await getCommitsByNode();
  for (const id of chain) {
    const commit = byNode.get(id);
    if (commit) return { nodeId: id, commit };
  }
  return null;
}

export { COMMIT_MAP_PATH };
