import React, { useEffect, useState } from 'react';
import { ExternalLink, Layers, Loader2, Image as ImageIcon } from 'lucide-react';
import { PixivPost, PostTag } from '../types';
import { TagPill } from './TagPill';
import { motion } from 'motion/react';

interface PostCardProps {
  key?: React.Key;
  post: PixivPost;
  index: number;
}

export function PostCard({ post, index }: PostCardProps) {
  const [tags, setTags] = useState<PostTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    async function fetchDetails() {
      try {
        const response = await fetch(`/api/post/${post.id}`);
        if (!response.ok) throw new Error('Failed to fetch details');
        const data = await response.json();
        setTags(data.tags || []);
      } catch (err) {
        console.error(err);
        setError(true);
      } finally {
        setLoading(false);
      }
    }
    
    fetchDetails();
  }, [post.id]);

  const pixivUrl = `https://www.pixiv.net/en/artworks/${post.id}`;
  const imageUrl = `/api/image?url=${encodeURIComponent(post.thumbUrl)}`;

  return (
    <motion.div 
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: Math.min(index * 0.05, 0.5) }}
      className="relative flex flex-col justify-end bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden hover:shadow-blue-500/20 hover:shadow-2xl hover:border-blue-500/50 hover:-translate-y-1 transition-all group w-full min-h-[350px] sm:min-h-[400px]"
    >
      <div className="absolute inset-0 bg-slate-800">
        {!post.thumbUrl ? (
           <div className="absolute inset-0 flex flex-col justify-center items-center text-slate-600 text-xs">
             <ImageIcon size={32} className="mb-2 opacity-50" />
             <span>No Image</span>
           </div>
        ) : (
          <img 
            src={imageUrl} 
            alt={post.title}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            loading="lazy"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '';
              (e.currentTarget as HTMLImageElement).className = 'hidden';
            }}
          />
        )}
      </div>

      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/80 to-transparent pointer-events-none" />

      <div className="relative z-10 flex flex-col p-5 sm:p-6 w-full">
        <div className="mb-4">
          <h3 className="text-2xl sm:text-3xl font-bold text-white mb-2 line-clamp-2 drop-shadow-lg" title={post.title}>
            {post.title}
          </h3>
          <a 
            href={pixivUrl} 
            target="_blank" 
            rel="noopener noreferrer"
            className="inline-flex items-center text-sm font-medium text-blue-300 hover:text-blue-200 transition-colors drop-shadow"
          >
            Pixiv ID: {post.id} <ExternalLink size={14} className="ml-1.5" />
          </a>
        </div>
        
        <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center shrink-0">
          <Layers size={14} className="mr-2" /> 
          Tags
        </div>
        
        <div className="w-full">
          {loading ? (
            <div className="flex items-center text-slate-400 text-sm py-2">
              <Loader2 size={16} className="animate-spin mr-2" /> Resolving tags...
            </div>
          ) : error ? (
            <div className="text-red-400 text-sm p-3 bg-red-950/50 backdrop-blur-md rounded-lg border border-red-900/50">
              Failed to load tags.
            </div>
          ) : tags.length === 0 ? (
            <div className="text-slate-400 text-sm italic py-2">
              No tags found.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 content-start max-h-[120px] overflow-y-auto custom-scrollbar pr-2">
              {tags.map((tag, idx) => (
                <TagPill key={`${tag.original}-${idx}`} tag={tag} />
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
