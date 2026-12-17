/** Compare viewer, form filler and metadata editor. */
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import type { InputFile } from '../../lib/types';
import { openPdf, PdfDoc } from '../../lib/pdfjs';
import { comparePage, diffWords } from '../../lib/compare';
import { loadPdf } from '../../lib/pdf';
import { Segmented } from '../ui';

export function CompareView({ files }: { files: InputFile[] }) {
  const [docs, setDocs] = useState<PdfDoc[]>([]);
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<'side' | 'changes' | 'text'>('side');
  const [result, setResult] = useState<{ a?: string; b?: string; overlay: string; percent: number; added: string[]; removed: string[] }>();
  const [error, setError] = useState('');
  const [a, b] = files;

  useEffect(() => {
    if (!a || !b) return;
    let alive = true;
    const closers: (() => Promise<void>)[] = [];
    setDocs([]);
    setPage(1);
    Promise.all([a, b].map((f) => openPdf(f.file))).then(
      (opened) => {
        closers.push(...opened.map((o) => o.close));
        if (alive) setDocs(opened.map((o) => o.doc));
        else closers.forEach((c) => void c());
      },
      (e) => alive && setError(e.message)
    );
    return () => {
      alive = false;
      closers.forEach((c) => void c());
    };
  }, [a?.id, b?.id]);

  useEffect(() => {
    if (docs.length < 2) return;
    let alive = true;
    setResult(undefined);
    comparePage(docs[0], docs[1], page, 800)
      .then((r) => {
        if (!alive) return;
        const url = (c: HTMLCanvasElement | null) => c?.toDataURL('image/jpeg', 0.85);
        setResult({ a: url(r.original), b: url(r.revised), overlay: url(r.overlay)!, percent: r.percent, ...diffWords(r.textA, r.textB) });
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [docs, page]);

  if (files.length < 2) return <p className="card p-8 text-center text-sm text-muted">Add a second PDF to compare.</p>;
  if (error) return <p className="card p-6 text-sm text-danger">{error}</p>;
  const total = Math.max(1, ...docs.map((d) => d.numPages));
  const figure = (src: string | undefined, label: string) => (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 truncate text-xs font-bold text-muted">{label}</figcaption>
      {src ? <img src={src} alt={label} className="w-full rounded-lg border border-line bg-white" /> : <p className="rounded-lg border border-dashed border-line p-10 text-center text-sm text-faint">No such page</p>}
    </figure>
  );

  return (
    <div className="card p-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-72 max-w-full">
          <Segmented value={mode} onChange={setMode} choices={[{ value: 'side', label: 'Side by side' }, { value: 'changes', label: 'Highlights' }, { value: 'text', label: 'Text' }]} />
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button className="icon-btn" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button>
          <span className="text-sm font-semibold text-muted">Page {page} of {total}</span>
          <button className="icon-btn" disabled={page >= total} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button>
        </div>
      </div>
      {!result ? (
        <p className="flex items-center justify-center gap-2 py-16 text-sm text-muted"><Loader2 size={16} className="animate-spin" /> Comparing…</p>
      ) : (
        <>
          <p className="mb-3 text-sm font-semibold" data-testid="compare-summary">
            {result.percent === 0 && !result.added.length && !result.removed.length
              ? 'This page is identical.'
              : `${result.percent.toFixed(2)}% of the page differs. ${result.added.length} words added, ${result.removed.length} removed`}
          </p>
          {mode === 'side' && <div className="grid gap-4 sm:grid-cols-2">{figure(result.a, `Original: ${a.name}`)}{figure(result.b, `Revised: ${b.name}`)}</div>}
          {mode === 'changes' && <div className="mx-auto max-w-2xl">{figure(result.overlay, 'Changed areas in red')}</div>}
          {mode === 'text' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div><h3 className="mb-1.5 text-xs font-bold text-danger">Removed</h3><p className="rounded-xl bg-surface-2 p-3 text-sm">{result.removed.join(' ') || 'Nothing'}</p></div>
              <div><h3 className="mb-1.5 text-xs font-bold text-success">Added</h3><p className="rounded-xl bg-surface-2 p-3 text-sm">{result.added.join(' ') || 'Nothing'}</p></div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface FormEntry {
  name: string;
  kind: 'text' | 'multiline' | 'check' | 'choice';
  choices?: string[];
  readOnly: boolean;
}

export function FormsPanel({ file, data, setData }: { file: Blob; data: any; setData: (d: any) => void }) {
  const [fields, setFields] = useState<FormEntry[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const lib = await import('pdf-lib');
      const form = (await loadPdf(file)).getForm();
      const values: Record<string, string | boolean> = {};
      const list: FormEntry[] = [];
      for (const f of form.getFields()) {
        const entry = { name: f.getName(), readOnly: f.isReadOnly() };
        if (f instanceof lib.PDFTextField) {
          values[entry.name] = f.getText() ?? '';
          list.push({ ...entry, kind: f.isMultiline() ? 'multiline' : 'text' });
        } else if (f instanceof lib.PDFCheckBox) {
          values[entry.name] = f.isChecked();
          list.push({ ...entry, kind: 'check' });
        } else if (f instanceof lib.PDFRadioGroup) {
          values[entry.name] = f.getSelected() ?? '';
          list.push({ ...entry, kind: 'choice', choices: f.getOptions() });
        } else if (f instanceof lib.PDFDropdown || f instanceof lib.PDFOptionList) {
          values[entry.name] = f.getSelected()[0] ?? '';
          list.push({ ...entry, kind: 'choice', choices: f.getOptions() });
        }
      }
      if (!alive) return;
      setFields(list);
      setData({ values, count: list.length });
    })().catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [file]);

  if (error) return <p className="card p-6 text-sm text-danger">{error}</p>;
  if (!fields || !data?.values) return <p className="card p-10 text-center text-sm text-muted">Reading form fields…</p>;
  if (!fields.length) {
    return (
      <div className="card p-8 text-center">
        <p className="font-bold">This PDF has no fillable fields.</p>
        <p className="mt-1 text-sm text-muted">Add fields to it so it can be filled in, or type straight onto the page.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <a href="/create-form" className="btn-secondary">Open Create PDF Form</a>
          <a href="/edit-pdf" className="btn-secondary">Open Edit PDF</a>
        </div>
      </div>
    );
  }
  const set = (name: string, v: string | boolean) => setData({ ...data, values: { ...data.values, [name]: v } });
  return (
    <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
      {fields.map((f, i) => (
        <div key={f.name} className={f.kind === 'multiline' ? 'sm:col-span-2' : ''}>
          {f.kind === 'check' ? (
            <label className="flex items-center gap-2 py-2 text-sm font-medium">
              <input type="checkbox" disabled={f.readOnly} checked={!!data.values[f.name]} onChange={(e) => set(f.name, e.target.checked)} /> {f.name}
            </label>
          ) : (
            <>
              <label className="label break-all" htmlFor={`field-${i}`}>{f.name}</label>
              {f.kind === 'choice' ? (
                <select id={`field-${i}`} className="input" disabled={f.readOnly} value={data.values[f.name]} onChange={(e) => set(f.name, e.target.value)}>
                  <option value="">Not selected</option>
                  {f.choices!.map((c) => <option key={c}>{c}</option>)}
                </select>
              ) : f.kind === 'multiline' ? (
                <textarea id={`field-${i}`} rows={3} className="input" disabled={f.readOnly} value={data.values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
              ) : (
                <input id={`field-${i}`} className="input" disabled={f.readOnly} value={data.values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
              )}
            </>
          )}
        </div>
      ))}
    </form>
  );
}

const META = ['title', 'author', 'subject', 'keywords', 'creator', 'producer'] as const;

export function MetadataPanel({ file, data, setData }: { file: Blob; data: any; setData: (d: any) => void }) {
  const [dates, setDates] = useState<[string, string][]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    loadPdf(file).then(
      (doc) => {
        if (!alive) return;
        const show = (d: Date | undefined) => d?.toLocaleString() ?? 'Not set';
        setDates([['Created', show(doc.getCreationDate())], ['Modified', show(doc.getModificationDate())], ['Pages', String(doc.getPageCount())]]);
        setData({
          metadata: {
            title: doc.getTitle() ?? '',
            author: doc.getAuthor() ?? '',
            subject: doc.getSubject() ?? '',
            keywords: doc.getKeywords() ?? '',
            creator: doc.getCreator() ?? '',
            producer: doc.getProducer() ?? '',
          },
        });
      },
      (e) => alive && setError(e.message)
    );
    return () => {
      alive = false;
    };
  }, [file]);

  if (error) return <p className="card p-6 text-sm text-danger">{error}</p>;
  if (!data?.metadata) return <p className="card p-10 text-center text-sm text-muted">Reading properties…</p>;
  return (
    <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
      {META.map((k) => (
        <div key={k}>
          <label className="label capitalize" htmlFor={`meta-${k}`}>{k}</label>
          <input id={`meta-${k}`} className="input" value={data.metadata[k]} onChange={(e) => setData({ metadata: { ...data.metadata, [k]: e.target.value } })} />
        </div>
      ))}
      <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t border-line pt-4 text-sm sm:col-span-2">
        {dates.map(([k, v]) => (
          <div key={k}><dt className="text-xs text-faint">{k}</dt><dd className="font-semibold">{v}</dd></div>
        ))}
      </dl>
    </form>
  );
}
