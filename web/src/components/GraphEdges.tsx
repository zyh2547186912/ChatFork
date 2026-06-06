import type { LayoutEdge } from '../utils/layout';
import { ROW_HEIGHT, COLUMN_WIDTH, NODE_OFFSET_X } from '../utils/layout';

interface Props {
  edges: LayoutEdge[];
}

export default function GraphEdges({ edges }: Props) {
  return (
    <g className="graph-edges">
      {edges.map((edge, i) => {
        const x1 = edge.fromColumn * COLUMN_WIDTH + NODE_OFFSET_X;
        const y1 = edge.fromRow * ROW_HEIGHT + ROW_HEIGHT / 2;
        const x2 = edge.toColumn * COLUMN_WIDTH + NODE_OFFSET_X;
        const y2 = edge.toRow * ROW_HEIGHT + ROW_HEIGHT / 2;

        let path: string;

        if (x1 === x2) {
          // Straight vertical line (same lane)
          path = `M ${x1} ${y1} L ${x2} ${y2}`;
        } else {
          // Curved connection where a branch leaves its parent lane
          const midY = y1 + ROW_HEIGHT / 2;
          path = `M ${x1} ${y1} L ${x1} ${midY} C ${x1} ${midY + 10}, ${x2} ${midY + 10}, ${x2} ${midY + ROW_HEIGHT / 2} L ${x2} ${y2}`;
        }

        // Color by branch kind: trunk = violet, fork = amber, sidechain = faint dashed gray
        const color = edge.kind === 'trunk'
          ? 'rgba(139, 92, 246, 0.45)'
          : edge.kind === 'fork'
            ? 'rgba(251, 191, 36, 0.5)'
            : 'rgba(148, 163, 184, 0.3)';

        return (
          <path
            key={i}
            d={path}
            fill="none"
            stroke={color}
            strokeWidth={edge.kind === 'sidechain' ? 1 : 1.5}
            strokeDasharray={edge.kind === 'sidechain' ? '3 3' : undefined}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}
