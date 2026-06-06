import { useState, useEffect } from 'react';
import type { Project, Session, ConversationTree } from '../types';

interface Props {
  onSelect: (projectId: string, sessionId: string, source: string | undefined, tree: ConversationTree) => void;
}

export default function SessionList({ onSelect }: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [expandedProject, setExpandedProject] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [loadingTree, setLoadingTree] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ projectId: string; sessionId: string } | null>(null);
  const [sourceFilter, setSourceFilter] = useState<'claude' | 'codex'>('claude');
  const [sortBy, setSortBy] = useState<'time' | 'size' | 'messages'>('time');
  const [forkFilter, setForkFilter] = useState<'all' | 'root' | 'fork'>('all');

  useEffect(() => {
    fetch('/api/projects')
      .then(r => r.json())
      .then(setProjects)
      .catch(() => {});
  }, []);

  const loadSessions = async (projectId: string) => {
    if (expandedProject === projectId) {
      setExpandedProject(null);
      return;
    }
    setExpandedProject(projectId);
    setLoading(true);
    try {
      const res = await fetch(`/api/sessions/${projectId}`);
      const data = await res.json();
      setSessions(data);
    } catch {
      setSessions([]);
    }
    setLoading(false);
  };

  const loadTree = async (projectId: string, sessionId: string) => {
    setActiveSession(sessionId);
    setLoadingTree(true);
    try {
      const res = await fetch(`/api/tree/${projectId}/${sessionId}`);
      const tree = await res.json();
      const source = projectId.startsWith('codex:') ? 'codex' : 'claude';
      onSelect(projectId, sessionId, source, tree);
    } catch {
      // handle error
    }
    setLoadingTree(false);
  };

  const handleDelete = async () => {
    if (!deleteConfirm) return;
    try {
      const res = await fetch(`/api/sessions/${deleteConfirm.projectId}/${deleteConfirm.sessionId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSessions(prev => prev.filter(s => s.id !== deleteConfirm.sessionId));
        if (activeSession === deleteConfirm.sessionId) {
          setActiveSession(null);
        }
      } else {
        alert('删除失败: ' + (data.error || '未知错误'));
      }
    } catch {
      alert('删除请求失败');
    }
    setDeleteConfirm(null);
  };

  /** Sort + filter + nest forks under their source session. Returns flat rows with depth. */
  const buildRows = (list: Session[]): { session: Session; depth: number }[] => {
    const cmp = (a: Session, b: Session): number => {
      if (sortBy === 'size') return b.size - a.size;
      if (sortBy === 'messages') return (b.messageCount || 0) - (a.messageCount || 0);
      return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime();
    };

    if (forkFilter === 'root') return list.filter(s => !s.isFork).sort(cmp).map(session => ({ session, depth: 0 }));
    if (forkFilter === 'fork') return list.filter(s => s.isFork).sort(cmp).map(session => ({ session, depth: 0 }));

    // 'all': nest forks under their in-list source (fork lineage tree)
    const byId = new Map(list.map(s => [s.id, s]));
    const childrenOf = new Map<string, Session[]>();
    const roots: Session[] = [];
    for (const s of list) {
      const srcId = s.forkOf?.sessionId;
      if (srcId && byId.has(srcId)) {
        (childrenOf.get(srcId) || childrenOf.set(srcId, []).get(srcId)!).push(s);
      } else {
        roots.push(s);
      }
    }
    const rows: { session: Session; depth: number }[] = [];
    const emit = (s: Session, depth: number, seen: Set<string>) => {
      if (seen.has(s.id)) return;
      seen.add(s.id);
      rows.push({ session: s, depth });
      const kids = (childrenOf.get(s.id) || []).sort(cmp);
      for (const k of kids) emit(k, depth + 1, seen);
    };
    const seen = new Set<string>();
    for (const r of roots.sort(cmp)) emit(r, 0, seen);
    // any session whose source was filtered/missing and not yet emitted
    for (const s of list) if (!seen.has(s.id)) emit(s, 0, seen);
    return rows;
  };

  /** Format folder name for display */
  const formatProjectName = (project: Project): string => {
    if (project.source === 'codex') {
      // Show the cwd path nicely
      const parts = project.path.replace(/\\/g, '/').split('/');
      return parts[parts.length - 1] || project.path;
    }
    // Claude: extract meaningful part: "F--github-proj" → "github-proj"
    const parts = project.id.split('--');
    return parts.length > 1 ? parts.slice(1).join('/') : project.id;
  };

  const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  };

  const formatDate = (iso: string): string => {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHr / 24);

    if (diffMin < 1) return '刚刚';
    if (diffMin < 60) return `${diffMin} 分钟前`;
    if (diffHr < 24) return `${diffHr} 小时前`;
    if (diffDay < 7) return `${diffDay} 天前`;
    return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  };

  if (projects.length === 0) {
    return (
      <div className="p-5 text-center">
        <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-white/5 flex items-center justify-center">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/20">
            <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"/>
          </svg>
        </div>
        <p className="text-xs text-white/30">未找到 Claude Code 或 Codex 项目</p>
        <p className="text-[11px] text-white/20 mt-1">请确认 ~/.claude/projects 或 ~/.codex 目录存在</p>
      </div>
    );
  }

  const filteredProjects = projects.filter(p => (p.source || 'claude') === sourceFilter);

  return (
    <div className="py-2">
      {/* Source filter tabs */}
      <div className="px-4 py-2 flex items-center gap-1">
        <button
          onClick={() => { setSourceFilter('claude'); setExpandedProject(null); }}
          className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
            sourceFilter === 'claude'
              ? 'bg-violet-500/20 text-violet-300'
              : 'text-white/35 hover:text-white/55 hover:bg-white/[0.04]'
          }`}
        >
          Claude Code
        </button>
        <button
          onClick={() => { setSourceFilter('codex'); setExpandedProject(null); }}
          className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
            sourceFilter === 'codex'
              ? 'bg-green-500/20 text-green-300'
              : 'text-white/35 hover:text-white/55 hover:bg-white/[0.04]'
          }`}
        >
          Codex
        </button>
      </div>

      {filteredProjects.map(project => (
        <div key={project.id}>
          <button
            onClick={() => loadSessions(project.id)}
            className={`w-full text-left px-4 py-2.5 flex items-center gap-2.5 transition-colors hover:bg-white/[0.03] ${
              expandedProject === project.id ? 'bg-white/[0.03]' : ''
            }`}
          >
            <svg
              width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              className={`text-white/30 transition-transform flex-shrink-0 ${expandedProject === project.id ? 'rotate-90' : ''}`}
            >
              <path d="M9 18l6-6-6-6"/>
            </svg>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-white/80 truncate">{formatProjectName(project)}</p>
            </div>
            <span className="text-[11px] text-white/20 flex-shrink-0">
              {project.sessionCount} 个会话
            </span>
          </button>

          {expandedProject === project.id && (
            <div className="pb-1">
              {loading ? (
                <div className="px-4 py-3 flex items-center gap-2">
                  <div className="w-3 h-3 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
                  <span className="text-xs text-white/30">加载中...</span>
                </div>
              ) : sessions.length === 0 ? (
                <p className="px-9 py-2 text-xs text-white/20">暂无会话</p>
              ) : (
                <>
                  {/* 排序 / 筛选控件 */}
                  <div className="px-9 py-1.5 flex items-center gap-1.5 flex-wrap">
                    <SmallSelect
                      value={sortBy}
                      onChange={(v) => setSortBy(v as any)}
                      options={[['time', '最近'], ['messages', '消息数'], ['size', '大小']]}
                    />
                    <SmallSelect
                      value={forkFilter}
                      onChange={(v) => setForkFilter(v as any)}
                      options={[['all', '全部'], ['root', '仅主线'], ['fork', '仅 Fork']]}
                    />
                  </div>
                  {buildRows(sessions).map(({ session, depth }) => (
                  <div
                    key={session.id}
                    className={`group relative w-full text-left pr-4 py-2 transition-colors ${
                      activeSession === session.id
                        ? 'bg-violet-500/10 border-l-2 border-violet-500'
                        : 'hover:bg-white/[0.02] border-l-2 border-transparent'
                    }`}
                    style={{ paddingLeft: 36 + depth * 14 }}
                  >
                    <button
                      onClick={() => loadTree(project.id, session.id)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center gap-2">
                        {session.isFork && <span className="text-[11px] text-amber-400/80 flex-shrink-0">⑂</span>}
                        <span className={`text-[12px] truncate flex-1 ${activeSession === session.id ? 'text-violet-200' : 'text-white/70'}`}>
                          {session.title || session.threadName || session.id.slice(0, 8)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-white/25">
                        <span>{formatDate(session.lastModified)}</span>
                        <span className="text-white/10">·</span>
                        <span>{formatSize(session.size)}</span>
                        {typeof session.messageCount === 'number' && session.messageCount > 0 && (
                          <>
                            <span className="text-white/10">·</span>
                            <span>{session.messageCount} 条</span>
                          </>
                        )}
                        {session.forkOf && (
                          <span className="ml-1 text-amber-400/60 font-mono">fork of {session.forkOf.sessionId.slice(0, 8)}</span>
                        )}
                      </div>
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); setDeleteConfirm({ projectId: project.id, sessionId: session.id }); }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-500/20 transition-all"
                      title="删除会话"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-red-400/60 hover:text-red-400">
                        <path d="M3 6h18"/><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                      </svg>
                    </button>
                  </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      ))}

      {loadingTree && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl px-6 py-4 flex items-center gap-3">
            <div className="w-4 h-4 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
            <span className="text-sm text-white/70">正在解析对话树...</span>
          </div>
        </div>
      )}

      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setDeleteConfirm(null)}>
          <div className="bg-[#1a1a2e] border border-white/10 rounded-xl p-6 max-w-sm mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-medium text-white mb-3">确认删除</h3>
            <p className="text-xs text-white/50 mb-2">
              确定要删除此会话？此操作不可撤销。
            </p>
            <p className="text-[11px] text-white/30 font-mono mb-5">
              {deleteConfirm.sessionId.slice(0, 8)}...
            </p>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setDeleteConfirm(null)} className="px-3 py-1.5 rounded-md text-xs bg-white/5 text-white/40 hover:bg-white/10">
                取消
              </button>
              <button onClick={handleDelete} className="px-3 py-1.5 rounded-md text-xs bg-red-500/20 text-red-300 hover:bg-red-500/30">
                删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SmallSelect({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="bg-white/[0.04] border border-white/10 rounded text-[10px] text-white/50 px-1.5 py-0.5 outline-none hover:bg-white/[0.07] cursor-pointer"
    >
      {options.map(([v, label]) => (
        <option key={v} value={v} className="bg-[#1a1a2e] text-white/80">{label}</option>
      ))}
    </select>
  );
}
