import { Star } from 'lucide-react';
import type { Tool } from '../../lib/types';
import { actions, useStore } from '../../lib/store';
import { ToolTile } from '../ui';

/** One entry in a folder: page icon, name and what it does. */
export function ToolCard({ tool }: { tool: Tool }) {
  const { favorites } = useStore();
  const starred = favorites.includes(tool.id);
  return (
    <div className="group relative">
      <a href={`/${tool.id}`} data-tool={tool.id} className="flex h-full gap-3.5 rounded-xl p-3 pr-10 hover:bg-surface-2">
        <ToolTile tool={tool} />
        <span className="min-w-0">
          <span className="text-[15px] font-bold text-fg">
            <span className="mark-hover">{tool.title}</span>
            {tool.badge === 'New' && (
              <span className="ml-2 rounded-lg bg-marker px-1.5 py-0.5 align-middle text-[11px] font-bold text-marker-ink">New</span>
            )}
          </span>
          <span className="mt-0.5 block text-[13px] leading-snug text-muted">{tool.description}</span>
        </span>
      </a>
      <button
        onClick={() => actions.toggleFavorite(tool.id)}
        aria-pressed={starred}
        aria-label={`${starred ? 'Remove from' : 'Add to'} favourites: ${tool.title}`}
        className={`icon-btn absolute right-1 top-1.5 h-8 w-8 ${starred ? 'text-amber-500' : 'text-faint sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover:opacity-100'}`}
      >
        <Star size={15} fill={starred ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
}
