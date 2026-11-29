import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ClipboardType, Loader2, Plus, RotateCcw, Star } from 'lucide-react';
import type { InputFile, Options, RunResult, Tool } from '../lib/types';
import { extension, handoff, isImage, isPdf, matchesAccept, toInputFile } from '../lib/files';
import { openPdf, renderPage } from '../lib/pdfjs';
import { TOOLS, categoryOf, defaultOptions } from '../tools/registry';
import { actions, useStore } from '../lib/store';
import { Dropzone, useFileDrop } from '../components/workspace/Dropzone';
import { FileList } from '../components/workspace/FileList';
import { PagePicker } from '../components/workspace/PagePicker';
import { Preview } from '../components/workspace/Preview';
import { OptionsPanel } from '../components/workspace/OptionsPanel';
import { Result } from '../components/workspace/Result';
import { CompareView, FormsPanel, MetadataPanel } from '../components/editors/Panels';
import { CameraCapture } from '../components/editors/Camera';
import { ToolCard } from '../components/home/ToolCard';
import { ToolGuide } from '../components/workspace/ToolGuide';
import { Modal, ToolTile, useToast } from '../components/ui';

const Organizer = lazy(() => import('../components/editors/Organizer'));
const PdfEditor = lazy(() => import('../components/editors/PdfEditor'));
const HandwritingStudio = lazy(() => import('../components/workspace/HandwritingStudio'));

class Cancelled extends Error {}

const PASTE: Record<string, [string, string]> = {
  'html-to-pdf': ['html', '<h1>Title</h1>\n<p>Paste your HTML here.</p>'],
  'markdown-to-pdf': ['md', '# Title\n\nWrite **Markdown** here.'],
  'text-to-pdf': ['txt', 'Type or paste your text here.'],
};

async function describe(item: InputFile): Promise<InputFile> {
  if (isPdf(item.file)) {
    try {
      const { doc, close } = await openPdf(item.file);
      const canvas = await renderPage(doc, 1, { width: 260 });
      const result = { ...item, pageCount: doc.numPages, thumbnail: canvas.toDataURL('image/jpeg', 0.8) };
      await close();
      return result;
    } catch (e: any) {
      return { ...item, encrypted: /password/i.test(e.message) };
    }
  }
  if (isImage(item.file)) return { ...item, thumbnail: URL.createObjectURL(item.file) };
  return item;
}

function PasteBox({ tool, onFile }: { tool: Tool; onFile: (f: File) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [ext, sample] = PASTE[tool.id];
  return (
    <div className="mt-4 text-center">
      <button className="btn-ghost" onClick={() => setOpen(true)}>
        <ClipboardType size={16} /> Write or paste content instead
      </button>
      {open && (
        <Modal title="Paste content" onClose={() => setOpen(false)} wide>
          <textarea className="input h-72 font-mono text-xs" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={sample} aria-label="Content" />
          <button className="btn-primary mt-3 w-full" disabled={!text.trim()} onClick={() => onFile(new File([text], `document.${ext}`))}>
            Use this content
          </button>
        </Modal>
      )}
    </div>
  );
}

export default function ToolPage({ tool }: { tool: Tool }) {
  const toast = useToast();
  const { favorites } = useStore();
  const [files, setFiles] = useState<InputFile[]>([]);
  const [options, setOptions] = useState<Options>(() => defaultOptions(tool));
  const [data, setData] = useState<any>(undefined);
  const [progress, setProgress] = useState<{ percent: number; message: string } | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState('');
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const job = useRef(0);
  const many = !!(tool.multiple || tool.batch);
  const workspace = tool.workspace ?? 'files';

  const addFiles = (incoming: File[]) => {
    const good = incoming.filter((f) => matchesAccept(f, tool.accept));
    const bad = incoming.length - good.length;
    if (bad) {
      const legacy = incoming.find((f) => ['doc', 'ppt'].includes(extension(f.name)));
      toast(
        legacy
          ? `Old .${extension(legacy.name)} files are not supported. Save as .${extension(legacy.name)}x first.`
          : `${bad === 1 ? 'That file type is' : `${bad} files are`} not supported by this tool.`,
        'error'
      );
    }
    if (!good.length) return;
    const items = (many ? good : good.slice(0, 1)).map(toInputFile);
    setError('');
    setResult(null);
    if (!many) setData(undefined);
    setFiles((current) => (many ? [...current, ...items] : items));
    items.forEach(async (item) => {
      const detail = await describe(item);
      setFiles((current) => current.map((f) => (f.id === item.id ? { ...f, ...detail, rotation: f.rotation } : f)));
    });
  };

  const dragging = useFileDrop(addFiles, !progress && !camera && workspace !== 'studio');

  useEffect(() => {
    const incoming = handoff.take();
    if (incoming.length) addFiles(incoming);
    return () => {
      job.current++; // abandon a running job when leaving the page
    };
  }, []);

  const reset = () => {
    setFiles([]);
    setData(undefined);
    setResult(null);
    setError('');
    setOptions(defaultOptions(tool));
  };

  const invalid = !files.length
    ? 'Add a file first.'
    : files.length < (tool.minFiles ?? 1)
      ? `Add at least ${tool.minFiles} files.`
      : tool.id !== 'unlock-pdf' && files.some((f) => f.encrypted)
        ? 'A file is password protected. Unlock it first.'
        : (tool.validate?.(options, files, data) ?? null);

  const run = async () => {
    if (invalid || progress || !tool.load) return;
    const id = ++job.current;
    setError('');
    setProgress({ percent: 1, message: 'Preparing…' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const report = (percent: number, message: string) => {
      if (job.current !== id) throw new Cancelled();
      setProgress({ percent: Math.min(99, Math.max(1, percent)), message });
    };
    try {
      const engine = await tool.load();
      let output: RunResult;
      if (tool.batch && files.length > 1) {
        const outputs: RunResult['outputs'] = [];
        const notes = new Set<string>();
        const failed: string[] = [];
        for (const [i, file] of files.entries()) {
          try {
            const r = await engine({
              files: [file],
              options,
              data,
              progress: (p, m) => report(((i + p / 100) / files.length) * 100, `File ${i + 1}/${files.length}: ${m}`),
            });
            outputs.push(...r.outputs);
            if (r.note) notes.add(r.note);
          } catch (e: any) {
            if (e instanceof Cancelled) throw e;
            failed.push(`${file.name}: ${e.message}`);
          }
          report(((i + 1) / files.length) * 100, 'Working…');
        }
        if (!outputs.length) throw new Error(failed.join(' '));
        if (failed.length) notes.add(`Failed: ${failed.join(' ')}`);
        output = { outputs, note: [...notes].join(' ') || undefined };
      } else {
        output = await engine({ files, options, data, progress: report });
      }
      if (job.current !== id) return;
      setResult(output);
    } catch (e: any) {
      if (job.current !== id || e instanceof Cancelled) return;
      console.error(e);
      setError(
        /memory|allocation|RangeError/i.test(`${e?.name} ${e?.message}`)
          ? 'Your device ran out of memory. Try a smaller file or a lower quality setting.'
          : e?.message || 'Something went wrong while processing this file.'
      );
    }
    setProgress(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !result) void run();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const category = categoryOf(tool.category);
  const related = TOOLS.filter((t) => t.category === tool.category && t.id !== tool.id).slice(0, 4);
  const starred = favorites.includes(tool.id);
  const first = files[0];

  const header = (
    <div className="mb-8 flex items-start gap-4">
      <ToolTile tool={tool} size={52} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-faint">
          <a href="/" className="hover:text-fg">All tools</a> / {category.name}
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{tool.title}</h1>
        <p className="mt-1 text-sm text-muted">{tool.description}</p>
      </div>
      <button
        className={`icon-btn ${starred ? 'text-amber-500' : ''}`}
        onClick={() => actions.toggleFavorite(tool.id)}
        aria-pressed={starred}
        aria-label={starred ? 'Remove from favourites' : 'Add to favourites'}
      >
        <Star size={19} fill={starred ? 'currentColor' : 'none'} />
      </button>
    </div>
  );

  if (workspace === 'studio') {
    return (
      <Suspense fallback={<p className="py-32 text-center text-sm text-muted">Loading studio…</p>}>
        <div className="container-page pt-8">{header}</div>
        <HandwritingStudio />
        <div className="container-page">
          <ToolGuide tool={tool} />
        </div>
      </Suspense>
    );
  }

  const ready = files.length > 0;
  const visual = () => {
    if (workspace === 'organize') return <Organizer files={files} data={data} setData={setData} onAdd={() => input.current?.click()} />;
    if (workspace === 'editor') return first.encrypted ? null : <PdfEditor key={first.id} file={first.file} toolId={tool.id} data={data} setData={setData} />;
    if (workspace === 'forms') return <FormsPanel key={first.id} file={first.file} data={data} setData={setData} />;
    if (workspace === 'metadata') return <MetadataPanel key={first.id} file={first.file} data={data} setData={setData} />;
    if (workspace === 'compare') {
      return (
        <div className="space-y-4">
          <FileList tool={tool} files={files} setFiles={setFiles} onAdd={() => input.current?.click()} />
          <CompareView files={files} />
        </div>
      );
    }
    if (workspace === 'select-pages' && !first.encrypted && tool.pagesKey) {
      const key = tool.pagesKey;
      if (tool.id === 'split-pdf' && options.mode !== 'ranges') {
        return <FileList tool={tool} files={files} setFiles={setFiles} onAdd={() => input.current?.click()} />;
      }
      return <PagePicker key={first.id} file={first.file} value={options[key]} onChange={(v) => setOptions((o) => ({ ...o, [key]: v }))} />;
    }
    return (
      <div className="space-y-5">
        {tool.preview && !first.encrypted && <Preview key={first.id} tool={tool} file={first} options={options} data={data} />}
        <FileList tool={tool} files={files} setFiles={setFiles} onAdd={() => input.current?.click()} />
      </div>
    );
  };

  return (
    <div className="container-page py-8">
      {header}
      <input
        ref={input}
        type="file"
        accept={tool.accept}
        multiple={many}
        className="hidden"
        data-testid="file-input"
        onChange={(e) => {
          addFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />

      {error && (
        <div role="alert" className="mx-auto mb-5 flex max-w-3xl items-start gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm font-medium">
          <AlertCircle size={19} className="shrink-0 text-danger" /> {error}
        </div>
      )}

      {progress ? (
        <div className="card mx-auto max-w-lg p-8 text-center" role="status">
          <Loader2 size={40} className="mx-auto animate-spin text-brand-text" />
          <p className="mt-4 text-lg font-bold">Working on it</p>
          <p className="mt-1 text-sm text-muted">{progress.message}</p>
          <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={Math.round(progress.percent)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${progress.percent}%` }} />
          </div>
          <p className="mt-2 text-xs font-bold text-faint">{Math.round(progress.percent)}%</p>
          <button
            className="btn-ghost mt-3"
            onClick={() => {
              job.current++;
              setProgress(null);
            }}
          >
            Cancel
          </button>
        </div>
      ) : result ? (
        <Result tool={tool} result={result} onAdjust={() => setResult(null)} onReset={reset} />
      ) : !ready ? (
        <>
          <Dropzone tool={tool} dragging={dragging} onBrowse={() => input.current?.click()} onCamera={tool.camera ? () => setCamera(true) : undefined} />
          {PASTE[tool.id] && <PasteBox tool={tool} onFile={(f) => addFiles([f])} />}
        </>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className={`min-w-0 rounded-2xl ${dragging ? 'ring-2 ring-brand ring-offset-4 ring-offset-bg' : ''}`}>
            <Suspense fallback={<p className="card p-10 text-center text-sm text-muted">Loading workspace…</p>}>{visual()}</Suspense>
          </div>
          <aside className="card p-5 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold">{files.length === 1 ? '1 file' : `${files.length} files`}</h2>
              <div className="flex">
                {(many || workspace !== 'files') && (
                  <button className="icon-btn" onClick={() => input.current?.click()} aria-label={many ? 'Add files' : 'Choose another file'}>
                    <Plus size={17} />
                  </button>
                )}
                <button className="icon-btn" onClick={reset} aria-label="Start over">
                  <RotateCcw size={16} />
                </button>
              </div>
            </div>

            {first.encrypted && tool.id !== 'unlock-pdf' && (
              <a href="/unlock-pdf" className="mb-4 block rounded-xl bg-brand-soft p-3 text-sm font-semibold text-brand-text">
                This file is locked. Remove its password with Unlock PDF.
              </a>
            )}

            <OptionsPanel tool={tool} options={options} setOptions={setOptions} />

            {tool.id === 'watermark-pdf' && options.type === 'image' && (
              <div className="mt-4">
                <label className="label" htmlFor="wm-image">Watermark image</label>
                <input id="wm-image" type="file" accept="image/*" className="input" onChange={(e) => setData({ image: e.target.files?.[0] })} />
              </div>
            )}
            {camera === false && tool.camera && (
              <button className="btn-secondary mt-4 w-full" onClick={() => setCamera(true)}>Scan more with camera</button>
            )}

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface p-3 lg:static lg:mt-5 lg:border-0 lg:bg-transparent lg:p-0">
              {invalid && <p className="mb-2 text-center text-xs text-muted" data-testid="hint">{invalid}</p>}
              <button className="btn-primary w-full py-3.5 text-base" onClick={run} disabled={!!invalid} data-testid="run">
                {tool.action}
              </button>
              <p className="mt-1.5 hidden text-center text-[11px] text-faint lg:block">Ctrl + Enter</p>
            </div>
          </aside>
          <div className="h-20 lg:hidden" />
        </div>
      )}

      {camera && (
        <CameraCapture
          onClose={() => setCamera(false)}
          onDone={(shots) => {
            setCamera(false);
            addFiles(shots);
          }}
        />
      )}

      {!ready && <ToolGuide tool={tool} />}

      {(!ready || result) && !progress && (
        <section className="mt-16">
          <h2 className="mb-4 text-lg font-bold">Related tools</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((t) => (
              <ToolCard key={t.id} tool={t} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
