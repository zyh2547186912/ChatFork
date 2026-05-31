import type { TreeNode } from '../types';

interface Props {
  node: TreeNode;
  onFork: (nodeId: string) => void;
  forkSessions?: string[];
  onLoadForkSession?: (sessionId: string) => void;
}

export default function MessageDetail({ node, onFork, forkSessions, onLoadForkSession }: Props) {
  const roleLabel = node.role === 'user' ? '用户' : node.role === 'assistant' ? '助手' : '系统';
  const roleColor = node.role === 'user' ? 'text-blue-400' : node.role === 'assistant' ? 'text-emerald-400' : 'text-gray-400';

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/5">
        <h2 className="text-sm font-medium text-white/80">消息详情</h2>
        <button
          onClick={() => onFork(node.id)}
          className="px-3 py-1.5 rounded-md text-[11px] bg-violet-500/15 text-violet-300 hover:bg-violet-500/25 transition-colors border border-violet-500/20"
        >
          从此处 Fork
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* Meta info */}
        <section className="space-y-2.5">
          <MetaRow label="角色" value={roleLabel} valueClass={roleColor} />
          <MetaRow label="时间" value={new Date(node.timestamp).toLocaleString('zh-CN')} />
          {node.model && <MetaRow label="模型" value={node.model} />}
          {node.tokens && (
            <MetaRow
              label="Token"
              value={`${node.tokens.input.toLocaleString()} 输入 + ${node.tokens.output.toLocaleString()} 输出`}
            />
          )}
          <MetaRow label="子节点" value={`${node.children.length} 个`} />
          {node.isSidechain && <MetaRow label="侧链" value="是" valueClass="text-amber-400" />}
          <MetaRow label="ID" value={node.id} mono />
        </section>

        {/* Fork sessions from this node */}
        {forkSessions && forkSessions.length > 0 && (
          <section>
            <h3 className="text-xs font-medium text-amber-400 mb-2">分支会话</h3>
            <div className="space-y-1.5">
              {forkSessions.map(sid => (
                <button
                  key={sid}
                  onClick={() => onLoadForkSession?.(sid)}
                  className="block w-full text-left px-3 py-2 rounded-lg bg-amber-500/5 border border-amber-500/10 hover:bg-amber-500/10 transition-colors"
                >
                  <span className="text-[11px] text-amber-300/70 font-mono">⑂ Fork → {sid.slice(0, 8)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Thinking */}
        {node.thinking && (
          <section>
            <h3 className="text-xs font-medium text-purple-400 mb-2">思考过程</h3>
            <pre className="text-[12px] text-white/60 bg-white/[0.02] border border-white/5 rounded-lg p-3 overflow-auto max-h-60 whitespace-pre-wrap leading-relaxed">
              {node.thinking}
            </pre>
          </section>
        )}

        {/* Tool Use */}
        {node.toolUse && node.toolUse.length > 0 && (
          <section>
            <h3 className="text-xs font-medium text-orange-400 mb-2">工具调用</h3>
            <div className="space-y-2">
              {node.toolUse.map((tool, i) => (
                <div key={i} className="rounded-lg bg-white/[0.02] border border-white/5 p-3">
                  <span className="text-xs font-mono text-orange-300/80">{tool.name}</span>
                  <pre className="text-[11px] text-white/30 mt-1.5 overflow-auto max-h-32 whitespace-pre-wrap leading-relaxed">
                    {JSON.stringify(tool.input, null, 2)?.slice(0, 800)}
                  </pre>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Content */}
        <section>
          <h3 className="text-xs font-medium text-white/60 mb-2">消息内容</h3>
          <pre className="text-[12px] text-white/60 bg-white/[0.02] border border-white/5 rounded-lg p-3 overflow-auto max-h-[500px] whitespace-pre-wrap leading-relaxed">
            {node.content || '(空)'}
          </pre>
        </section>
      </div>
    </div>
  );
}

function MetaRow({ label, value, valueClass, mono }: { label: string; value: string; valueClass?: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-[12px] text-white/30 flex-shrink-0">{label}</span>
      <span className={`text-[12px] text-right break-all ${valueClass || 'text-white/60'} ${mono ? 'font-mono text-[11px] text-white/25' : ''}`}>
        {value}
      </span>
    </div>
  );
}
