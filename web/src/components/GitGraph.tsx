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
}

export default function GitGraph({ tree, selectedNodeId, onSelectNode, forkMap }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const layout = useMemo(() => computeLayout(tree), [tree]);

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
