import { useState } from 'react';
import SessionList from './components/SessionList';
import ConversationView from './components/ConversationView';
import GitGraph from './components/GitGraph';
import MessageDetail from './components/MessageDetail';
import GlobalSearch from './components/GlobalSearch';
import WelcomeGuide from './components/WelcomeGuide';
import type { ConversationTree } from './types';

type ViewMode = 'conversation' | 'graph';

export default function App() {
  const [tree, setTree] = useState<ConversationTree | null>(null);
  const [sessionInfo, setSessionInfo] = useState<{ projectId: string; sessionId: string } | null>(null);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('conversation');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [forkResult, setForkResult] = useState<{ sessionId: string; command: string; nodeId: string; gitBranch?: string; gitSwitched?: boolean } | null>(null);
  const [forkConfirm, setForkConfirm] = useState<string | null>(null);
  const [forkMap, setForkMap] = useState<Record<string, string[]>>({});

  const handleSelectSession = (projectId: string, sessionId: string, data: any) => {
    const { forkMap: fm, ...treeData } = data;
    setTree(treeData as ConversationTree);
    setSessionInfo({ projectId, sessionId });
    setSelectedNodeId(null);
    setForkMap(fm || {});
  };

  const handleSearchNavigate = (projectId: string, sessionId: string) => {
    fetch(`/api/tree/${projectId}/${sessionId}`)
      .then(r => r.json())
      .then(data => {
        const { forkMap: fm, ...treeData } = data;
        setTree(treeData as ConversationTree);
        setForkMap(fm || {});
        setSessionInfo({ projectId, sessionId });
        setSelectedNodeId(null);
        setShowGlobalSearch(false);
      })
      .catch(() => {});
  };

  const handleForkRequest = (nodeId: string) => {
    setForkConfirm(nodeId);
  };

  const handleForkConfirm = async () => {
    if (!forkConfirm || !sessionInfo) return;
    try {
      const res = await fetch('/api/fork', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: sessionInfo.projectId,
          sessionId: sessionInfo.sessionId,
          nodeId: forkConfirm,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setForkResult({ sessionId: data.newSessionId, command: data.resumeCommand, nodeId: forkConfirm, gitBranch: data.gitBranch, gitSwitched: data.gitSwitched });
        setForkMap(prev => ({
          ...prev,
          [forkConfirm]: [...(prev[forkConfirm] || []), data.newSessionId],
        }));
      } else {
        alert('Fork 失败: ' + (data.error || '未知错误'));
      }
    } catch {
      alert('Fork 请求失败');
    }
    setForkConfirm(null);
  };

  const handleLoadForkSession = (forkSessionId: string) => {
    if (!sessionInfo) return;
    fetch(`/api/tree/${sessionInfo.projectId}/${forkSessionId}`)
      .then(r => r.json())
      .then(data => {
        const { forkMap: fm, ...treeData } = data;
        setTree(treeData as ConversationTree);
        setForkMap(fm || {});
        setSessionInfo({ projectId: sessionInfo.projectId, sessionId: forkSessionId });
        setSelectedNodeId(null);
      })
      .catch(() => alert('加载 Fork 会话失败'));
  };

  const selectedNode = tree && selectedNodeId ? tree.nodes[selectedNodeId] : null;

  return (
    <div className="h-screen flex bg-[#0a0a0f]">
      {/* 左侧边栏 */}
      <aside className="w-72 flex flex-col border-r border-white/5 bg-[#0f0f17]">
        <header className="px-5 py-4 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 3v12"/>
                <circle cx="18" cy="6" r="3"/>
                <circle cx="6" cy="18" r="3"/>
                <path d="M18 9a9 9 0 0 1-9 9"/>
              </svg>
            </div>
            <div>
              <h1 className="text-sm font-semibold text-white tracking-tight">ChatFork</h1>
              <p className="text-[11px] text-white/40">对话树可视化</p>
            </div>
          </div>
        </header>

        <button
          onClick={() => setShowGlobalSearch(true)}
          className="mx-4 mt-3 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/5 text-left hover:bg-white/[0.05] transition-colors"
        >
          <div className="flex items-center gap-2 text-[12px] text-white/30">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
            </svg>
            跨会话搜索...
          </div>
        </button>

        <div className="flex-1 overflow-y-auto">
          <SessionList onSelect={handleSelectSession} />
        </div>
      </aside>

      {/* 主区域 */}
      <main className="flex-1 flex flex-col min-w-0">
        {tree ? (
          <>
            {/* 视图切换栏 */}
            <div className="flex items-center px-4 py-1.5 border-b border-white/5 bg-[#0d0d14]">
              <div className="flex items-center gap-1 bg-white/[0.03] rounded-md p-0.5">
                <button
                  onClick={() => setViewMode('conversation')}
                  className={`px-3 py-1 rounded text-[11px] transition-colors ${
                    viewMode === 'conversation' ? 'bg-violet-500/20 text-violet-300' : 'text-white/40 hover:text-white/60'
                  }`}
                >
                  对话
                </button>
                <button
                  onClick={() => setViewMode('graph')}
                  className={`px-3 py-1 rounded text-[11px] transition-colors ${
                    viewMode === 'graph' ? 'bg-violet-500/20 text-violet-300' : 'text-white/40 hover:text-white/60'
                  }`}
                >
                  分支图
                </button>
              </div>
              {sessionInfo && (
                <span className="ml-auto text-[11px] text-white/20 font-mono">
                  {sessionInfo.sessionId.slice(0, 8)}
                </span>
              )}
            </div>

            {/* 视图内容 */}
            {viewMode === 'conversation' ? (
              <ConversationView
                tree={tree}
                sessionInfo={sessionInfo}
                onFork={handleForkRequest}
                forkMap={forkMap}
              />
            ) : (
              <div className="flex-1 flex min-h-0">
                <GitGraph
                  tree={tree}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  forkMap={forkMap}
                />
                <aside className="w-96 flex-shrink-0 bg-[#0f0f17] border-l border-white/5 overflow-hidden">
                  {selectedNode ? (
                    <MessageDetail
                      node={selectedNode}
                      onFork={handleForkRequest}
                      forkSessions={forkMap[selectedNodeId!]}
                      onLoadForkSession={handleLoadForkSession}
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full text-[12px] text-white/20">
                      点击左侧节点查看详情
                    </div>
                  )}
                </aside>
              </div>
            )}
          </>
        ) : (
          <WelcomeGuide />
        )}
      </main>

      {/* Fork 确认弹窗 */}
      {forkConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setForkConfirm(null)}>
          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 max-w-sm mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-medium text-white mb-3">确认 Fork</h3>
            <p className="text-xs text-white/50 mb-5">
              确定要从此处创建新分支？将复制从对话开始到此节点的所有消息到新会话。
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setForkConfirm(null)} className="px-3 py-1.5 rounded-md text-xs bg-white/5 text-white/40 hover:bg-white/10">
                取消
              </button>
              <button onClick={handleForkConfirm} className="px-3 py-1.5 rounded-md text-xs bg-violet-500/20 text-violet-300 hover:bg-violet-500/30">
                确认 Fork
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fork 成功弹窗 */}
      {forkResult && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setForkResult(null)}>
          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 max-w-md mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-medium text-white mb-3">Fork 成功</h3>

            {/* Git 分支切换成功 */}
            {forkResult.gitSwitched && forkResult.gitBranch && (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 mb-4">
                <p className="text-[11px] text-emerald-400">
                  已切换到分支 <code className="font-mono bg-black/30 px-1 rounded">{forkResult.gitBranch}</code>，文件已恢复到 fork 点状态
                </p>
              </div>
            )}

            {/* 没有 git 切换 */}
            {!forkResult.gitSwitched && (
              <p className="text-xs text-white/50 mb-4">
                已创建新分支会话。如需恢复文件状态，请使用 git 手动切换到对应 commit。
              </p>
            )}

            <div className="bg-black/30 rounded-lg p-3 mb-4">
              <p className="text-[11px] text-white/30 mb-1">在终端中运行以下命令继续对话：</p>
              <code className="text-sm text-emerald-400 font-mono select-all">{forkResult.command}</code>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => navigator.clipboard.writeText(forkResult.command)}
                className="px-3 py-1.5 rounded-md text-xs bg-violet-500/20 text-violet-300 hover:bg-violet-500/30"
              >
                复制命令
              </button>
              <button
                onClick={() => setForkResult(null)}
                className="px-3 py-1.5 rounded-md text-xs bg-white/5 text-white/40 hover:bg-white/10"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 全局搜索弹窗 */}
      {showGlobalSearch && (
        <GlobalSearch
          onClose={() => setShowGlobalSearch(false)}
          onNavigate={handleSearchNavigate}
        />
      )}
    </div>
  );
}
