import type { ConversationTree, TreeNode } from '../types';

export interface LayoutNode {
  id: string;
  node: TreeNode;
  column: number;
  row: number;
  x: number;
  y: number;
  isBranchPoint: boolean;
  isMainTrunk: boolean;
}

export interface LayoutEdge {
  fromId: string;
  toId: string;
  fromColumn: number;
  toColumn: number;
  fromRow: number;
  toRow: number;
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

/**
 * Find the main trunk: the longest path from any root to any leaf.
 * Uses depth-first traversal, preferring non-sidechain children.
 */
function findMainTrunk(tree: ConversationTree): string[] {
  if (tree.rootIds.length === 0) return [];

  const depths = new Map<string, number>();

  function getDepth(nodeId: string): number {
    if (depths.has(nodeId)) return depths.get(nodeId)!;
    const node = tree.nodes[nodeId];
    if (!node || node.children.length === 0) {
      depths.set(nodeId, 0);
      return 0;
    }
    const maxChildDepth = Math.max(...node.children.map(getDepth));
    depths.set(nodeId, maxChildDepth + 1);
    return maxChildDepth + 1;
  }

  for (const rootId of tree.rootIds) getDepth(rootId);

  // Pick root with greatest depth
  const startRoot = tree.rootIds.reduce((best, id) =>
    getDepth(id) > getDepth(best) ? id : best, tree.rootIds[0]);

  // Follow deepest child at each step
  const path: string[] = [];
  let current: string | undefined = startRoot;
  while (current) {
    path.push(current);
    const node: TreeNode | undefined = tree.nodes[current];
    if (!node || node.children.length === 0) break;
    current = node.children.reduce((best: string, id: string) => {
      const bestDepth = getDepth(best);
      const idDepth = getDepth(id);
      if (idDepth > bestDepth) return id;
      if (idDepth === bestDepth && tree.nodes[best]?.isSidechain && !tree.nodes[id]?.isSidechain) return id;
      return best;
    }, node.children[0]);
  }
  return path;
}

/**
 * Compute the full graph layout.
 * 1. Find main trunk → column 0
 * 2. DFS from trunk branch points, assign branches to columns 1, 2, ...
 * 3. Assign row indices in DFS order (main trunk first, then branches)
 */
export function computeLayout(tree: ConversationTree): GraphLayout {
  if (Object.keys(tree.nodes).length === 0) {
    return { nodes: [], edges: [], maxColumn: 0, totalRows: 0 };
  }

  const mainTrunk = findMainTrunk(tree);
  const mainTrunkSet = new Set(mainTrunk);

  // Assign columns: main trunk = 0, branches get incrementing columns
  const columnMap = new Map<string, number>();
  let nextColumn = 1;

  // All nodes in order (main trunk first, then branches in DFS order)
  const orderedNodes: string[] = [];
  const visited = new Set<string>();

  // Place main trunk
  for (const id of mainTrunk) {
    columnMap.set(id, 0);
    orderedNodes.push(id);
    visited.add(id);
  }

  // Now DFS from each branch point on the main trunk
  for (const trunkId of mainTrunk) {
    const node = tree.nodes[trunkId];
    if (!node || node.children.length <= 1) continue;

    // Children not on main trunk are branches
    const branchChildren = node.children.filter(id => !mainTrunkSet.has(id));
    for (const branchStart of branchChildren) {
      if (visited.has(branchStart)) continue;
      const branchColumn = nextColumn++;
      // DFS this branch
      const stack = [branchStart];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (visited.has(current)) continue;
        visited.add(current);
        columnMap.set(current, branchColumn);
        orderedNodes.push(current);
        const currentNode = tree.nodes[current];
        if (currentNode) {
          // Push children in reverse so first child is processed first
          for (let i = currentNode.children.length - 1; i >= 0; i--) {
            if (!visited.has(currentNode.children[i])) {
              stack.push(currentNode.children[i]);
            }
          }
        }
      }
    }
  }

  // Handle any remaining unvisited nodes (disconnected roots, etc.)
  for (const rootId of tree.rootIds) {
    if (visited.has(rootId)) continue;
    const branchColumn = nextColumn++;
    const stack = [rootId];
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      columnMap.set(current, branchColumn);
      orderedNodes.push(current);
      const currentNode = tree.nodes[current];
      if (currentNode) {
        for (let i = currentNode.children.length - 1; i >= 0; i--) {
          if (!visited.has(currentNode.children[i])) {
            stack.push(currentNode.children[i]);
          }
        }
      }
    }
  }

  // Now we need to reorder: we want a visual order where branch nodes
  // appear right after their branch point (interleaved with main trunk).
  // Strategy: walk main trunk, and after each branch point insert branch nodes.
  const finalOrder: string[] = [];
  const branchNodes = new Map<string, string[][]>(); // trunkNodeId -> [branch1Nodes, branch2Nodes, ...]

  // Group branch nodes by their branch point (parent on trunk)
  for (const trunkId of mainTrunk) {
    const node = tree.nodes[trunkId];
    if (!node || node.children.length <= 1) continue;
    const branches: string[][] = [];
    const branchChildren = node.children.filter(id => !mainTrunkSet.has(id));
    for (const branchStart of branchChildren) {
      // Collect all nodes in this branch (DFS order)
      const branchList: string[] = [];
      const bStack = [branchStart];
      const bVisited = new Set<string>();
      while (bStack.length > 0) {
        const c = bStack.pop()!;
        if (bVisited.has(c) || mainTrunkSet.has(c)) continue;
        bVisited.add(c);
        branchList.push(c);
        const cn = tree.nodes[c];
        if (cn) {
          for (let i = cn.children.length - 1; i >= 0; i--) {
            bStack.push(cn.children[i]);
          }
        }
      }
      if (branchList.length > 0) branches.push(branchList);
    }
    if (branches.length > 0) branchNodes.set(trunkId, branches);
  }

  // Build final order: trunk node, then its branches interleaved
  for (const trunkId of mainTrunk) {
    finalOrder.push(trunkId);
    const branches = branchNodes.get(trunkId);
    if (branches) {
      for (const branch of branches) {
        for (const id of branch) {
          finalOrder.push(id);
        }
      }
    }
  }

  // Add any remaining nodes not yet in finalOrder
  const finalSet = new Set(finalOrder);
  for (const id of orderedNodes) {
    if (!finalSet.has(id)) {
      finalOrder.push(id);
    }
  }

  // Assign rows based on final order
  const rowMap = new Map<string, number>();
  finalOrder.forEach((id, idx) => rowMap.set(id, idx));

  // Build layout nodes
  const layoutNodes: LayoutNode[] = finalOrder.map((id, row) => {
    const node = tree.nodes[id];
    const column = columnMap.get(id) || 0;
    return {
      id,
      node,
      column,
      row,
      x: column * COLUMN_WIDTH + NODE_OFFSET_X,
      y: row * ROW_HEIGHT,
      isBranchPoint: node.children.length > 1,
      isMainTrunk: mainTrunkSet.has(id),
    };
  });

  // Build edges
  const edges: LayoutEdge[] = [];
  for (const id of finalOrder) {
    const node = tree.nodes[id];
    if (!node) continue;
    for (const childId of node.children) {
      const fromCol = columnMap.get(id) || 0;
      const toCol = columnMap.get(childId) || 0;
      const fromRow = rowMap.get(id) || 0;
      const toRow = rowMap.get(childId) || 0;
      edges.push({ fromId: id, toId: childId, fromColumn: fromCol, toColumn: toCol, fromRow: fromRow, toRow: toRow });
    }
  }

  return {
    nodes: layoutNodes,
    edges,
    maxColumn: nextColumn - 1,
    totalRows: finalOrder.length,
  };
}
