import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { PostTag } from '../types';

interface TagPillProps {
  key?: React.Key;
  tag: PostTag;
}

export function TagPill({ tag }: TagPillProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(tag.original);
    setCopied(true);
    window.dispatchEvent(new CustomEvent('tagCopied', { detail: tag }));
    setTimeout(() => setCopied(false), 2000);
  };

  const tagUrl = `https://www.pixiv.net/en/tags/${encodeURIComponent(tag.original)}/artworks`;

  return (
    <div className="inline-flex items-center bg-slate-800/80 border border-slate-700 py-1.5 px-3 rounded-lg font-mono text-xs transition-colors hover:border-slate-600 group">
      <a 
        href={tagUrl} 
        target="_blank" 
        rel="noopener noreferrer"
        className="text-slate-400 hover:text-blue-400 transition-colors mr-2 max-w-[200px] sm:max-w-[12rem] xl:max-w-sm truncate"
        title={`${tag.original} (${tag.translated})`}
      >
        <span className="text-slate-300">{tag.original}</span> <span className="text-slate-500">({tag.translated})</span>
      </a>
      <button 
        onClick={handleCopy}
        className="text-slate-500 hover:text-blue-400 focus:outline-none flex-shrink-0 transition-colors"
        title="Copy Original Tag"
      >
        {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
      </button>
    </div>
  );
}
