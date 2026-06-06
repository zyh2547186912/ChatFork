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
  const [sessionInfo, setSessionInfo] = useState<{ projectId: string; sessionId: string; source?: string } | null>(null);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('conversation');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [forkResult, setForkResult] = useState<{ sessionId: string; command: string; nodeId: string; targetCommit?: string | null; gitBranch?: string | null; gitCommands?: string[] } | null>(null);
  const [forkConfirm, setForkConfirm] = useState<string | null>(null);
  const [forkMap, setForkMap] = useState<Record<string, string[]>>({});
  const [nodeSession, setNodeSession] = useState<Record<string, string>>({});
  const [nodeCommits, setNodeCommits] = useState<Record<string, string>>({});
  const [baseSessionId, setBaseSessionId] = useState<string | null>(null);
  const [convertResult, setConvertResult] = useState<{
    direction: string;
    sessions: { newSessionId: string; resumeCommand: string; label?: string; messageCount?: number }[];
  } | null>(null);
  const [converting, setConverting] = useState(false);

  const applyTreeData = (data: any) => {
    const { forkMap: fm, nodeSession: ns, commits, baseSessionId: base, ...treeData } = data;
    setTree(treeData as ConversationTree);
    setForkMap(fm || {});
    setNodeSession(ns || {});
    setNodeCommits(commits || {});
    setBaseSessionId(base || null);
    setSelectedNodeId(null);
  };

  const handleSelectSession = (projectId: string, sessionId: string, source: string | undefined, data: any) => {
    applyTreeData(data);
    setSessionInfo({ projectId, sessionId, source });
  };

  const handleSearchNavigate = (projectId: string, sessionId: string) => {
    fetch(`/api/tree/${projectId}/${sessionId}`)
      .then(r => r.json())
      .then(data => {
        applyTreeData(data);
        setSessionInfo({ projectId, sessionId, source: undefined });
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
        setForkResult({ sessionId: data.newSessionId, command: data.resumeCommand, nodeId: forkConfirm, targetCommit: data.targetCommit, gitBranch: data.gitBranch, gitCommands: data.gitCommands });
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

  const handleConvert = async () => {
    if (!sessionInfo) return;
    // Determine direction based on project source
    const direction = sessionInfo.projectId.startsWith('codex:') ? 'codex-to-claude' : 'claude-to-codex';
    setConverting(true);
    try {
      const res = await fetch('/api/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: sessionInfo.projectId,
          sessionId: sessionInfo.sessionId,
          direction,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setConvertResult({ direction: data.direction, sessions: data.sessions || [] });
      } else {
        alert('转换失败: ' + (data.error || '未知错误'));
      }
    } catch {
      alert('转换请求失败');
    }
    setConverting(false);
  };

  const handleLoadForkSession = (forkSessionId: string) => {
    if (!sessionInfo) return;
    fetch(`/api/tree/${sessionInfo.projectId}/${forkSessionId}`)
      .then(r => r.json())
      .then(data => {
        applyTreeData(data);
        setSessionInfo({ projectId: sessionInfo.projectId, sessionId: forkSessionId, source: undefined });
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
                onLoadForkSession={handleLoadForkSession}
                onConvert={handleConvert}
                converting={converting}
                forkMap={forkMap}
              />
            ) : (
              <div className="flex-1 flex min-h-0">
                <GitGraph
                  tree={tree}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={setSelectedNodeId}
                  forkMap={forkMap}
                  nodeSession={nodeSession}
                  baseSessionId={baseSessionId}
                />
                <aside className="w-96 flex-shrink-0 bg-[#0f0f17] border-l border-white/5 overflow-hidden">
                  {selectedNode ? (
                    <MessageDetail
                      node={selectedNode}
                      onFork={handleForkRequest}
                      forkSessions={forkMap[selectedNodeId!]}
                      onLoadForkSession={handleLoadForkSession}
                      commit={selectedNodeId ? nodeCommits[selectedNodeId] : undefined}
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

            <div className="bg-black/30 rounded-lg p-3 mb-3">
              <p className="text-[11px] text-white/30 mb-1">在终端运行以继续这条分支对话：</p>
              <div className="flex items-center gap-2">
                <code className="text-sm text-emerald-400 font-mono select-all flex-1 break-all">{forkResult.command}</code>
                <button
                  onClick={() => navigator.clipboard.writeText(forkResult.command)}
                  className="flex-shrink-0 px-2 py-1 rounded text-[10px] bg-violet-500/20 text-violet-300 hover:bg-violet-500/30"
                >
                  复制
                </button>
              </div>
            </div>

            {/* Git 对齐命令：代码是同一套工作树，由用户决定何时对齐 */}
            {forkResult.gitCommands && forkResult.gitCommands.length > 0 ? (
              <div className="bg-black/30 rounded-lg p-3 mb-4">
                <p className="text-[11px] text-white/30 mb-2">
                  代码是同一套工作树。如需把工作区对齐到 fork 点（commit <code className="text-amber-300/80">{forkResult.targetCommit?.slice(0, 8)}</code>），复制运行：
                </p>
                <pre className="text-[12px] text-sky-300/90 font-mono whitespace-pre-wrap break-all leading-relaxed">{forkResult.gitCommands.join('\n')}</pre>
                <button
                  onClick={() => navigator.clipboard.writeText(forkResult.gitCommands!.join('\n'))}
                  className="mt-2 px-2 py-1 rounded text-[10px] bg-sky-500/20 text-sky-300 hover:bg-sky-500/30"
                >
                  复制 git 命令
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-white/30 mb-4">
                此 fork 点没有可用的自动 commit 锚点（该轮未触发提交或未在 git 仓库内工作），暂无 git 对齐命令。
              </p>
            )}

            <div className="flex justify-end">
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

      {/* 转换结果弹窗 */}
      {convertResult && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setConvertResult(null)}>
          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-medium text-white mb-1">
              转换成功 · {convertResult.sessions.length} 个会话
            </h3>
            <p className="text-xs text-white/50 mb-4">
              {convertResult.direction === 'claude-to-codex'
                ? convertResult.sessions.length > 1
                  ? '整棵对话树（含 fork）已按分支转换为多个 Codex 会话，每条分支可单独继续。'
                  : '会话已转换为 Codex 格式，可在 Codex CLI 中继续对话。'
                : '会话已转换为 Claude Code 格式，可在 Claude Code 中继续对话。'}
            </p>

            <div className="space-y-2 max-h-72 overflow-y-auto mb-4">
              {convertResult.sessions.map((s, i) => (
                <div key={s.newSessionId} className="bg-black/30 rounded-lg p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-white/40">
                      分支 {i + 1}
                      {typeof s.messageCount === 'number' ? ` · ${s.messageCount} 条` : ''}
                    </span>
                    <button
                      onClick={() => navigator.clipboard.writeText(s.resumeCommand)}
                      className="text-[10px] text-violet-300 hover:text-violet-200"
                    >
                      复制
                    </button>
                  </div>
                  {s.label && (
                    <p className="text-[11px] text-white/50 mb-1 truncate" title={s.label}>{s.label}</p>
                  )}
                  <code className="text-[13px] text-emerald-400 font-mono select-all break-all">{s.resumeCommand}</code>
                </div>
              ))}
            </div>

            <div className="flex gap-2 items-center">
              {convertResult.sessions.length > 1 && (
                <button
                  onClick={() => navigator.clipboard.writeText(convertResult.sessions.map(s => s.resumeCommand).join('\n'))}
                  className="px-3 py-1.5 rounded-md text-xs bg-violet-500/20 text-violet-300 hover:bg-violet-500/30"
                >
                  复制全部命令
                </button>
              )}
              <button
                onClick={() => setConvertResult(null)}
                className="px-3 py-1.5 rounded-md text-xs bg-white/5 text-white/40 hover:bg-white/10 ml-auto"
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
