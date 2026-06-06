import { useMemo, useRef, useEffect } from 'react';
import type { ConversationTree } from '../types';
import { computeLayout, ROW_HEIGHT } from '../utils/layout';
import GraphNode from './GraphNode';
import GraphEdges from './GraphEdges';

interface Props {
  tree: ConversationTree;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  forkMap?: Record<string, string[]>; // nodeId -> fork session IDs
  nodeSession?: Record<string, string>; // nodeId -> owning session id
  baseSessionId?: string | null;
}

export default function GitGraph({ tree, selectedNodeId, onSelectNode, forkMap, nodeSession, baseSessionId }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  const { forkNodeIds, branchLabels } = useMemo(() => {
    const fset = new Set<string>();
    const labels: Record<string, string> = {};
    if (nodeSession) {
      // The visual trunk is whatever session owns the root — usually the base,
      // but if the base file was deleted it's the earliest surviving session.
      const trunkSession = (tree.rootIds[0] && nodeSession[tree.rootIds[0]]) || baseSessionId || undefined;
      if (trunkSession) {
        for (const [id, sid] of Object.entries(nodeSession)) {
          if (sid !== trunkSession) fset.add(id);
        }
        // a fork branch "starts" where a node's owning session differs from its parent's
        for (const id of fset) {
          const parent = tree.nodes[id]?.parentId;
          const parentSid = parent ? nodeSession[parent] : undefined;
          if (!parent || parentSid !== nodeSession[id]) labels[id] = nodeSession[id].slice(0, 8);
        }
      }
    }
    return { forkNodeIds: fset, branchLabels: labels };
  }, [tree, nodeSession, baseSessionId]);

  const layout = useMemo(() => computeLayout(tree, { forkNodeIds, branchLabels }), [tree, forkNodeIds, branchLabels]);

  // Scroll selected node into view
  useEffect(() => {
    if (!selectedNodeId || !containerRef.current) return;
    const node = layout.nodes.find(n => n.id === selectedNodeId);
    if (!node) return;
    const targetY = node.row * ROW_HEIGHT;
    const container = containerRef.current;
    const containerHeight = container.clientHeight;
    const scrollTop = container.scrollTop;
    if (targetY < scrollTop || targetY > scrollTop + containerHeight - ROW_HEIGHT) {
      container.scrollTo({ top: Math.max(0, targetY - containerHeight / 3), behavior: 'smooth' });
    }
  }, [selectedNodeId, layout]);

  const svgHeight = layout.totalRows * ROW_HEIGHT + 20;
  const svgWidth = Math.max(600, (layout.maxColumn + 1) * 20 + 500);

  return (
    <div ref={containerRef} className="flex-1 overflow-auto bg-[#0a0a0f]">
      <svg
        width={svgWidth}
        height={svgHeight}
        className="min-w-full"
        style={{ minHeight: '100%' }}
      >
        {/* Edges (behind nodes) */}
        <GraphEdges edges={layout.edges} />

        {/* Nodes */}
        {layout.nodes.map(layoutNode => (
          <GraphNode
            key={layoutNode.id}
            layoutNode={layoutNode}
            isSelected={layoutNode.id === selectedNodeId}
            onClick={onSelectNode}
            forkIndicators={forkMap?.[layoutNode.id]}
          />
        ))}
      </svg>
    </div>
  );
}
