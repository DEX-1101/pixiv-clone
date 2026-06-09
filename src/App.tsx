import React, { useState, useEffect, useRef } from 'react';
import { Search, Loader2, AlertCircle, Hash, History, X, Copy, Download, Upload } from 'lucide-react';
import { PixivPost } from './types';
import { PostCard } from './components/PostCard';
import { motion, AnimatePresence } from 'motion/react';

export default function App() {
  const [query, setQuery] = useState('');
  const [searchedQuery, setSearchedQuery] = useState('');
  const [posts, setPosts] = useState<PixivPost[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [savedTags, setSavedTags] = useState<{ tag: any, count: number }[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportCSV = () => {
    const header = "original,translated,count\n";
    const rows = savedTags.map(t => {
      const orig = `"${t.tag.original.replace(/"/g, '""')}"`;
      const trans = `"${(t.tag.translated || '').replace(/"/g, '""')}"`;
      return `${orig},${trans},${t.count}`;
    }).join('\n');
    
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "pixiv_tags_history.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const importCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const lines = text.split(/\r?\n/);
      if (lines.length <= 1) return;

      const newTagsMap = new Map();
      savedTags.forEach(t => newTagsMap.set(t.tag.original, t));

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        let cols = [];
        let keep = false;
        let token = '';
        for (let j = 0; j < line.length; j++) {
            const ch = line[j];
            if (ch === '"') {
                keep = !keep;
            } else if (ch === ',' && !keep) {
                cols.push(token);
                token = '';
            } else {
                token += ch;
            }
        }
        cols.push(token);

        if (cols.length < 3) continue;

        const original = cols[0];
        const translated = cols[1];
        const count = parseInt(cols[2], 10) || 1;

        if (original) {
            if (newTagsMap.has(original)) {
                newTagsMap.get(original).count += count;
                if (!newTagsMap.get(original).tag.translated && translated) {
                    newTagsMap.get(original).tag.translated = translated;
                }
            } else {
                newTagsMap.set(original, { tag: { original, translated }, count });
            }
        }
      }

      const mergedTags = Array.from(newTagsMap.values()).sort((a, b) => b.count - a.count);
      setSavedTags(mergedTags);
      localStorage.setItem('pixivTagHistory', JSON.stringify(mergedTags));
    };
    reader.readAsText(file);
    
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    const stored = localStorage.getItem('pixivTagHistory');
    if (stored) {
      try {
        setSavedTags(JSON.parse(stored));
      } catch (e) {}
    }

    const handleTagCopied = (e: any) => {
      const tag = e.detail;
      setSavedTags(prev => {
        const newTags = [...prev];
        const existingIdx = newTags.findIndex(t => t.tag.original === tag.original);
        if (existingIdx >= 0) {
          newTags[existingIdx].count += 1;
        } else {
          newTags.push({ tag, count: 1 });
        }
        newTags.sort((a, b) => b.count - a.count);
        localStorage.setItem('pixivTagHistory', JSON.stringify(newTags));
        return newTags;
      });
    };

    window.addEventListener('tagCopied', handleTagCopied);
    return () => window.removeEventListener('tagCopied', handleTagCopied);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
        setShowHistory(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const fetchSuggestions = async () => {
      if (!query) {
        setSuggestions([]);
        return;
      }
      
      const words = query.split(/[\s,]+/);
      const lastWord = words[words.length - 1];
      
      if (!lastWord || lastWord.length < 2) {
        setSuggestions([]);
        return;
      }

      try {
        const res = await fetch(`/api/autocomplete?q=${encodeURIComponent(lastWord)}`);
        if (res.ok) {
          const data = await res.json();
          setSuggestions(data.tags || []);
        }
      } catch (err) {
        console.error("Failed to fetch suggestions", err);
      }
    };

    const debounceTimer = setTimeout(fetchSuggestions, 300);
    return () => clearTimeout(debounceTimer);
  }, [query]);

  const handleSuggestionClick = (tag: string) => {
    const words = query.split(/[\s,]+/);
    words.pop(); // remove the partial word
    const newQuery = [...words, tag].join(' ') + ' ';
    setQuery(newQuery);
    setShowSuggestions(false);
  };

  const appendToSearch = (tagOriginal: string) => {
    const words = query.trim() ? query.split(/[\s,]+/) : [];
    const newQuery = [...words, tagOriginal].join(' ') + ' ';
    setQuery(newQuery);
  };

  const removeTagHistory = (e: React.MouseEvent, original: string) => {
    e.stopPropagation();
    setSavedTags(prev => {
      const newTags = prev.filter(t => t.tag.original !== original);
      localStorage.setItem('pixivTagHistory', JSON.stringify(newTags));
      return newTags;
    });
  };

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    setSearchedQuery(query);
    setPosts([]);
    setPage(1);
    setShowHistory(false);
    setShowSuggestions(false);

    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&page=1`);
      if (!res.ok) {
        throw new Error('Failed to perform search. Please try again later.');
      }
      
      const data = await res.json();
      setPosts(data.posts || []);
      
      if (data.posts?.length === 0) {
        setError('No posts found matching these criteria on Pixiv.');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMore = async () => {
    if (!searchedQuery || loadingMore) return;
    setLoadingMore(true);
    const nextPage = page + 1;
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(searchedQuery)}&page=${nextPage}`);
      if (!res.ok) throw new Error('Failed to load more posts.');
      
      const data = await res.json();
      if (data.posts && data.posts.length > 0) {
        setPosts(prev => [...prev, ...data.posts]);
        setPage(nextPage);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load more.');
    } finally {
      setLoadingMore(false);
    }
  };

  const isSearching = loading || searchedQuery || posts.length > 0 || error !== null;

  const filteredSavedTags = savedTags.filter(({ tag }) => 
    tag.original.toLowerCase().includes(historySearchQuery.toLowerCase()) || 
    (tag.translated && tag.translated.toLowerCase().includes(historySearchQuery.toLowerCase()))
  );

  return (
    <div className="relative min-h-screen bg-slate-950 text-slate-50 font-sans selection:bg-blue-500/30 overflow-hidden flex flex-col items-center">
      
      {/* Floating Transition Search Bar */}
      <div 
        ref={searchContainerRef}
        className={`fixed z-50 w-full left-0 flex justify-center pointer-events-none transition-all duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] ${
        isSearching ? 'bottom-8 translate-y-0' : 'top-[50%] -translate-y-[50%]'
      }`}>
        <div className="pointer-events-auto relative w-[90%] max-w-4xl flex items-start gap-3">
          
          <div className="flex-grow relative flex flex-col items-center w-full">
            <form onSubmit={handleSearch} className="relative group rounded-2xl overflow-hidden backdrop-blur-xl w-full transition-shadow shadow-[0_8px_40px_rgb(0,0,0,0.6)] border border-slate-700/60 bg-slate-900/80">
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                  if (showHistory) setShowHistory(false);
                }}
                onFocus={() => setShowSuggestions(true)}
                placeholder="Search Pixiv (e.g. hiyuki, wuthering waves)"
                className="block w-full pl-6 pr-16 py-[1.125rem] bg-transparent leading-5 text-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:bg-slate-800/50 transition-all z-0"
              />
              <div className="absolute inset-y-0 right-2 flex items-center z-10">
                <button
                  type="submit"
                  disabled={loading || !query.trim()}
                  className="p-2.5 rounded-xl text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 transition-all outline-none"
                >
                  {loading ? <Loader2 size={22} className="animate-spin" /> : <Search size={22} />}
                </button>
              </div>
            </form>

            {/* Autocomplete Dropdown */}
            <AnimatePresence>
              {showSuggestions && suggestions.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  className={`absolute w-full mt-2 bg-slate-900/95 backdrop-blur-xl border border-slate-700/60 shadow-2xl rounded-2xl overflow-hidden z-20 ${
                    isSearching ? 'bottom-[105%] mb-2 mt-0' : 'top-full mt-2'
                  }`}
                >
                  <div className="max-h-64 overflow-y-auto custom-scrollbar p-1">
                    {suggestions.map((tag, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSuggestionClick(tag.name)}
                        className="w-full text-left px-4 py-3 hover:bg-blue-500/20 active:bg-blue-500/30 rounded-xl transition-colors flex items-center justify-between group"
                      >
                        <div className="flex items-center gap-3">
                          <Hash size={16} className="text-slate-500 group-hover:text-blue-400" />
                          <span className="text-slate-200 group-hover:text-blue-100 font-medium truncate max-w-[200px] sm:max-w-sm">
                            {tag.name.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span className="text-xs text-slate-500 group-hover:text-blue-300/70 font-mono shrink-0">
                          {tag.postCount.toLocaleString()} posts
                        </span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* History Button (Outside search bar) */}
          <button 
            type="button"
            onClick={() => {
              setShowHistory(!showHistory);
              if (showSuggestions) setShowSuggestions(false);
            }}
            className={`shrink-0 h-[62px] w-[62px] rounded-2xl backdrop-blur-xl border border-slate-700/60 shadow-[0_8px_40px_rgb(0,0,0,0.6)] transition-all flex items-center justify-center outline-none ${
              showHistory ? 'bg-blue-600 text-white border-blue-500' : 'bg-slate-900/80 text-slate-400 hover:text-blue-400 hover:bg-slate-800'
            }`}
            title="Saved Tags History"
          >
             <History size={24} />
          </button>

          {/* Tag History Dropdown */}
          <AnimatePresence>
            {showHistory && savedTags.length > 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: isSearching ? -10 : 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: isSearching ? -10 : 10 }}
                transition={{ duration: 0.15 }}
                className={`absolute right-0 w-80 sm:w-96 bg-slate-900/95 backdrop-blur-xl border border-slate-700/60 shadow-2xl rounded-2xl overflow-hidden z-30 ${
                  isSearching ? 'bottom-[105%] mb-2' : 'top-full mt-2'
                }`}
              >
                <div className="p-4 border-b border-slate-700/50 bg-slate-900/50">
                  <div className="flex justify-between items-center mb-3">
                    <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                      <History size={16} className="text-blue-400" />
                      Frequently Copied Tags
                    </h3>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="p-1.5 text-slate-400 hover:text-blue-400 hover:bg-slate-800 rounded-lg transition-colors"
                        title="Import CSV"
                      >
                        <Upload size={16} />
                      </button>
                      <button 
                        onClick={exportCSV}
                        className="p-1.5 text-slate-400 hover:text-green-400 hover:bg-slate-800 rounded-lg transition-colors"
                        title="Export CSV"
                      >
                        <Download size={16} />
                      </button>
                      <button 
                        onClick={() => setShowHistory(false)}
                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors ml-1"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept=".csv"
                    ref={fileInputRef}
                    onChange={importCSV}
                    className="hidden"
                  />
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Search size={14} className="text-slate-500" />
                    </div>
                    <input
                      type="text"
                      className="block w-full pl-9 pr-3 py-1.5 bg-slate-800/80 border border-slate-700 rounded-lg text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500/50 focus:bg-slate-800 transition-colors"
                      placeholder="Search history..."
                      value={historySearchQuery}
                      onChange={(e) => setHistorySearchQuery(e.target.value)}
                    />
                  </div>
                </div>
                <div className="max-h-72 overflow-y-auto custom-scrollbar p-2">
                  {filteredSavedTags.length === 0 ? (
                    <div className="text-center text-slate-500 py-4 text-sm">No matching tags found.</div>
                  ) : (
                    filteredSavedTags.map(({ tag, count }, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between group px-3 py-2 rounded-xl hover:bg-slate-800/50 transition-colors"
                      >
                        <button 
                          type="button"
                          onClick={() => appendToSearch(tag.original)}
                          className="flex-grow text-left pr-2 truncate block outline-none border-none bg-transparent"
                        >
                          <div className="text-sm font-medium text-slate-200 group-hover:text-blue-300 transition-colors truncate">
                            {tag.original}
                          </div>
                          <div className="text-xs text-slate-500 truncate" title={tag.translated}>
                            {tag.translated || 'No translation'}
                          </div>
                        </button>
                        
                        <div className="flex flex-col items-end shrink-0 gap-2">
                          <span className="text-[10px] font-mono text-slate-600 font-semibold px-1.5 py-0.5 rounded bg-slate-800" title="Copy count">
                            {count}
                          </span>
                          <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(tag.original);
                              }}
                              className="p-1 hover:bg-blue-500/20 hover:text-blue-400 text-slate-400 rounded transition-colors"
                              title="Copy Tag"
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => removeTagHistory(e, tag.original)}
                              className="p-1 hover:bg-red-500/20 hover:text-red-400 text-slate-400 rounded transition-colors"
                              title="Remove from history"
                            >
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
            
            {showHistory && savedTags.length === 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: isSearching ? -10 : 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: isSearching ? -10 : 10 }}
                className={`absolute right-0 w-80 sm:w-96 bg-slate-900/95 backdrop-blur-xl border border-slate-700/60 shadow-2xl rounded-2xl overflow-hidden z-30 p-8 text-center ${
                  isSearching ? 'bottom-[105%] mb-2' : 'top-full mt-2'
                }`}
              >
                <History size={32} className="mx-auto text-slate-700 mb-3" />
                <p className="text-slate-400 text-sm">No tags saved yet.</p>
                <p className="text-slate-500 text-xs mt-1">Copy tags from posts to see them here.</p>
              </motion.div>
            )}
          </AnimatePresence>

        </div>
      </div>

      {/* Main Full-Screen Display Area */}
      <main className="flex-grow w-full h-screen px-4 md:px-8 pt-6 pb-40 overflow-y-auto custom-scrollbar relative">
        <AnimatePresence mode="wait">
          {loading && posts.length === 0 && (
            <motion.div 
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-24"
            >
              <Loader2 size={48} className="animate-spin text-blue-500 mb-4" />
              <p className="text-slate-400 text-lg font-medium animate-pulse">Searching the repository...</p>
            </motion.div>
          )}

          {error && (
            <motion.div 
              key="error"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-xl pb-24"
            >
              <div className="bg-red-500/10 backdrop-blur-md border border-red-500/20 rounded-2xl p-6 flex items-start gap-4 text-red-400 shadow-xl">
                <AlertCircle className="flex-shrink-0 mt-1" size={28} />
                <div>
                  <h3 className="font-semibold text-xl text-red-300">Search Failed</h3>
                  <p className="opacity-90 mt-2 text-lg">{error}</p>
                </div>
              </div>
            </motion.div>
          )}

          {!loading && !error && posts.length === 0 && searchedQuery && (
            <motion.div 
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center pointer-events-none pb-24"
            >
              <p className="text-slate-400 text-xl">No results found for "<span className="text-slate-200 font-medium">{searchedQuery}</span>"</p>
            </motion.div>
          )}

          {!loading && !error && posts.length > 0 && (
            <motion.div 
              key="gallery"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full pb-10"
            >
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 max-w-[2400px] mx-auto w-full pt-4">
                {posts.map((post, i) => (
                  <PostCard key={post.id} post={post} index={i} />
                ))}
              </div>
              
              <div className="flex justify-center mt-12 mb-8">
                <button
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="px-8 py-3 rounded-xl font-medium text-white bg-slate-800 border border-slate-700 hover:bg-slate-700 hover:border-slate-600 shadow-lg disabled:opacity-50 transition-all flex items-center gap-2"
                >
                  {loadingMore ? <Loader2 size={20} className="animate-spin" /> : null}
                  {loadingMore ? 'Loading More...' : 'Load More Results'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
