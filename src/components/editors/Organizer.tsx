import { useEffect, useState } from 'react';
import { ArrowDownUp, ArrowLeft, ArrowRight, CheckSquare, Copy, FilePlus, Plus, RotateCw, Square, Trash2, Undo2 } from 'lucide-react';
import type { InputFile } from '../../lib/types';
import { openPdf, PdfDoc } from '../../lib/pdfjs';
import { PageThumb } from '../workspace/pdfView';

interface Item {
  key: string;
  file: number;
  page: number;
  rotation: number;
  /** Identifies the source file even if the list changes. */
  source?: string;
}

const uid = () => Math.random().toString(36).slice(2, 10);

export default function Organizer({
  files,
  data,
  setData,
  onAdd,
}: {
  files: InputFile[];
  data: { pages?: Item[] } | undefined;
  setData: (d: any) => void;
  onAdd: () => void;
}) {
  const pages: Item[] = data?.pages ?? [];
  const [docs, setDocs] = useState<Map<string, PdfDoc>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<Item[][]>([]);
  const [dragged, setDragged] = useState<string | null>(null);
  const [error, setError] = useState('');
  const ids = files.map((f) => f.id).join();

  useEffect(() => {
    let alive = true;
    const closers: (() => Promise<void>)[] = [];
    (async () => {
      const opened = new Map<string, PdfDoc>();
      for (const f of files) {
        try {
          const { doc, close } = await openPdf(f.file);
          closers.push(close);
          opened.set(f.id, doc);
        } catch (e: any) {
          if (alive) setError(`${f.name}: ${e.message}`);
        }
      }
      if (!alive) return;
      setDocs(opened);
      // Keep the current arrangement and append pages of newly added files.
      const known = new Set(pages.map((p) => p.source).filter(Boolean));
      const kept = pages
        .filter((p) => p.file < 0 || opened.has(p.source!))
        .map((p) => (p.file < 0 ? p : { ...p, file: files.findIndex((f) => f.id === p.source) }));
      const added = files.flatMap((f, file) => {
        const doc = opened.get(f.id);
        if (!doc || known.has(f.id)) return [];
        return Array.from({ length: doc.numPages }, (_, page) => ({ key: uid(), file, page, rotation: 0, source: f.id }));
      });
      setData({ pages: [...kept, ...added] });
    })();
    return () => {
      alive = false;
      closers.forEach((c) => void c());
    };
  }, [ids]);

  const commit = (next: Item[]) => {
    setHistory((h) => [...h.slice(-30), pages]);
    setData({ pages: next });
  };
  const targets = (key?: string) => (key ? new Set([key]) : selected);
  const rotate = (key?: string) => {
    const t = targets(key);
    commit(pages.map((p) => (t.has(p.key) ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));
  };
  const remove = (key?: string) => {
    const t = targets(key);
    commit(pages.filter((p) => !t.has(p.key)));
    setSelected(new Set());
  };
  const duplicate = (key?: string) => {
    const t = targets(key);
    commit(pages.flatMap((p) => (t.has(p.key) ? [p, { ...p, key: uid() }] : [p])));
  };
  const insertBlank = () => {
    const last = pages.reduce((at, p, i) => (selected.has(p.key) ? i : at), pages.length - 1);
    const next = [...pages];
    next.splice(last + 1, 0, { key: uid(), file: -1, page: 0, rotation: 0 });
    commit(next);
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    next.splice(to, 0, ...next.splice(from, 1));
    setData({ pages: next });
  };

  const tool = 'btn-secondary px-3 py-1.5 text-xs';
  const none = selected.size === 0;

  return (
    <div>
      {error && <p className="mb-3 rounded-xl border border-danger/40 p-3 text-sm text-danger">{error}</p>}
      <div className="card sticky top-[4.5rem] z-10 mb-4 flex flex-wrap items-center gap-1.5 p-2">
        <button className={tool} onClick={() => setSelected(none ? new Set(pages.map((p) => p.key)) : new Set())}>
          {none ? <Square size={14} /> : <CheckSquare size={14} />}
          {none ? 'Select all' : `${selected.size} selected`}
        </button>
        <button className={tool} disabled={none} onClick={() => rotate()}><RotateCw size={14} /> Rotate</button>
        <button className={tool} disabled={none} onClick={() => duplicate()}><Copy size={14} /> Duplicate</button>
        <button className={tool} disabled={none} onClick={() => remove()}><Trash2 size={14} /> Delete</button>
        <button className={tool} onClick={insertBlank}><FilePlus size={14} /> Blank page</button>
        <button className={tool} onClick={() => commit([...pages].reverse())}><ArrowDownUp size={14} /> Reverse</button>
        <button
          className={tool}
          disabled={!history.length}
          onClick={() => {
            setData({ pages: history[history.length - 1] });
            setHistory((h) => h.slice(0, -1));
          }}
        >
          <Undo2 size={14} /> Undo
        </button>
        <span className="ml-auto px-2 text-xs font-semibold text-muted">{pages.length} pages</span>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {pages.map((p, i) => {
          const doc = p.source ? docs.get(p.source) : undefined;
          const on = selected.has(p.key);
          return (
            <li
              key={p.key}
              draggable
              onDragStart={(e) => {
                setHistory((h) => [...h.slice(-30), pages]);
                setDragged(p.key);
                e.dataTransfer.setData('text/plain', p.key);
              }}
              onDragOver={(e) => {
                if (!dragged) return;
                e.preventDefault();
                if (dragged !== p.key) move(pages.findIndex((x) => x.key === dragged), i);
              }}
              onDragEnd={() => setDragged(null)}
              className={`cursor-grab rounded-xl border-2 p-1.5 ${on ? 'border-brand bg-brand-soft' : 'border-line bg-surface'} ${dragged === p.key ? 'opacity-40' : ''}`}
            >
              <button
                className="block w-full"
                aria-pressed={on}
                aria-label={`Select page ${i + 1}`}
                onClick={() =>
                  setSelected((s) => {
                    const next = new Set(s);
                    if (!next.delete(p.key)) next.add(p.key);
                    return next;
                  })
                }
              >
                {doc ? (
                  <PageThumb doc={doc} page={p.page + 1} rotate={p.rotation} width={200} />
                ) : (
                  <span className="flex aspect-[3/4] items-center justify-center bg-surface-2 text-xs font-semibold text-faint">
                    {p.file < 0 ? 'Blank page' : '…'}
                  </span>
                )}
              </button>
              <div className="mt-1 flex items-center justify-between">
                <button className="icon-btn h-7 w-7" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move earlier"><ArrowLeft size={13} /></button>
                <span className="truncate text-xs font-bold text-muted" title={p.file >= 0 ? files[p.file]?.name : 'Blank'}>
                  {i + 1}
                  {files.length > 1 && p.file >= 0 ? ` (file ${p.file + 1})` : ''}
                </span>
                <button className="icon-btn h-7 w-7" disabled={i === pages.length - 1} onClick={() => move(i, i + 1)} aria-label="Move later"><ArrowRight size={13} /></button>
              </div>
              <div className="flex justify-center">
                <button className="icon-btn h-7 w-7" onClick={() => rotate(p.key)} aria-label={`Rotate page ${i + 1}`}><RotateCw size={13} /></button>
                <button className="icon-btn h-7 w-7" onClick={() => duplicate(p.key)} aria-label={`Duplicate page ${i + 1}`}><Copy size={13} /></button>
                <button className="icon-btn h-7 w-7 hover:text-danger" onClick={() => remove(p.key)} aria-label={`Delete page ${i + 1}`}><Trash2 size={13} /></button>
              </div>
            </li>
          );
        })}
        <li>
          <button onClick={onAdd} className="flex h-full min-h-[180px] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line text-muted hover:border-brand/60 hover:text-brand-text">
            <Plus size={24} />
            <span className="text-sm font-semibold">Add PDF</span>
          </button>
        </li>
      </ul>
    </div>
  );
}
