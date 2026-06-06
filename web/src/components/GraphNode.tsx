import type { LayoutNode } from '../utils/layout';
import { ROW_HEIGHT, COLUMN_WIDTH, NODE_OFFSET_X } from '../utils/layout';

interface Props {
  layoutNode: LayoutNode;
  isSelected: boolean;
  onClick: (id: string) => void;
  forkIndicators?: string[]; // fork session IDs from this node
}

export default function GraphNode({ layoutNode, isSelected, onClick, forkIndicators }: Props) {
  const { id, node, column, row, branchKind, branchLabel } = layoutNode;
  const roleLabel = node.role === 'user' ? '用户' : node.role === 'assistant' ? '助手' : '系统';
  const roleColor = node.role === 'user'
    ? 'text-blue-400'
    : node.role === 'assistant'
      ? 'text-emerald-400'
      : 'text-gray-400';
  const isSidechain = branchKind === 'sidechain';

  const summary = node.content
    ? node.content.replace(/\n/g, ' ').slice(0, 50)
    : node.toolUse?.length
      ? `[工具: ${node.toolUse[0].name}]`
      : node.toolResults?.length
        ? '[工具结果]'
        : node.images
          ? `[图片 × ${node.images}]`
          : '(空)';

  const y = row * ROW_HEIGHT;
  const dotX = column * COLUMN_WIDTH + NODE_OFFSET_X;
  const foWidth = NODE_OFFSET_X + (column + 1) * COLUMN_WIDTH + 400;

  const dotColor = isSelected ? '#a78bfa'
    : node.role === 'user' ? '#60a5fa'
      : node.role === 'assistant' ? '#34d399' : '#9ca3af';

  return (
    <g>
      {/* Clickable row background */}
      <foreignObject x={0} y={y} width={foWidth} height={ROW_HEIGHT}>
        <div
          className={`flex items-center h-full px-2 cursor-pointer transition-colors ${
            isSelected
              ? 'bg-violet-500/10'
              : 'hover:bg-white/[0.03]'
          }`}
          onClick={() => onClick(id)}
        >
          {/* Spacer for the graph lines area */}
          <div style={{ minWidth: NODE_OFFSET_X + (column + 1) * COLUMN_WIDTH + 12 }} className="flex-shrink-0" />

          {/* Node label */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className={`text-[11px] font-medium flex-shrink-0 ${roleColor} ${isSidechain ? 'opacity-50' : ''}`}>
              [{roleLabel}]
            </span>
            {branchLabel && (
              <span className="flex-shrink-0 text-[10px] text-amber-300/80 bg-amber-400/10 px-1.5 py-0.5 rounded font-mono">
                ⑂ {branchLabel}
              </span>
            )}
            {isSidechain && (
              <span className="flex-shrink-0 text-[10px] text-white/25 bg-white/5 px-1.5 py-0.5 rounded">侧链</span>
            )}
            <span className={`text-[12px] truncate ${isSidechain ? 'text-white/30' : 'text-white/50'}`}>
              {summary}
            </span>
          </div>

          {/* Fork indicators */}
          {forkIndicators && forkIndicators.length > 0 && (
            <div className="flex-shrink-0 ml-2">
              <span className="text-[10px] text-amber-400/70 bg-amber-400/10 px-1.5 py-0.5 rounded">
                ⑂ {forkIndicators.length}
              </span>
            </div>
          )}

          {/* Branch point indicator */}
          {layoutNode.isBranchPoint && (
            <div className="flex-shrink-0 ml-2">
              <span className="text-[10px] text-violet-400/70">
                ⑂
              </span>
            </div>
          )}
        </div>
      </foreignObject>

      {/* Node dot (rendered on top of the foreignObject) */}
      <circle
        cx={dotX}
        cy={y + ROW_HEIGHT / 2}
        r={layoutNode.isBranchPoint ? 4.5 : 3.5}
        className="stroke-current"
        fill={isSidechain ? 'none' : 'currentColor'}
        strokeWidth={isSidechain ? 1.5 : 1}
        style={{ color: dotColor }}
      />
    </g>
  );
}
