import type { ConversationTree } from '../types';

interface Props {
  tree: ConversationTree;
  sessionInfo?: { projectId: string; sessionId: string } | null;
}

export default function TokenStats({ tree, sessionInfo }: Props) {
  const { tokenSummary, messageCount } = tree;

  const branchPoints = Object.values(tree.nodes).filter(n => n.children.length > 1).length;
  const sidechains = Object.values(tree.nodes).filter(n => n.isSidechain).length;

  const formatTokens = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  };

  return (
    <div className="flex items-center gap-1 px-4 py-2.5 bg-[#0f0f17] border-b border-white/5">
      {sessionInfo && (
        <span className="text-[11px] text-white/25 font-mono mr-3">
          {sessionInfo.sessionId.slice(0, 8)}
        </span>
      )}

      <StatBadge label="消息" value={String(messageCount)} />
      <StatBadge label="上下文峰值" value={formatTokens(tokenSummary.peakContext)} detail="单轮最大 prompt：input + 缓存读 + 缓存写" />
      <StatBadge label="输出" value={formatTokens(tokenSummary.output)} detail="所有助手回复 output_tokens 之和" />
      {tokenSummary.cacheCreation > 0 && (
        <StatBadge label="缓存写入" value={formatTokens(tokenSummary.cacheCreation)} detail="cache_creation_input_tokens 之和" />
      )}
      <StatBadge label="分支点" value={String(branchPoints)} highlight={branchPoints > 0} />
      {sidechains > 0 && (
        <StatBadge label="侧链" value={String(sidechains)} highlight />
      )}

      <div className="ml-auto flex items-center gap-2 text-[11px] text-white/20">
        <span>滚轮缩放</span>
        <span className="text-white/10">|</span>
        <span>拖拽平移</span>
        <span className="text-white/10">|</span>
        <span>点击查看详情</span>
      </div>
    </div>
  );
}

function StatBadge({ label, value, detail, highlight }: { label: string; value: string; detail?: string; highlight?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.03] border border-white/5" title={detail}>
      <span className="text-[11px] text-white/30">{label}</span>
      <span className={`text-[12px] font-medium ${highlight ? 'text-amber-400' : 'text-white/70'}`}>
        {value}
      </span>
    </div>
  );
}
