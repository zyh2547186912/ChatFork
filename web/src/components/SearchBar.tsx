import { useState } from 'react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  resultCount?: number | null;
  onNavigate: (index: number) => void;
}

export default function SearchBar({ value, onChange, resultCount, onNavigate }: Props) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  const handleNext = () => {
    if (resultCount && resultCount > 0) {
      const next = (currentIdx + 1) % resultCount;
      setCurrentIdx(next);
      onNavigate(next);
    }
  };

  const handlePrev = () => {
    if (resultCount && resultCount > 0) {
      const prev = (currentIdx - 1 + resultCount) % resultCount;
      setCurrentIdx(prev);
      onNavigate(prev);
    }
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        className="px-2.5 py-1.5 rounded-md text-[11px] bg-white/5 text-white/40 hover:bg-white/10 transition-colors"
      >
        搜索
      </button>
    );
  }

  return (
    <div className="flex items-center gap-1.5 bg-white/5 border border-white/10 rounded-lg px-2.5 py-1">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/30">
        <circle cx="11" cy="11" r="8"/>
        <path d="m21 21-4.3-4.3"/>
      </svg>
      <input
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setCurrentIdx(0); }}
        placeholder="搜索消息内容..."
        className="bg-transparent text-[12px] text-white/70 placeholder:text-white/20 outline-none w-36"
        autoFocus
      />
      {resultCount !== null && resultCount !== undefined && value && (
        <div className="flex items-center gap-1 text-[11px] text-white/40">
          <span>{resultCount > 0 ? `${currentIdx + 1}/${resultCount}` : '无结果'}</span>
          {resultCount > 0 && (
            <>
              <button onClick={handlePrev} className="hover:text-white/70">▲</button>
              <button onClick={handleNext} className="hover:text-white/70">▼</button>
            </>
          )}
        </div>
      )}
      <button
        onClick={() => { setIsOpen(false); onChange(''); }}
        className="text-white/30 hover:text-white/60 text-sm ml-1"
      >
        ×
      </button>
    </div>
  );
}
