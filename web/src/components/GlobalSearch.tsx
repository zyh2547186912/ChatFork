import { useState, useRef, useEffect } from 'react';

interface SearchResult {
  projectId: string;
  sessionId: string;
  nodeId: string;
  role: string;
  content: string;
  timestamp: string;
  matchContext: string;
}

interface Props {
  onClose: () => void;
  onNavigate: (projectId: string, sessionId: string) => void;
}

export default function GlobalSearch({ onClose, onNavigate }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSearch = async () => {
    if (query.trim().length < 2) return;
    setLoading(true);
    setSearched(true);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await res.json();
      setResults(data.results || []);
    } catch {
      setResults([]);
    }
    setLoading(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSearch();
    if (e.key === 'Escape') onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-start justify-center pt-[10vh] z-50" onClick={onClose}>
      <div className="w-full max-w-2xl mx-4 bg-[#12121f] border border-white/10 rounded-xl shadow-2xl" onClick={e => e.stopPropagation()}>
        {/* 搜索输入 */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-white/5">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/30 flex-shrink-0">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="搜索所有会话中的消息内容..."
            className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none"
          />
          {loading && (
            <div className="w-4 h-4 border-2 border-violet-500/30 border-t-violet-500 rounded-full animate-spin" />
          )}
          <button onClick={onClose} className="text-white/30 hover:text-white/60 text-sm">
            ESC
          </button>
        </div>

        {/* 搜索结果 */}
        <div className="max-h-[60vh] overflow-y-auto">
          {!searched && (
            <div className="px-5 py-8 text-center text-[12px] text-white/20">
              输入关键词后按 Enter 搜索所有项目的对话历史
            </div>
          )}

          {searched && results.length === 0 && !loading && (
            <div className="px-5 py-8 text-center text-[12px] text-white/30">
              未找到匹配结果
            </div>
          )}

          {results.map((result, i) => (
            <button
              key={`${result.sessionId}-${result.nodeId}-${i}`}
              onClick={() => onNavigate(result.projectId, result.sessionId)}
              className="w-full text-left px-5 py-3 border-b border-white/5 hover:bg-white/[0.03] transition-colors"
            >
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                  result.role === 'user' ? 'bg-blue-500/15 text-blue-300' : 'bg-emerald-500/15 text-emerald-300'
                }`}>
                  {result.role === 'user' ? '用户' : '助手'}
                </span>
                <span className="text-[10px] text-white/20 font-mono">{result.projectId}</span>
                <span className="text-[10px] text-white/15 ml-auto">
                  {result.timestamp ? new Date(result.timestamp).toLocaleDateString('zh-CN') : ''}
                </span>
              </div>
              <p className="text-[12px] text-white/50 leading-relaxed">
                {highlightMatch(result.matchContext, query)}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function highlightMatch(text: string, query: string) {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${escapeRegex(query)})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === query.toLowerCase()
      ? <mark key={i} className="bg-yellow-500/30 text-yellow-200 rounded px-0.5">{part}</mark>
      : part
  );
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
