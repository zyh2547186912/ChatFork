import { useState, useMemo, useEffect, useRef } from 'react';
import type { ConversationTree, TreeNode } from '../types';
import MessageBubble from './MessageBubble';
import TreeMinimap from './TreeMinimap';
import SearchBar from './SearchBar';

interface Props {
  tree: ConversationTree;
  sessionInfo: { projectId: string; sessionId: string; source?: string } | null;
  onFork: (nodeId: string) => void;
  onLoadForkSession?: (forkSessionId: string) => void;
  onConvert?: () => void;
  converting?: boolean;
  forkMap?: Record<string, string[]>;
}

/** Get the "main path" — follow the longest (deepest) branch from root to leaf */
function getMainPath(tree: ConversationTree): string[] {
  if (tree.rootIds.length === 0) return [];

  const depths = new Map<string, number>();

  function getDepth(nodeId: string): number {
    if (depths.has(nodeId)) return depths.get(nodeId)!;
    const node = tree.nodes[nodeId];
    if (!node || node.children.length === 0) {
      depths.set(nodeId, 0);
      return 0;
    }
    const maxChildDepth = Math.max(...node.children.map(getDepth));
    const depth = maxChildDepth + 1;
    depths.set(nodeId, depth);
    return depth;
  }

  for (const rootId of tree.rootIds) getDepth(rootId);

  const startRoot = tree.rootIds.reduce((best, id) =>
    (getDepth(id) > getDepth(best)) ? id : best
  , tree.rootIds[0]);

  const path: string[] = [];
  let current: string | undefined = startRoot;
  while (current) {
    path.push(current);
    const currentNode: TreeNode | undefined = tree.nodes[current];
    if (!currentNode || currentNode.children.length === 0) break;
    current = currentNode.children.reduce((best: string, id: string) => {
      const bestDepth = getDepth(best);
      const idDepth = getDepth(id);
      if (idDepth > bestDepth) return id;
      if (idDepth === bestDepth && tree.nodes[best]?.isSidechain && !tree.nodes[id]?.isSidechain) return id;
      return best;
    }, currentNode.children[0]);
  }
  return path;
}

/** Get path from root to a specific node */
function getPathToNode(tree: ConversationTree, targetId: string): string[] {
  const path: string[] = [];
  let current: string | null = targetId;
  while (current) {
    path.unshift(current);
    current = tree.nodes[current]?.parentId || null;
  }
  return path;
}

export default function ConversationView({ tree, sessionInfo, onFork, onLoadForkSession, onConvert, converting, forkMap }: Props) {
  const [currentPath, setCurrentPath] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showMinimap, setShowMinimap] = useState(false);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCurrentPath(getMainPath(tree));
    setExpandedNodes(new Set());
    setSearchQuery('');
  }, [tree]);

  const stats = useMemo(() => {
    const total = Object.keys(tree.nodes).length;
    const branches = Object.values(tree.nodes).filter(n => n.children.length > 1).length;
    return { total, branches, peakContext: tree.tokenSummary.peakContext, output: tree.tokenSummary.output };
  }, [tree]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase();
    const results: string[] = [];
    for (const [id, node] of Object.entries(tree.nodes)) {
      if (node.content.toLowerCase().includes(q)) {
        results.push(id);
      }
    }
    return results;
  }, [tree, searchQuery]);

  const switchBranch = (parentId: string, childIndex: number) => {
    const parent = tree.nodes[parentId];
    if (!parent || childIndex >= parent.children.length) return;

    const newChildId = parent.children[childIndex];
    const parentIndex = currentPath.indexOf(parentId);
    if (parentIndex === -1) return;

    const newPath = currentPath.slice(0, parentIndex + 1);
    let current = newChildId;
    while (current) {
      newPath.push(current);
      const node = tree.nodes[current];
      if (!node || node.children.length === 0) break;
      const mainChild = node.children.find(id => !tree.nodes[id]?.isSidechain) || node.children[0];
      current = mainChild;
    }
    setCurrentPath(newPath);
  };

  const navigateToNode = (nodeId: string) => {
    const path = getPathToNode(tree, nodeId);
    let current = nodeId;
    while (true) {
      const node = tree.nodes[current];
      if (!node || node.children.length === 0) break;
      const mainChild = node.children.find(id => !tree.nodes[id]?.isSidechain) || node.children[0];
      current = mainChild;
      path.push(current);
    }
    setCurrentPath(path);
    setTimeout(() => {
      const el = document.getElementById(`msg-${nodeId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  const toggleExpand = (nodeId: string) => {
    setExpandedNodes(prev => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const handleExport = async () => {
    if (!sessionInfo) return;
    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: sessionInfo.projectId,
          sessionId: sessionInfo.sessionId,
          nodeIds: currentPath,
          includeTools: false,
          includeThinking: false,
        }),
      });
      const data = await res.json();
      if (data.markdown) {
        const blob = new Blob([data.markdown], { type: 'text/markdown' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `conversation-${sessionInfo.sessionId.slice(0, 8)}.md`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      alert('导出失败');
    }
  };

  const formatTokens = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return String(n);
  };

  return (
    <div className="flex-1 flex flex-col h-full">
      {/* 顶部工具栏 */}
      <div className="flex items-center gap-3 px-5 py-2.5 border-b border-white/5 bg-[#0f0f17]">
        <div className="flex items-center gap-2 text-[12px]">
          <span className="text-white/30">消息</span>
          <span className="text-white/70 font-medium">{stats.total}</span>
          <span className="text-white/10 mx-1">|</span>
          <span className="text-white/30">当前路径</span>
          <span className="text-white/70 font-medium">{currentPath.length}</span>
          <span className="text-white/10 mx-1">|</span>
          <span className="text-white/30">分支</span>
          <span className="text-amber-400 font-medium">{stats.branches}</span>
          <span className="text-white/10 mx-1">|</span>
          <span className="text-white/30">上下文峰值</span>
          <span className="text-white/70 font-medium">{formatTokens(stats.peakContext)}</span>
          <span className="text-white/10 mx-1">|</span>
          <span className="text-white/30">输出</span>
          <span className="text-white/70 font-medium">{formatTokens(stats.output)}</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            resultCount={searchResults?.length}
            onNavigate={(idx) => searchResults && navigateToNode(searchResults[idx])}
          />
          <button
            onClick={handleExport}
            className="px-2.5 py-1.5 rounded-md text-[11px] bg-white/5 text-white/40 hover:bg-white/10 transition-colors"
          >
            导出
          </button>
          {onConvert && (
            <button
              onClick={onConvert}
              disabled={converting}
              className="px-2.5 py-1.5 rounded-md text-[11px] bg-green-500/10 text-green-400/80 hover:bg-green-500/20 transition-colors disabled:opacity-50"
            >
              {converting ? '转换中...' : '转换'}
            </button>
          )}
          <button
            onClick={() => setShowMinimap(!showMinimap)}
            className={`px-2.5 py-1.5 rounded-md text-[11px] transition-colors ${
              showMinimap ? 'bg-violet-500/20 text-violet-300' : 'bg-white/5 text-white/40 hover:bg-white/10'
            }`}
          >
            树视图
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* 对话主体 */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="max-w-3xl mx-auto py-6 px-4">
            {currentPath.map((nodeId) => {
              const node = tree.nodes[nodeId];
              if (!node) return null;

              const isEmpty = !node.content && !node.toolUse && !node.thinking && !node.toolResults && !node.images;
              if (isEmpty) return null;

              const parent = node.parentId ? tree.nodes[node.parentId] : null;
              const isBranchPoint = parent && parent.children.length > 1;
              const siblingIndex = parent ? parent.children.indexOf(nodeId) : 0;
              const siblingCount = parent ? parent.children.length : 1;
              const hasBranches = node.children.length > 1;
              const nodeForks = forkMap?.[nodeId];

              return (
                <div key={nodeId} id={`msg-${nodeId}`}>
                  {isBranchPoint && parent && (
                    <BranchSwitcher
                      parentId={parent.id}
                      currentIndex={siblingIndex}
                      total={siblingCount}
                      onSwitch={(idx) => switchBranch(parent.id, idx)}
                      isSidechain={node.isSidechain}
                    />
                  )}

                  <MessageBubble
                    node={node}
                    isExpanded={expandedNodes.has(nodeId)}
                    onToggleExpand={() => toggleExpand(nodeId)}
                    isHighlighted={searchResults?.includes(nodeId) || false}
                    searchQuery={searchQuery}
                    hasBranches={hasBranches}
                    onFork={onFork}
                  />

                  {/* Fork 标记 */}
                  {nodeForks && nodeForks.length > 0 && (
                    <div className="ml-12 mb-2 flex flex-wrap gap-1">
                      {nodeForks.map(sid => (
                        <button
                          key={sid}
                          onClick={() => onLoadForkSession?.(sid)}
                          className="inline-block text-[10px] text-amber-400/70 bg-amber-400/10 px-2 py-0.5 rounded hover:bg-amber-400/20 transition-colors cursor-pointer"
                        >
                          ⑂ Fork → {sid.slice(0, 8)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {currentPath.length > 0 && (
              <div className="text-center py-8 text-[12px] text-white/20">
                — 对话结束 · 共 {currentPath.length} 条消息 —
              </div>
            )}
          </div>
        </div>

        {/* 树缩略图 */}
        {showMinimap && (
          <div className="w-72 border-l border-white/5 bg-[#0a0a0f] overflow-y-auto">
            <TreeMinimap
              tree={tree}
              currentPath={currentPath}
              onNodeClick={navigateToNode}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function BranchSwitcher({
  parentId,
  currentIndex,
  total,
  onSwitch,
  isSidechain,
}: {
  parentId: string;
  currentIndex: number;
  total: number;
  onSwitch: (index: number) => void;
  isSidechain: boolean;
}) {
  return (
    <div className="flex items-center justify-center gap-2 py-2 my-1">
      <div className={`flex items-center gap-1 px-3 py-1 rounded-full text-[11px] ${
        isSidechain ? 'bg-amber-500/10 border border-amber-500/20' : 'bg-violet-500/10 border border-violet-500/20'
      }`}>
        <button
          onClick={() => onSwitch((currentIndex - 1 + total) % total)}
          className="w-4 h-4 flex items-center justify-center rounded hover:bg-white/10 text-white/50"
        >
          ‹
        </button>
        <span className={isSidechain ? 'text-amber-400' : 'text-violet-400'}>
          分支 {currentIndex + 1}/{total}
        </span>
        <button
          onClick={() => onSwitch((currentIndex + 1) % total)}
          className="w-4 h-4 flex items-center justify-center rounded hover:bg-white/10 text-white/50"
        >
          ›
        </button>
      </div>
    </div>
  );
}

