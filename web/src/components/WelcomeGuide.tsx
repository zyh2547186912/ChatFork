export default function WelcomeGuide() {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="max-w-lg text-center">
        {/* Logo */}
        <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-violet-500/20 to-indigo-600/20 border border-violet-500/20 flex items-center justify-center">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="url(#grad)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <defs>
              <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#6366f1" />
              </linearGradient>
            </defs>
            <path d="M6 3v12"/>
            <circle cx="18" cy="6" r="3"/>
            <circle cx="6" cy="18" r="3"/>
            <path d="M18 9a9 9 0 0 1-9 9"/>
          </svg>
        </div>

        <h2 className="text-xl font-semibold text-white mb-2">
          欢迎使用 ChatFork
        </h2>
        <p className="text-sm text-white/50 mb-8">
          将 Claude Code 的对话历史可视化为交互式树结构，直观查看分支、对比路径、分析 Token 消耗。
        </p>

        {/* 使用步骤 */}
        <div className="text-left space-y-4 mb-8">
          <Step num={1} title="选择项目" desc="在左侧面板中点击一个项目文件夹展开会话列表" />
          <Step num={2} title="选择会话" desc="点击某个会话加载对话树，按时间排序，最新的在最上面" />
          <Step num={3} title="探索对话树" desc="滚轮缩放、拖拽平移，点击节点查看完整消息内容" />
        </div>

        {/* 图例 */}
        <div className="bg-white/[0.02] border border-white/5 rounded-xl p-4">
          <h3 className="text-xs font-medium text-white/60 mb-3 text-left">节点图例</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <Legend color="bg-blue-500" label="用户消息" />
            <Legend color="bg-emerald-500" label="助手回复" />
            <Legend color="bg-gray-500" label="系统消息" />
            <Legend color="bg-amber-500" label="侧链 (sidechain)" />
          </div>
          <div className="mt-3 pt-3 border-t border-white/5 text-xs text-white/40 text-left">
            粗边框节点 = 分支点（有多个子节点），虚线动画边 = 侧链分支
          </div>
        </div>
      </div>
    </div>
  );
}

function Step({ num, title, desc }: { num: number; title: string; desc: string }) {
  return (
    <div className="flex gap-3 items-start">
      <div className="w-6 h-6 rounded-full bg-violet-500/10 border border-violet-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
        <span className="text-[11px] font-semibold text-violet-400">{num}</span>
      </div>
      <div>
        <p className="text-sm font-medium text-white/80">{title}</p>
        <p className="text-xs text-white/40 mt-0.5">{desc}</p>
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className={`w-3 h-3 rounded-sm ${color}`} />
      <span className="text-white/60">{label}</span>
    </div>
  );
}
