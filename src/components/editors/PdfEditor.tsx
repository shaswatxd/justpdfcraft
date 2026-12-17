/** Visual page editor shared by Edit, Sign, Redact and Create Form. */
import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Eraser, Highlighter, ImagePlus, MousePointer2, Pen, Redo2, Search, Signature, Square,
  Trash2, Type, Undo2, ZoomIn, ZoomOut, EyeOff, TextCursorInput, SquareCheck, SquareChevronDown,
} from 'lucide-react';
import type { Annotation, FieldKind } from '../../lib/annotations';
import type { PdfDoc } from '../../lib/pdfjs';
import { renderPage } from '../../lib/pdfjs';
import { canvasToBlob, imageToCanvas } from '../../lib/canvas';
import { usePdfDoc } from '../workspace/pdfView';
import { matchRanges, PATTERNS } from '../../lib/textSearch';
import { SignaturePad } from './SignaturePad';

type Mode = 'select' | 'text' | 'draw' | 'highlight' | 'rect' | 'whiteout' | 'redact' | 'textField' | 'checkField' | 'dropField';
type Box = { x: number; y: number; w: number; h: number };

const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

const MODES: Record<Mode, { icon: typeof Type; label: string }> = {
  select: { icon: MousePointer2, label: 'Select' },
  text: { icon: Type, label: 'Text' },
  draw: { icon: Pen, label: 'Draw' },
  highlight: { icon: Highlighter, label: 'Highlight' },
  rect: { icon: Square, label: 'Box' },
  whiteout: { icon: Eraser, label: 'Whiteout' },
  redact: { icon: EyeOff, label: 'Mark area' },
  textField: { icon: TextCursorInput, label: 'Text box' },
  checkField: { icon: SquareCheck, label: 'Checkbox' },
  dropField: { icon: SquareChevronDown, label: 'Dropdown' },
};

/** Form field each drawing mode creates, its default name and its size in points when just clicked. */
const FIELD_MODES: Partial<Record<Mode, { field: FieldKind; name: string; size: [number, number] }>> = {
  textField: { field: 'text', name: 'Text', size: [180, 22] },
  checkField: { field: 'checkbox', name: 'Checkbox', size: [14, 14] },
  dropField: { field: 'dropdown', name: 'Choice', size: [140, 22] },
};

/** Boxes around every occurrence of a phrase or pattern, estimated from the text layout. */
async function findText(doc: PdfDoc, query: string | RegExp): Promise<Annotation[]> {
  const found: Annotation[] = [];
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = '100px Helvetica, Arial, sans-serif';
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const items = ((await page.getTextContent()).items as any[]).filter((i) => i.str);
    // Search across neighbouring items so that phrases split into pieces are still found.
    let text = '';
    const spans = items.map((item) => {
      const start = text.length;
      text += item.str + (item.hasEOL ? ' ' : '');
      return { item, start, end: start + item.str.length };
    });
    for (const [at, stop] of matchRanges(text, query)) {
      for (const { item, start, end } of spans) {
        const from = Math.max(at, start);
        const to = Math.min(stop, end);
        if (from >= to) continue;
        const full = ctx.measureText(item.str).width || 1;
        const a = (ctx.measureText(item.str.slice(0, from - start)).width / full) * item.width;
        const b = (ctx.measureText(item.str.slice(0, to - start)).width / full) * item.width;
        const [, , c, d, e, f] = item.transform;
        const size = Math.hypot(c, d) || item.height || 10;
        const length = Math.hypot(item.transform[0], item.transform[1]) || 1;
        const ux = item.transform[0] / length;
        const uy = item.transform[1] / length;
        const pad = size * 0.12;
        const corners = [
          [a - pad, -size * 0.28],
          [b + pad, size * 1.05],
        ].map(([along, up]) => view.convertToViewportPoint(e + ux * along - uy * up, f + uy * along + ux * up));
        const x = Math.min(corners[0][0], corners[1][0]) / view.width;
        const y = Math.min(corners[0][1], corners[1][1]) / view.height;
        found.push({
          id: uid(),
          page: n - 1,
          type: 'redact',
          color: '#000000',
          x: clamp(x),
          y: clamp(y),
          w: Math.abs(corners[1][0] - corners[0][0]) / view.width,
          h: Math.abs(corners[1][1] - corners[0][1]) / view.height,
        });
      }
    }
  }
  return found;
}

export default function PdfEditor({
  file,
  toolId,
  data,
  setData,
}: {
  file: Blob;
  toolId: string;
  data: { annotations?: Annotation[] } | undefined;
  setData: (d: any) => void;
}) {
  const kind = toolId === 'redact-pdf' ? 'redact' : toolId === 'sign-pdf' ? 'sign' : toolId === 'create-form' ? 'form' : 'edit';
  const modes: Mode[] =
    kind === 'redact' ? ['select', 'redact']
    : kind === 'sign' ? ['select', 'text']
    : kind === 'form' ? ['select', 'textField', 'checkField', 'dropField']
    : ['select', 'text', 'draw', 'highlight', 'rect', 'whiteout'];

  const annotations = data?.annotations ?? [];
  const { doc, error } = usePdfDoc(file);
  const [pageIndex, setPageIndex] = useState(0);
  const [view, setView] = useState<{ src: string; width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fitWidth, setFitWidth] = useState(600);
  const [mode, setMode] = useState<Mode>(kind === 'redact' ? 'redact' : kind === 'form' ? 'textField' : 'select');
  const [selected, setSelected] = useState<string | null>(null);
  const [colorValue, setColor] = useState(kind === 'edit' ? '#d92d20' : '#111111');
  const [textSize, setTextSize] = useState(14);
  const [stroke, setStroke] = useState(2);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [past, setPast] = useState<Annotation[][]>([]);
  const [future, setFuture] = useState<Annotation[][]>([]);
  const [signing, setSigning] = useState(false);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ kind: 'create' | 'move' | 'resize'; start: [number, number]; original?: Annotation; before: Annotation[] } | null>(null);

  const commit = (next: Annotation[], before = annotations) => {
    setPast((p) => [...p.slice(-50), before]);
    setFuture([]);
    setData({ annotations: next });
  };
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [annotations, ...f]);
    setData({ annotations: past[past.length - 1] });
    setPast((p) => p.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, annotations]);
    setData({ annotations: future[0] });
    setFuture((f) => f.slice(1));
  };
  const current = annotations.find((a) => a.id === selected);
  const patch = (changes: Partial<Annotation>) => commit(annotations.map((a) => (a.id === selected ? ({ ...a, ...changes } as Annotation) : a)));
  const removeSelected = () => {
    commit(annotations.filter((a) => a.id !== selected));
    setSelected(null);
  };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFitWidth(Math.min(850, el.clientWidth - 32)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [doc]);

  useEffect(() => {
    if (!doc) return;
    let alive = true;
    (async () => {
      const unit = (await doc.getPage(pageIndex + 1)).getViewport({ scale: 1 });
      const canvas = await renderPage(doc, pageIndex + 1, { width: Math.min(2200, unit.width * 2.4) });
      if (alive) setView({ src: canvas.toDataURL('image/jpeg', 0.9), width: unit.width, height: unit.height });
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [doc, pageIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, dialog')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (selected && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        removeSelected();
      } else if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error) return <p className="card p-6 text-sm text-danger">{error}</p>;
  if (!doc || !view) return <p className="card p-10 text-center text-sm text-muted">Opening document…</p>;

  const width = fitWidth * zoom;
  const scale = width / view.width; // CSS pixels per PDF point
  const height = view.height * scale;

  const point = (e: React.PointerEvent): [number, number] => {
    const r = stage.current!.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };

  const addImage = (src: string, ratio: number, widthFraction: number) => {
    const w = widthFraction;
    const h = (w * view.width * ratio) / view.height;
    const item: Annotation = { id: uid(), page: pageIndex, type: 'image', src, w, h, x: kind === 'sign' ? 0.6 : 0.35, y: kind === 'sign' ? clamp(0.82 - h) : 0.35 };
    commit([...annotations, item]);
    setSelected(item.id);
    setMode('select');
  };

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-id]');
    const resizing = (e.target as HTMLElement).dataset.resize !== undefined;
    const at = point(e);
    if (mode === 'select' || (target && mode !== 'draw')) {
      const item = annotations.find((a) => a.id === target?.dataset.id);
      setSelected(item?.id ?? null);
      if (item && item.type !== 'draw') {
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = { kind: resizing ? 'resize' : 'move', start: at, original: item, before: annotations };
      }
      return;
    }
    e.preventDefault();
    if (mode === 'text') {
      const item: Annotation = { id: uid(), page: pageIndex, type: 'text', x: at[0], y: at[1], text: 'Text', size: textSize, color: colorValue };
      commit([...annotations, item]);
      setSelected(item.id);
      setMode('select');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelected(null);
    gesture.current = { kind: 'create', start: at, before: annotations };
    const fieldMode = FIELD_MODES[mode];
    if (mode === 'draw') setDraft({ id: uid(), page: pageIndex, type: 'draw', points: [at], color: colorValue, size: stroke });
    else if (fieldMode) {
      const count = annotations.filter((a) => a.type === 'field' && a.field === fieldMode.field).length;
      setDraft({
        id: uid(), page: pageIndex, type: 'field', field: fieldMode.field, name: `${fieldMode.name} ${count + 1}`,
        x: at[0], y: at[1], w: 0, h: 0, ...(fieldMode.field === 'dropdown' ? { choices: 'Option 1\nOption 2' } : {}),
      });
    } else {
      const base = { id: uid(), page: pageIndex, x: at[0], y: at[1], w: 0, h: 0 };
      if (mode === 'rect') setDraft({ ...base, type: 'rect', color: colorValue, size: stroke });
      else setDraft({ ...base, type: mode as 'highlight', color: mode === 'highlight' ? '#fde047' : mode === 'whiteout' ? '#ffffff' : '#000000' });
    }
  };

  const move = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const at = point(e);
    if (g.kind === 'create') {
      setDraft((d) => {
        if (!d) return d;
        if (d.type === 'draw') return { ...d, points: [...d.points, at] };
        return { ...(d as any), x: Math.min(g.start[0], at[0]), y: Math.min(g.start[1], at[1]), w: Math.abs(at[0] - g.start[0]), h: Math.abs(at[1] - g.start[1]) };
      });
      return;
    }
    const o = g.original as any;
    const dx = at[0] - g.start[0];
    const dy = at[1] - g.start[1];
    let changes: any;
    if (g.kind === 'move') {
      changes = { x: clamp(o.x + dx, -(o.w ?? 0.05) / 2, 0.98), y: clamp(o.y + dy, -(o.h ?? 0.02) / 2, 0.98) };
    } else if (o.type === 'image') {
      const w = clamp(o.w + dx, 0.03, 1.2);
      changes = { w, h: (w / o.w) * o.h };
    } else if (o.type === 'text') {
      changes = { size: Math.round(clamp(o.size + (dy * view.height) / o.text.split('\n').length, 6, 120)) };
    } else {
      changes = { w: clamp(o.w + dx, 0.005, 1), h: clamp(o.h + dy, 0.005, 1) };
    }
    setData({ annotations: annotations.map((a) => (a.id === o.id ? { ...a, ...changes } : a)) });
  };

  const up = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === 'create') {
      let d = draft as any;
      setDraft(null);
      if (!d) return;
      if (d.type === 'field' && (d.w <= 0.004 || d.h <= 0.004)) {
        // A click places a field of the usual size for its kind.
        const [w, h] = Object.values(FIELD_MODES).find((m) => m!.field === d.field)!.size;
        d = { ...d, w: Math.min(w / view.width, 1 - d.x), h: Math.min(h / view.height, 1 - d.y) };
      }
      if (d.type === 'draw' ? d.points.length > 1 : d.w > 0.004 && d.h > 0.004) {
        commit([...annotations, d]);
        if (d.type !== 'draw') setSelected(d.id);
      }
    } else if (JSON.stringify(g.before) !== JSON.stringify(annotations)) {
      setPast((p) => [...p.slice(-50), g.before]);
      setFuture([]);
    }
  };

  const visible = [...annotations.filter((a) => a.allPages || a.page === pageIndex), ...(draft ? [draft] : [])];
  const redactCount = annotations.filter((a) => a.type === 'redact').length;

  const renderItem = (a: Annotation) => {
    const on = a.id === selected;
    if (a.type === 'draw') {
      return (
        <svg key={a.id} data-id={a.id} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${width} ${height}`}>
          <polyline
            points={a.points.map(([x, y]) => `${x * width},${y * height}`).join(' ')}
            fill="none"
            stroke={a.color}
            strokeWidth={a.size * scale}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={mode === 'select' ? 'pointer-events-auto cursor-pointer' : ''}
            style={on ? { filter: 'drop-shadow(0 0 3px #6366f1)' } : undefined}
          />
        </svg>
      );
    }
    const base: React.CSSProperties = { left: `${a.x * 100}%`, top: `${a.y * 100}%` };
    const sized: React.CSSProperties = a.type === 'text' ? base : { ...base, width: `${a.w * 100}%`, height: `${a.h * 100}%` };
    let body: React.ReactNode = null;
    const look: React.CSSProperties = {};
    if (a.type === 'text') {
      body = (
        <span className="block whitespace-pre" style={{ font: `${a.bold ? 700 : 400} ${a.size * scale}px/1.25 Helvetica, Arial, sans-serif`, color: a.color }}>
          {a.text || ' '}
        </span>
      );
    } else if (a.type === 'image') body = <img src={a.src} alt="" draggable={false} className="h-full w-full" />;
    else if (a.type === 'highlight') Object.assign(look, { background: a.color, mixBlendMode: 'multiply' });
    else if (a.type === 'whiteout') Object.assign(look, { background: '#fff', outline: '1px dashed #9ca3af' });
    else if (a.type === 'rect') Object.assign(look, { border: `${a.size * scale}px solid ${a.color}` });
    else if (a.type === 'redact') Object.assign(look, { background: 'rgb(0 0 0 / 0.78)', outline: '2px solid #f43f5e' });
    else if (a.type === 'field') {
      Object.assign(look, { background: 'rgb(219 228 255 / 0.75)', outline: '1px solid #6377c9' });
      const Icon = a.field === 'checkbox' ? SquareCheck : a.field === 'dropdown' ? SquareChevronDown : TextCursorInput;
      body = (
        <span className="flex h-full items-center gap-1 overflow-hidden px-1 text-[10px] font-semibold leading-none text-[#2b3a80]">
          <Icon size={11} className="shrink-0" />
          {a.field !== 'checkbox' && <span className="truncate">{a.name}</span>}
        </span>
      );
    }
    return (
      <div key={a.id} data-id={a.id} data-type={a.type} className={`absolute touch-none ${mode === 'draw' ? '' : 'cursor-move'}`} style={{ ...sized, ...look }}>
        {body}
        {on && (
          <>
            <span className="pointer-events-none absolute -inset-1 rounded border-2 border-brand" />
            <span data-resize className="absolute -bottom-2.5 -right-2.5 h-5 w-5 cursor-nwse-resize rounded-full border-2 border-white bg-brand" />
          </>
        )}
      </div>
    );
  };

  const toolButton = (active: boolean) =>
    `flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold ${active ? 'bg-brand text-white' : 'text-muted hover:bg-surface-2 hover:text-fg'}`;
  const showColor = kind !== 'redact' && kind !== 'form' && (current ? 'color' in current && current.type !== 'whiteout' : ['text', 'draw', 'rect'].includes(mode));
  const showText = current?.type === 'text' || (!current && mode === 'text');
  const showStroke = !current && (mode === 'draw' || mode === 'rect');

  return (
    <div className="card overflow-hidden">
      <div className="space-y-2 border-b border-line p-2">
        <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Editing tools">
          {modes.map((m) => {
            const Icon = MODES[m].icon;
            return (
              <button key={m} className={toolButton(mode === m)} aria-pressed={mode === m} onClick={() => { setMode(m); setSelected(null); }}>
                <Icon size={15} /> {MODES[m].label}
              </button>
            );
          })}
          {kind !== 'redact' && kind !== 'form' && (
            <>
              <button className={toolButton(false)} onClick={() => setSigning(true)}>
                <Signature size={15} /> Signature
              </button>
              <label className={`${toolButton(false)} cursor-pointer`}>
                <ImagePlus size={15} /> Image
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    try {
                      const canvas = await imageToCanvas(f);
                      const blob = await canvasToBlob(canvas, 'image/png');
                      const reader = new FileReader();
                      reader.onload = () => addImage(reader.result as string, canvas.height / canvas.width, 0.3);
                      reader.readAsDataURL(blob);
                    } catch (err: any) {
                      setMessage(err.message);
                    }
                  }}
                />
              </label>
            </>
          )}
          <span className="mx-1 h-5 w-px bg-line" />
          <button className="icon-btn" onClick={undo} disabled={!past.length} aria-label="Undo"><Undo2 size={16} /></button>
          <button className="icon-btn" onClick={redo} disabled={!future.length} aria-label="Redo"><Redo2 size={16} /></button>
          <span className="ml-auto flex items-center">
            <button className="icon-btn" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><ZoomOut size={16} /></button>
            <span className="w-11 text-center text-xs font-semibold text-muted">{Math.round(zoom * 100)}%</span>
            <button className="icon-btn" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} aria-label="Zoom in"><ZoomIn size={16} /></button>
          </span>
        </div>

        {(mode === 'whiteout' || current?.type === 'whiteout') && (
          <p role="note" className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
            Whiteout only covers what is underneath. The text stays in the file and can still be copied or searched. To delete
            it for good, use{' '}
            <a href="/redact-pdf" target="_blank" rel="noopener" className="font-semibold text-brand-text underline">
              Redact PDF
            </a>
            .
          </p>
        )}

        {kind === 'form' && !current && (
          <p role="note" className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
            Click on the page to place a field, or drag to draw its size. Select a field to name it.
          </p>
        )}

        {kind === 'redact' && (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (query.trim().length < 2) return setMessage('Type at least two characters.');
              setMessage('Searching…');
              const found = await findText(doc, query.trim());
              if (found.length) commit([...annotations, ...found]);
              setMessage(found.length ? `Marked ${found.length} match area(s). Review every page before redacting.` : 'No matches. Scanned pages have no searchable text: draw boxes instead.');
            }}
          >
            <input className="input max-w-xs py-1.5" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find text to redact (name, number…)" aria-label="Find text to redact" />
            <button className="btn-secondary px-3 py-1.5 text-xs"><Search size={14} /> Mark all matches</button>
            {redactCount > 0 && <span className="text-xs font-semibold text-muted">{redactCount} marked</span>}
            <span className="flex w-full flex-wrap items-center gap-1.5 text-xs font-semibold text-muted">
              Find all:
              {PATTERNS.map(({ label, regex }) => (
                <button
                  key={label}
                  type="button"
                  className="btn-secondary px-2.5 py-1 text-xs"
                  onClick={async () => {
                    setMessage(`Searching for ${label.toLowerCase()}…`);
                    const found = await findText(doc, regex);
                    if (found.length) commit([...annotations, ...found]);
                    setMessage(
                      found.length
                        ? `Marked ${found.length} area(s) for ${label.toLowerCase()}. Check every page, as unusual formats can be missed.`
                        : `No ${label.toLowerCase()} found in the text. Scanned pages have no searchable text: draw boxes instead.`
                    );
                  }}
                >
                  {label}
                </button>
              ))}
            </span>
          </form>
        )}

        {(showColor || showText || showStroke || current) && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-2 text-xs">
            {current?.type === 'text' && (
              <textarea className="input w-56 py-1.5" rows={1} value={current.text} aria-label="Text content" autoFocus onFocus={(e) => e.target.select()} onChange={(e) => patch({ text: e.target.value } as any)} />
            )}
            {current?.type === 'field' && (
              <>
                <label className="flex items-center gap-1.5 font-semibold text-muted">
                  Name
                  <input className="input w-40 py-1" value={current.name} aria-label="Field name" onChange={(e) => patch({ name: e.target.value } as any)} />
                </label>
                {current.field === 'text' && (
                  <label className="flex items-center gap-1.5 font-semibold text-muted">
                    <input type="checkbox" checked={!!current.multiline} onChange={(e) => patch({ multiline: e.target.checked } as any)} /> Multiple lines
                  </label>
                )}
                {current.field === 'dropdown' && (
                  <label className="flex items-center gap-1.5 font-semibold text-muted">
                    Choices
                    <textarea className="input w-44 py-1" rows={2} value={current.choices ?? ''} aria-label="Dropdown choices, one per line" placeholder="One per line" onChange={(e) => patch({ choices: e.target.value } as any)} />
                  </label>
                )}
                <label className="flex items-center gap-1.5 font-semibold text-muted">
                  <input type="checkbox" checked={!!current.required} onChange={(e) => patch({ required: e.target.checked } as any)} /> Required
                </label>
              </>
            )}
            {showColor && (
              <label className="flex items-center gap-1.5 font-semibold text-muted">
                Colour
                <input type="color" className="h-7 w-9 rounded border border-line bg-transparent" value={current && 'color' in current ? current.color : colorValue} onChange={(e) => (current ? patch({ color: e.target.value } as any) : setColor(e.target.value))} />
              </label>
            )}
            {showText && (
              <>
                <label className="flex items-center gap-1.5 font-semibold text-muted">
                  Size
                  <input type="number" min={6} max={120} className="input w-20 py-1" value={current?.type === 'text' ? current.size : textSize} onChange={(e) => { const v = clamp(Number(e.target.value), 1, 120); if (current) patch({ size: v } as any); else setTextSize(v); }} />
                </label>
                {current?.type === 'text' && (
                  <button className={toolButton(!!current.bold)} aria-pressed={!!current.bold} onClick={() => patch({ bold: !current.bold } as any)}><b>B</b></button>
                )}
              </>
            )}
            {showStroke && (
              <label className="flex items-center gap-1.5 font-semibold text-muted">
                Thickness
                <input type="range" min={1} max={14} value={stroke} onChange={(e) => setStroke(Number(e.target.value))} />
              </label>
            )}
            {current && (
              <>
                {doc.numPages > 1 && current.type !== 'field' && (
                  <label className="flex items-center gap-1.5 font-semibold text-muted">
                    <input type="checkbox" checked={!!current.allPages} onChange={(e) => patch({ allPages: e.target.checked })} /> On every page
                  </label>
                )}
                <button className="btn-ghost ml-auto px-2.5 py-1.5 text-xs hover:text-danger" onClick={removeSelected}><Trash2 size={14} /> Delete</button>
              </>
            )}
          </div>
        )}
        {message && <p className="text-xs text-muted" aria-live="polite">{message}</p>}
      </div>

      <div ref={scroller} className="checker max-h-[72vh] overflow-auto bg-surface-2 p-4">
        <div
          ref={stage}
          data-testid="editor-page"
          className={`relative mx-auto select-none bg-white shadow-lift ${mode === 'select' ? '' : 'cursor-crosshair touch-none'}`}
          style={{ width, height }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <img src={view.src} alt={`Page ${pageIndex + 1}`} draggable={false} className="h-full w-full" />
          {visible.map(renderItem)}
        </div>
      </div>

      <div className="flex items-center justify-center gap-2 border-t border-line p-2">
        <button className="icon-btn" disabled={pageIndex === 0} onClick={() => { setPageIndex(pageIndex - 1); setSelected(null); }} aria-label="Previous page"><ChevronLeft size={18} /></button>
        <label className="text-sm font-semibold text-muted">
          Page{' '}
          <input
            type="number"
            min={1}
            max={doc.numPages}
            value={pageIndex + 1}
            onChange={(e) => { setPageIndex(clamp(Number(e.target.value) || 1, 1, doc.numPages) - 1); setSelected(null); }}
            className="input mx-1 inline-block w-16 py-1 text-center"
          />{' '}
          of {doc.numPages}
        </label>
        <button className="icon-btn" disabled={pageIndex >= doc.numPages - 1} onClick={() => { setPageIndex(pageIndex + 1); setSelected(null); }} aria-label="Next page"><ChevronRight size={18} /></button>
      </div>

      {signing && (
        <SignaturePad
          onClose={() => setSigning(false)}
          onDone={(s) => {
            setSigning(false);
            addImage(s.src, s.ratio, Math.min(0.28, 0.12 / Math.max(0.1, s.ratio)));
          }}
        />
      )}
    </div>
  );
}
