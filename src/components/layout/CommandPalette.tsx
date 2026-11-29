import { useEffect, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { searchTools } from '../../tools/registry';
import { navigate } from '../../lib/router';
import { ToolTile } from '../ui';

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const results = searchTools(query);
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);
  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const open = (id: string) => {
    onClose();
    navigate(id);
  };

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === dialog.current && onClose()}
      className="mx-auto mt-[10vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border border-line bg-surface p-0 text-fg shadow-lift backdrop:bg-black/50"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} className="text-faint" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && results[index]) {
              open(results[index].id);
            }
          }}
          placeholder="What do you want to do?"
          aria-label="Search tools"
          className="w-full bg-transparent py-4 text-base outline-none placeholder:text-faint"
        />
      </div>
      <ul ref={list} className="max-h-[55vh] overflow-y-auto p-2" role="listbox">
        {results.map((t, i) => (
          <li key={t.id} role="option" aria-selected={i === index}>
            <button
              onClick={() => open(t.id)}
              onMouseMove={() => setIndex(i)}
              className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left ${i === index ? 'bg-brand-soft' : ''}`}
            >
              <ToolTile tool={t} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t.title}</span>
                <span className="block truncate text-xs text-muted">{t.description}</span>
              </span>
              {i === index && <CornerDownLeft size={15} className="text-faint" />}
            </button>
          </li>
        ))}
        {!results.length && <li className="p-8 text-center text-sm text-muted">No tool matches “{query}”.</li>}
      </ul>
    </dialog>
  );
}
