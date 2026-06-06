import type { TreeNode } from '../types';

interface Props {
  node: TreeNode;
  isExpanded: boolean;
  onToggleExpand: () => void;
  isHighlighted: boolean;
  searchQuery: string;
  hasBranches: boolean;
  onFork?: (nodeId: string) => void;
}

const PREVIEW_LENGTH = 300;

export default function MessageBubble({ node, isExpanded, onToggleExpand, isHighlighted, searchQuery, hasBranches, onFork }: Props) {
  const isUser = node.role === 'user';
  const isAssistant = node.role === 'assistant';
  const isLong = node.content.length > PREVIEW_LENGTH;
  const displayContent = isExpanded || !isLong ? node.content : node.content.slice(0, PREVIEW_LENGTH) + '...';
  const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
  const turnContext = node.tokens ? node.tokens.input + node.tokens.cacheCreation + node.tokens.cacheRead : 0;

  // Highlight search matches
  const renderContent = (text: string) => {
    if (!searchQuery.trim() || !text) return text;
    const parts = text.split(new RegExp(`(${escapeRegex(searchQuery)})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === searchQuery.toLowerCase()
        ? <mark key={i} className="bg-yellow-500/30 text-yellow-200 rounded px-0.5">{part}</mark>
        : part
    );
  };

  return (
    <div className={`group relative mb-4 ${isHighlighted ? 'ring-1 ring-yellow-500/30 rounded-xl' : ''}`}>
      <div className={`rounded-xl px-4 py-3 ${
        isUser
          ? 'bg-blue-500/8 border border-blue-500/15'
          : isAssistant
            ? 'bg-white/[0.03] border border-white/5'
            : 'bg-gray-500/5 border border-gray-500/10'
      }`}>
        {/* Header */}
        <div className="flex items-center gap-2 mb-2">
          <div className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold ${
            isUser ? 'bg-blue-500/20 text-blue-300' :
            isAssistant ? 'bg-emerald-500/20 text-emerald-300' :
            'bg-gray-500/20 text-gray-400'
          }`}>
            {isUser ? '你' : isAssistant ? 'AI' : '系'}
          </div>
          <span className={`text-[11px] font-medium ${
            isUser ? 'text-blue-300/70' : isAssistant ? 'text-emerald-300/70' : 'text-gray-400/70'
          }`}>
            {isUser ? '用户' : isAssistant ? '助手' : '系统'}
          </span>

          {node.model && (
            <span className="text-[10px] text-white/20 font-mono">{node.model.replace('claude-', '')}</span>
          )}

          {node.tokens && (node.tokens.output > 0 || turnContext > 0) && (
            <span
              className="text-[10px] text-white/15"
              title={`上下文 ${turnContext.toLocaleString()}（input ${node.tokens.input} + 缓存写 ${node.tokens.cacheCreation} + 缓存读 ${node.tokens.cacheRead}） · 输出 ${node.tokens.output.toLocaleString()}`}
            >
              ↑{fmt(turnContext)} ↓{fmt(node.tokens.output)}
            </span>
          )}

          {hasBranches && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400">
              {node.children.length} 个分支
            </span>
          )}

          <span className="text-[10px] text-white/15 ml-auto">
            {new Date(node.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
          </span>

          {/* Fork 按钮 */}
          {onFork && (
            <button
              onClick={(e) => { e.stopPropagation(); onFork(node.id); }}
              className="opacity-0 group-hover:opacity-100 transition-opacity ml-1 px-1.5 py-0.5 rounded text-[10px] bg-violet-500/10 text-violet-400 hover:bg-violet-500/20"
              title="从此处 Fork 新会话"
            >
              Fork
            </button>
          )}
        </div>

        {/* Thinking (collapsed by default) */}
        {node.thinking && (
          <details className="mb-2">
            <summary className="text-[11px] text-purple-400/60 cursor-pointer hover:text-purple-400 select-none">
              思考过程 ({node.thinking.length} 字符)
            </summary>
            <pre className="mt-1.5 text-[11px] text-white/30 bg-purple-500/5 border border-purple-500/10 rounded-lg p-2.5 overflow-auto max-h-48 whitespace-pre-wrap leading-relaxed">
              {node.thinking}
            </pre>
          </details>
        )}

        {/* Tool Use */}
        {node.toolUse && node.toolUse.length > 0 && (
          <details className="mb-2">
            <summary className="text-[11px] text-orange-400/60 cursor-pointer hover:text-orange-400 select-none">
              工具调用 ({node.toolUse.length} 个: {node.toolUse.map(t => t.name).join(', ')})
            </summary>
            <div className="mt-1.5 space-y-1.5">
              {node.toolUse.map((tool, i) => (
                <div key={i} className="bg-orange-500/5 border border-orange-500/10 rounded-lg p-2.5">
                  <span className="text-[11px] font-mono text-orange-300/70">{tool.name}</span>
                  <pre className="text-[10px] text-white/25 mt-1 overflow-auto max-h-24 whitespace-pre-wrap">
                    {JSON.stringify(tool.input, null, 2)?.slice(0, 500)}
                  </pre>
                </div>
              ))}
            </div>
          </details>
        )}

        {/* Tool Results */}
        {node.toolResults && node.toolResults.length > 0 && (
          <details className="mb-2">
            <summary className="text-[11px] text-sky-400/60 cursor-pointer hover:text-sky-400 select-none">
              工具结果 ({node.toolResults.length} 个{node.toolResults.some(r => r.isError) ? '，含错误' : ''})
            </summary>
            <div className="mt-1.5 space-y-1.5">
              {node.toolResults.map((r, i) => (
                <pre
                  key={i}
                  className={`text-[10px] overflow-auto max-h-60 whitespace-pre-wrap break-words rounded-lg p-2.5 border ${
                    r.isError ? 'bg-red-500/5 border-red-500/15 text-red-300/70' : 'bg-sky-500/5 border-sky-500/10 text-white/30'
                  }`}
                >
                  {r.text || '(空结果)'}
                </pre>
              ))}
            </div>
          </details>
        )}

        {/* Content */}
        {node.content ? (
          <div className="text-[13px] text-white/70 leading-relaxed whitespace-pre-wrap break-words">
            {renderContent(displayContent)}
          </div>
        ) : (!node.toolResults && !node.images && !node.toolUse && !node.thinking) ? (
          <span className="text-[12px] text-white/20 italic">（无文本内容）</span>
        ) : null}

        {/* Images */}
        {node.images ? (
          <div className="mt-1.5 text-[11px] text-pink-400/60">[图片 × {node.images}]</div>
        ) : null}

        {/* Expand/collapse */}
        {isLong && (
          <button
            onClick={onToggleExpand}
            className="mt-2 text-[11px] text-violet-400/70 hover:text-violet-400 transition-colors"
          >
            {isExpanded ? '收起' : `展开全部 (${node.content.length} 字符)`}
          </button>
        )}
      </div>
    </div>
  );
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
