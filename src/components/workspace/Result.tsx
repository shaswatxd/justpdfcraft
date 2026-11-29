import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Download, FileText, Pencil, RotateCcw, Share2, SlidersHorizontal } from 'lucide-react';
import type { Output, RunResult, Tool } from '../../lib/types';
import { extension, formatBytes, handoff, isImage, PDF_MIME, saveBlob, zipOutputs } from '../../lib/files';
import { openPdf, renderPage } from '../../lib/pdfjs';
import { navigate } from '../../lib/router';
import { toolById } from '../../tools/registry';
import { ToolTile, useToast } from '../ui';

const NEXT = ['compress-pdf', 'merge-pdf', 'protect-pdf', 'sign-pdf', 'edit-pdf', 'watermark-pdf', 'page-numbers', 'organize-pdf', 'ocr-pdf'];

function OutputPreview({ output }: { output: Output }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let alive = true;
    let url = '';
    if (output.blob.type === PDF_MIME) {
      openPdf(output.blob)
        .then(async ({ doc, close }) => {
          const canvas = await renderPage(doc, 1, { width: 500 });
          await close();
          if (alive) setSrc(canvas.toDataURL('image/jpeg', 0.85));
        })
        .catch(() => {});
    } else if (isImage(new File([], output.name))) {
      url = URL.createObjectURL(output.blob);
      setSrc(url);
    }
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [output]);
  if (!src) return null;
  return <img src={src} alt="First page of the result" className="mx-auto max-h-72 rounded-lg border border-line bg-white shadow-lift" />;
}

export function Result({ tool, result, onAdjust, onReset }: { tool: Tool; result: RunResult; onAdjust: () => void; onReset: () => void }) {
  const toast = useToast();
  const { outputs } = result;
  const single = outputs.length === 1 ? outputs[0] : null;
  const [name, setName] = useState(single?.name.replace(/\.[^.]+$/, '') ?? `${tool.id}_results`);
  const [zipping, setZipping] = useState(false);
  const ext = single ? extension(single.name) : 'zip';
  const fileName = `${name.trim().replace(/[\\/:*?"<>|]/g, '_') || 'document'}.${ext}`;

  const download = async () => {
    if (single) return saveBlob(single.blob, fileName);
    setZipping(true);
    try {
      saveBlob((await zipOutputs(outputs, fileName)).blob, fileName);
    } catch {
      toast('Could not create the ZIP file. Download the files one by one.', 'error');
    } finally {
      setZipping(false);
    }
  };

  const shareFile = single && new File([single.blob], fileName, { type: single.blob.type });
  const canShare = !!shareFile && !!navigator.canShare?.({ files: [shareFile] });
  const pdfs = outputs.filter((o) => o.blob.type === PDF_MIME);
  const next = NEXT.filter((id) => id !== tool.id)
    .map((id) => toolById(id)!)
    .filter((t) => (pdfs.length > 1 ? t.multiple || t.batch : (t.minFiles ?? 1) <= 1))
    .slice(0, 6);

  return (
    <div className="animate-rise mx-auto max-w-2xl" data-testid="result">
      <div className="text-center">
        <CheckCircle2 size={44} className="mx-auto text-success" />
        <h2 className="mt-3 text-2xl font-extrabold">{outputs.length === 1 ? 'Your file is ready' : `${outputs.length} files are ready`}</h2>
        {result.note && <p className="mx-auto mt-2 max-w-lg text-sm text-muted">{result.note}</p>}
      </div>

      {!!result.stats?.length && (
        <dl className="mt-5 flex flex-wrap justify-center gap-2">
          {result.stats.map((s) => (
            <div key={s.label} className="card px-4 py-2 text-center">
              <dt className="text-xs text-muted">{s.label}</dt>
              <dd className="text-base font-bold">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="card mt-6 space-y-5 p-5 sm:p-6">
        {single ? (
          <>
            <OutputPreview output={single} />
            <div>
              <label htmlFor="file-name" className="label flex items-center gap-1">
                <Pencil size={12} /> File name
              </label>
              <div className="flex items-center gap-2">
                <input id="file-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                <span className="text-sm font-semibold text-muted">.{ext}</span>
              </div>
              <p className="mt-1 text-xs text-faint">{formatBytes(single.blob.size)}</p>
            </div>
          </>
        ) : (
          <ul className="max-h-72 divide-y divide-line overflow-y-auto">
            {outputs.map((o, i) => (
              <li key={i} className="flex items-center gap-3 py-2">
                <FileText size={18} className="shrink-0 text-faint" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{o.name}</span>
                <span className="text-xs text-faint">{formatBytes(o.blob.size)}</span>
                <button className="icon-btn" onClick={() => saveBlob(o.blob, o.name)} aria-label={`Download ${o.name}`}>
                  <Download size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <button className="btn-primary flex-1 py-3.5 text-base" onClick={download} disabled={zipping}>
            <Download size={19} />
            {single ? 'Download' : zipping ? 'Packing…' : 'Download all as ZIP'}
          </button>
          {canShare && (
            <button
              className="btn-secondary"
              onClick={() => navigator.share({ files: [shareFile!] }).catch(() => {})}
              aria-label="Share file"
            >
              <Share2 size={18} />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button className="btn-secondary" onClick={onAdjust}>
          <SlidersHorizontal size={16} /> Change settings
        </button>
        <button className="btn-ghost" onClick={onReset}>
          <RotateCcw size={16} /> Start over
        </button>
      </div>

      {pdfs.length > 0 && (
        <section className="mt-10">
          <h3 className="mb-3 text-center text-sm font-bold text-muted">Continue with {pdfs.length > 1 ? 'these files' : 'this file'}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {next.map((t) => (
              <button
                key={t.id}
                className="card flex items-center gap-3 p-3 text-left hover:border-brand/60"
                onClick={() => {
                  handoff.set(
                    pdfs.map((o) => new File([o.blob], single ? fileName : o.name, { type: PDF_MIME }))
                  );
                  navigate(t.id);
                }}
              >
                <ToolTile tool={t} size={34} />
                <span className="flex-1 text-sm font-semibold">{t.title}</span>
                <ArrowRight size={15} className="text-faint" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
