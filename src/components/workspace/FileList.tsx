import { useState } from 'react';
import { ArrowDownAZ, ArrowLeft, ArrowRight, FileText, Lock, Plus, RotateCw, X } from 'lucide-react';
import type { InputFile, Tool } from '../../lib/types';
import { formatBytes, extension } from '../../lib/files';

export function FileList({
  tool,
  files,
  setFiles,
  onAdd,
}: {
  tool: Tool;
  files: InputFile[];
  setFiles: (update: (f: InputFile[]) => InputFile[]) => void;
  onAdd: () => void;
}) {
  const [dragged, setDragged] = useState<string | null>(null);
  const ordered = !!tool.multiple && files.length > 1;
  const rotatable = ['merge-pdf', 'jpg-to-pdf', 'scan-to-pdf', 'rotate-pdf'].includes(tool.id);

  const move = (from: number, to: number) =>
    setFiles((list) => {
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });

  return (
    <div>
      {ordered && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-xs text-muted">Drag cards to change the order.</p>
          <button
            className="btn-ghost px-2.5 py-1.5 text-xs"
            onClick={() => setFiles((l) => [...l].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))}
          >
            <ArrowDownAZ size={15} /> Sort by name
          </button>
        </div>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {files.map((f, i) => (
          <li
            key={f.id}
            draggable={ordered}
            onDragStart={(e) => {
              setDragged(f.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', f.id);
            }}
            onDragOver={(e) => {
              if (!dragged || dragged === f.id) return;
              e.preventDefault();
              move(files.findIndex((x) => x.id === dragged), i);
            }}
            onDragEnd={() => setDragged(null)}
            className={`card relative flex flex-col p-2.5 ${ordered ? 'cursor-grab' : ''} ${dragged === f.id ? 'opacity-40' : ''}`}
          >
            <div className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-surface-2">
              {f.thumbnail ? (
                <img
                  src={f.thumbnail}
                  alt=""
                  draggable={false}
                  className="max-h-full max-w-full object-contain transition-transform"
                  style={{ transform: `rotate(${f.rotation}deg) scale(${f.rotation % 180 ? 0.75 : 1})` }}
                />
              ) : (
                <div className="text-center text-faint">
                  {f.encrypted ? <Lock size={34} className="mx-auto" /> : <FileText size={34} className="mx-auto" />}
                  <span className="mt-2 block text-xs font-bold">{f.encrypted ? 'Locked' : extension(f.name).toUpperCase()}</span>
                </div>
              )}
            </div>
            <p className="mt-2 truncate text-[13px] font-semibold" title={f.name}>
              {f.name}
            </p>
            <p className="text-xs text-faint">
              {formatBytes(f.size)}
              {f.pageCount ? `, ${f.pageCount} ${f.pageCount === 1 ? 'page' : 'pages'}` : ''}
            </p>
            {ordered && (
              <div className="mt-1 flex items-center justify-between">
                <button className="icon-btn h-7 w-7" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${f.name} earlier`}>
                  <ArrowLeft size={14} />
                </button>
                <span className="text-xs font-bold text-muted">{i + 1}</span>
                <button className="icon-btn h-7 w-7" disabled={i === files.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${f.name} later`}>
                  <ArrowRight size={14} />
                </button>
              </div>
            )}
            <div className="absolute right-4 top-4 flex gap-1">
              {rotatable && (
                <button
                  className="icon-btn h-8 w-8 border border-line bg-surface shadow-sm"
                  onClick={() => setFiles((l) => l.map((x) => (x.id === f.id ? { ...x, rotation: (x.rotation + 90) % 360 } : x)))}
                  aria-label={`Rotate ${f.name}`}
                >
                  <RotateCw size={14} />
                </button>
              )}
              <button
                className="icon-btn h-8 w-8 border border-line bg-surface shadow-sm hover:text-danger"
                onClick={() => setFiles((l) => l.filter((x) => x.id !== f.id))}
                aria-label={`Remove ${f.name}`}
              >
                <X size={14} />
              </button>
            </div>
          </li>
        ))}
        {(tool.multiple || tool.batch) && (
          <li>
            <button
              onClick={onAdd}
              className="flex h-full min-h-[180px] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-muted hover:border-brand/60 hover:text-brand-text"
            >
              <Plus size={26} />
              <span className="text-sm font-semibold">Add files</span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
