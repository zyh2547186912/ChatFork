import type { TreeNode } from '../types';

interface Props {
  node: TreeNode;
  onClose: () => void;
}

export default function NodeDetail({ node, onClose }: Props) {
  const roleLabel = node.role === 'user' ? '用户' : node.role === 'assistant' ? '助手' : '系统';
  const roleColor = node.role === 'user' ? 'text-blue-400' : node.role === 'assistant' ? 'text-emerald-400' : 'text-gray-400';

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/5">
        <h2 className="text-sm font-medium text-white/80">消息详情</h2>
        <button
          onClick={onClose}
          className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-white/5 text-white/30 hover:text-white/60 transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* 元信息 */}
        <section className="space-y-2.5">
          <MetaRow label="角色" value={roleLabel} valueClass={roleColor} />
          <MetaRow label="时间" value={new Date(node.timestamp).toLocaleString('zh-CN')} />
          {node.model && <MetaRow label="模型" value={node.model} />}
          {node.tokens && (
            <>
              <MetaRow
                label="上下文"
                value={`${(node.tokens.input + node.tokens.cacheCreation + node.tokens.cacheRead).toLocaleString()}`}
              />
              <MetaRow
                label="· 明细"
                value={`input ${node.tokens.input.toLocaleString()} / 缓存读 ${node.tokens.cacheRead.toLocaleString()} / 缓存写 ${node.tokens.cacheCreation.toLocaleString()}`}
              />
              <MetaRow label="输出" value={node.tokens.output.toLocaleString()} />
            </>
          )}
          {node.images ? <MetaRow label="图片" value={`${node.images} 张`} valueClass="text-pink-400" /> : null}
          <MetaRow label="子节点" value={`${node.children.length} 个`} />
          {node.isSidechain && <MetaRow label="侧链" value="是" valueClass="text-amber-400" />}
          <MetaRow label="ID" value={node.id} mono />
        </section>

        {/* Thinking */}
        {node.thinking && (
          <section>
            <SectionHeader label="思考过程" color="text-purple-400" />
            <ContentBlock content={node.thinking} maxHeight="max-h-60" />
          </section>
        )}

        {/* Tool Use */}
        {node.toolUse && node.toolUse.length > 0 && (
          <section>
            <SectionHeader label="工具调用" color="text-orange-400" />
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

        {/* Tool Results */}
        {node.toolResults && node.toolResults.length > 0 && (
          <section>
            <SectionHeader label="工具结果" color="text-sky-400" />
            <div className="space-y-2">
              {node.toolResults.map((r, i) => (
                <pre
                  key={i}
                  className={`text-[11px] rounded-lg p-3 overflow-auto max-h-80 whitespace-pre-wrap leading-relaxed border ${
                    r.isError ? 'bg-red-500/5 border-red-500/15 text-red-300/70' : 'bg-white/[0.02] border-white/5 text-white/40'
                  }`}
                >
                  {r.text || '(空结果)'}
                </pre>
              ))}
            </div>
          </section>
        )}

        {/* Content */}
        <section>
          <SectionHeader label="消息内容" color="text-white/60" />
          <ContentBlock content={node.content || '(空)'} maxHeight="max-h-[500px]" />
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

function SectionHeader({ label, color }: { label: string; color: string }) {
  return (
    <h3 className={`text-xs font-medium ${color} mb-2`}>{label}</h3>
  );
}

function ContentBlock({ content, maxHeight }: { content: string; maxHeight: string }) {
  return (
    <pre className={`text-[12px] text-white/60 bg-white/[0.02] border border-white/5 rounded-lg p-3 overflow-auto ${maxHeight} whitespace-pre-wrap leading-relaxed`}>
      {content}
    </pre>
  );
}
