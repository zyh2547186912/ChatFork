import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { parseJsonl } from './parser/jsonl.js';
import { buildTree } from './parser/tree-builder.js';
import type { ConversationTree } from './parser/tree-builder.js';
import type { RawMessage } from './parser/jsonl.js';

const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

export interface ClaudeFamily {
  /** The ultimate non-fork ancestor session id */
  baseSessionId: string;
  /** Full merged tree (base + every related fork as branches) */
  tree: ConversationTree;
  /** uuid → original JSONL line, for full-fidelity conversion */
  rawByUuid: Map<string, string>;
  /** All session files that contributed to the tree */
  sessionIds: string[];
  /** uuid → the session that first contributed it (base wins for shared nodes) */
  nodeSession: Map<string, string>;
  /** fork-point nodeId → fork session ids that branch from it */
  forkMap: Record<string, string[]>;
}

export interface LeafPath {
  leafId: string;
  /** Ordered uuids from root to this leaf */
  uuids: string[];
}

/** Read and parse only the first line of a session file. */
async function readFirstObj(filePath: string): Promise<any | null> {
  try {
    const content = await readFile(filePath, 'utf-8');
    const firstLine = content.split('\n')[0];
    if (!firstLine) return null;
    return JSON.parse(firstLine);
  } catch {
    return null;
  }
}

/**
 * Walk up the fork chain to the ultimate non-fork session.
 * A fork file's first line is { type: 'fork-metadata', sourceSessionId, ... }.
 */
async function resolveBaseSession(projectId: string, sessionId: string): Promise<string> {
  const visited = new Set<string>();
  let current = sessionId;
  while (!visited.has(current)) {
    visited.add(current);
    const obj = await readFirstObj(join(CLAUDE_DIR, projectId, `${current}.jsonl`));
    if (obj?.type === 'fork-metadata' && obj.sourceSessionId) {
      current = obj.sourceSessionId;
    } else {
      break;
    }
  }
  return current;
}

/**
 * Collect the base session plus every fork that transitively descends from it
 * (fork of a fork is included). Also returns each fork's branch point.
 */
async function collectFamilySessionIds(projectId: string, baseId: string): Promise<{
  sessionIds: string[];
  forkPoint: Map<string, string>; // forkSessionId → sourceNodeId
}> {
  const projectDir = join(CLAUDE_DIR, projectId);
  const files = await readdir(projectDir).catch(() => []);
  const jsonlFiles = files.filter(f => f.endsWith('.jsonl'));

  // sessionId → its immediate source (only for forks)
  const forkSource = new Map<string, string>();
  const forkPoint = new Map<string, string>();
  for (const file of jsonlFiles) {
    const sid = file.replace(/\.jsonl$/, '');
    if (sid === baseId) continue;
    const obj = await readFirstObj(join(projectDir, file));
    if (obj?.type === 'fork-metadata' && obj.sourceSessionId) {
      forkSource.set(sid, obj.sourceSessionId);
      if (obj.sourceNodeId) forkPoint.set(sid, obj.sourceNodeId);
    }
  }

  // BFS outward from the base, pulling in any fork whose source is in the family
  const family = new Set<string>([baseId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [sid, src] of forkSource) {
      if (!family.has(sid) && family.has(src)) {
        family.add(sid);
        changed = true;
      }
    }
  }

  return { sessionIds: [...family], forkPoint };
}

/**
 * Load a Claude session and all of its forks, merged into a single tree.
 * Forks are stored as separate JSONL files that share the pre-fork uuids,
 * so de-duping by uuid and feeding everything through buildTree reconstructs
 * the full branching structure.
 */
export async function collectClaudeFamily(projectId: string, sessionId: string): Promise<ClaudeFamily> {
  const baseSessionId = await resolveBaseSession(projectId, sessionId);
  const { sessionIds, forkPoint } = await collectFamilySessionIds(projectId, baseSessionId);

  const combinedMessages: RawMessage[] = [];
  const combinedParents = new Map<string, string | null>();
  const rawByUuid = new Map<string, string>();
  const nodeSession = new Map<string, string>();
  const seen = new Set<string>();

  // base session is first in sessionIds, so shared pre-fork nodes are attributed
  // to the base and only fork-unique nodes get the fork's session id.
  for (const sid of sessionIds) {
    const filePath = join(CLAUDE_DIR, projectId, `${sid}.jsonl`);
    if (!existsSync(filePath)) continue;

    const { messages, allParents, rawByUuid: raw } = await parseJsonl(filePath);

    for (const [uuid, parent] of allParents) {
      if (!combinedParents.has(uuid)) combinedParents.set(uuid, parent);
    }
    for (const [uuid, line] of raw) {
      if (!rawByUuid.has(uuid)) rawByUuid.set(uuid, line);
    }
    for (const msg of messages) {
      if (msg.uuid && !seen.has(msg.uuid)) {
        seen.add(msg.uuid);
        nodeSession.set(msg.uuid, sid);
        combinedMessages.push(msg);
      }
    }
  }

  // forkMap: fork-point node → the fork sessions that branch from it
  const forkMap: Record<string, string[]> = {};
  for (const [forkSid, pointId] of forkPoint) {
    if (!sessionIds.includes(forkSid)) continue;
    (forkMap[pointId] ||= []).push(forkSid);
  }

  const tree = buildTree(combinedMessages, combinedParents);
  return { baseSessionId, tree, rawByUuid, sessionIds, nodeSession, forkMap };
}

/**
 * Enumerate every root→leaf path in the tree. Each leaf (a node with no
 * children) is the tip of one linear conversation branch.
 */
export function enumerateLeafPaths(tree: ConversationTree): LeafPath[] {
  const leaves: string[] = [];
  for (const id of Object.keys(tree.nodes)) {
    if (tree.nodes[id].children.length === 0) leaves.push(id);
  }

  const paths: LeafPath[] = [];
  for (const leafId of leaves) {
    const uuids: string[] = [];
    const guard = new Set<string>();
    let current: string | null = leafId;
    while (current && !guard.has(current)) {
      guard.add(current);
      uuids.unshift(current);
      current = tree.nodes[current]?.parentId ?? null;
    }
    paths.push({ leafId, uuids });
  }

  return paths;
}
