import type { ConversationTree, TreeNode } from '../types';

export type BranchKind = 'trunk' | 'fork' | 'sidechain';

export interface LayoutNode {
  id: string;
  node: TreeNode;
  column: number;
  row: number;
  x: number;
  y: number;
  isBranchPoint: boolean;
  isMainTrunk: boolean;
  branchKind: BranchKind;
  branchLabel?: string;
}

export interface LayoutEdge {
  fromId: string;
  toId: string;
  fromColumn: number;
  toColumn: number;
  fromRow: number;
  toRow: number;
  kind: BranchKind;
}

export interface GraphLayout {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  maxColumn: number;
  totalRows: number;
}

export const ROW_HEIGHT = 36;
export const COLUMN_WIDTH = 20;
export const NODE_OFFSET_X = 140; // left padding for the graph lines area

export interface LayoutOptions {
  /** node ids that belong to a fork branch (owning session ≠ base session) */
  forkNodeIds?: Set<string>;
  /** node id → chip text, shown on fork branch start nodes */
  branchLabels?: Record<string, string>;
}

/**
 * git-graph style lane layout:
 *  - one node per row, in pre-order (parent above its descendants);
 *  - the "primary" child (first non-sidechain) continues on the parent's lane,
 *    so the original conversation stays a straight vertical trunk;
 *  - every other child opens a new lane to the right; that lane is recycled once
 *    its whole subtree is laid out, keeping the graph narrow like `git log --graph`.
 */
export function computeLayout(tree: ConversationTree, opts: LayoutOptions = {}): GraphLayout {
  const forkNodeIds = opts.forkNodeIds ?? new Set<string>();
  const branchLabels = opts.branchLabels ?? {};

  if (Object.keys(tree.nodes).length === 0) {
    return { nodes: [], edges: [], maxColumn: 0, totalRows: 0 };
  }

  const placements = new Map<string, { column: number; row: number }>();
  let row = 0;
  let maxColumn = 0;

  const occupied: boolean[] = [];
  const claimLane = (preferred?: number): number => {
    if (preferred !== undefined && !occupied[preferred]) {
      occupied[preferred] = true;
      if (preferred > maxColumn) maxColumn = preferred;
      return preferred;
    }
    let l = 0;
    while (occupied[l]) l++;
    occupied[l] = true;
    if (l > maxColumn) maxColumn = l;
    return l;
  };
  const release = (l: number) => { occupied[l] = false; };

  const splitChildren = (node: TreeNode): { primary: string | null; others: string[] } => {
    const children = node.children;
    if (children.length === 0) return { primary: null, others: [] };
    let pIdx = children.findIndex(c => !tree.nodes[c]?.isSidechain);
    if (pIdx < 0) pIdx = 0;
    return { primary: children[pIdx], others: children.filter((_, i) => i !== pIdx) };
  };

  const visited = new Set<string>();
  const layoutSubtree = (id: string, lane: number) => {
    if (visited.has(id)) return;
    visited.add(id);
    placements.set(id, { column: lane, row: row++ });
    const node = tree.nodes[id];
    if (!node) return;
    const { primary, others } = splitChildren(node);
    if (primary) layoutSubtree(primary, lane);
    for (const child of others) {
      const childLane = claimLane();
      layoutSubtree(child, childLane);
      release(childLane);
    }
  };

  for (const rootId of tree.rootIds) {
    if (visited.has(rootId)) continue;
    const lane = claimLane(0);
    layoutSubtree(rootId, lane);
    release(lane);
  }
  // safety net for orphan/cyclic nodes that no root reached
  for (const id of Object.keys(tree.nodes)) {
    if (visited.has(id)) continue;
    const lane = claimLane(0);
    layoutSubtree(id, lane);
    release(lane);
  }

  const kindOf = (id: string): BranchKind => {
    if (tree.nodes[id]?.isSidechain) return 'sidechain';
    if (forkNodeIds.has(id)) return 'fork';
    const col = placements.get(id)?.column ?? 0;
    return col === 0 ? 'trunk' : 'fork';
  };

  const layoutNodes: LayoutNode[] = [];
  for (const id of Object.keys(tree.nodes)) {
    const place = placements.get(id);
    if (!place) continue;
    const node = tree.nodes[id];
    layoutNodes.push({
      id,
      node,
      column: place.column,
      row: place.row,
      x: place.column * COLUMN_WIDTH + NODE_OFFSET_X,
      y: place.row * ROW_HEIGHT,
      isBranchPoint: node.children.length > 1,
      isMainTrunk: place.column === 0 && !node.isSidechain,
      branchKind: kindOf(id),
      branchLabel: branchLabels[id],
    });
  }

  const edges: LayoutEdge[] = [];
  for (const ln of layoutNodes) {
    for (const childId of ln.node.children) {
      const childPlace = placements.get(childId);
      if (!childPlace) continue;
      edges.push({
        fromId: ln.id,
        toId: childId,
        fromColumn: ln.column,
        toColumn: childPlace.column,
        fromRow: ln.row,
        toRow: childPlace.row,
        kind: kindOf(childId),
      });
    }
  }

  return { nodes: layoutNodes, edges, maxColumn, totalRows: row };
}
