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
          // Straight vertical line (same column)
          path = `M ${x1} ${y1} L ${x2} ${y2}`;
        } else {
          // Curved connection for branch/merge
          // From parent to child in different column
          const midY = y1 + ROW_HEIGHT / 2;
          path = `M ${x1} ${y1} L ${x1} ${midY} C ${x1} ${midY + 10}, ${x2} ${midY + 10}, ${x2} ${midY + ROW_HEIGHT / 2} L ${x2} ${y2}`;
        }

        // Color based on target column
        const color = edge.toColumn === 0
          ? 'rgba(139, 92, 246, 0.4)' // violet for main trunk
          : edge.toColumn === 1
            ? 'rgba(251, 191, 36, 0.35)' // amber for branch 1
            : edge.toColumn === 2
              ? 'rgba(56, 189, 248, 0.35)' // sky for branch 2
              : 'rgba(244, 114, 182, 0.3)'; // pink for others

        return (
          <path
            key={i}
            d={path}
            fill="none"
            stroke={color}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}
