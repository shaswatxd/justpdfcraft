import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import type { InputFile, Options, Tool } from '../../lib/types';
import { openPdf, renderPage } from '../../lib/pdfjs';
import { loadPdf } from '../../lib/pdf';

/** A small copy of the document: the first pages for real, the rest blank so totals stay right. */
async function sample(file: File, toolId: string): Promise<File> {
  const source = await loadPdf(file);
  const total = source.getPageCount();
  const real = toolId === 'nup-pdf' ? Math.min(16, total) : 1;
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, source.getPageIndices().slice(0, real));
  pages.forEach((p) => out.addPage(p));
  if (['page-numbers', 'header-footer'].includes(toolId)) {
    for (let i = real; i < total; i++) out.addPage([10, 10]);
  }
  return new File([(await out.save()) as BlobPart], file.name, { type: 'application/pdf' });
}

export function Preview({ tool, file, options, data }: { tool: Tool; file: InputFile; options: Options; data: any }) {
  const [base, setBase] = useState<{ id: string; file: File } | null>(null);
  const [image, setImage] = useState<string>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let alive = true;
    sample(file.file, tool.id).then(
      (f) => alive && setBase({ id: file.id, file: f }),
      (e) => {
        if (!alive) return;
        setMessage(e.message);
        setBusy(false);
      }
    );
    return () => {
      alive = false;
    };
  }, [file.id, tool.id]);

  useEffect(() => {
    if (!base || base.id !== file.id) return;
    let alive = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const invalid = tool.validate?.(options, [file], data);
        let blob: Blob = base.file;
        if (!invalid) {
          const engine = await tool.load!();
          const result = await engine({
            files: [{ ...file, file: base.file, size: base.file.size }],
            options,
            data,
            progress: () => {},
          });
          blob = result.outputs[0].blob;
        }
        const { doc, close } = await openPdf(blob);
        const canvas = await renderPage(doc, 1, { width: 800 });
        await close();
        if (alive) {
          setImage(canvas.toDataURL('image/jpeg', 0.85));
          setMessage(invalid ?? '');
        }
      } catch (e: any) {
        if (alive) setMessage(e.message);
      } finally {
        if (alive) setBusy(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [base, options, data]);

  return (
    <section className="card checker p-4" aria-label="Live preview">
      <div className="mb-3 flex items-center justify-between text-xs font-semibold text-muted">
        <span>Preview of the {tool.id === 'nup-pdf' ? 'first sheet' : 'first page'}</span>
        {busy && <Loader2 size={14} className="animate-spin" aria-label="Updating preview" />}
      </div>
      {image && <img src={image} alt="Preview of the result" className="mx-auto max-h-[65vh] max-w-full rounded-lg border border-line shadow-lift" />}
      {message && <p className="mt-3 text-center text-sm text-muted">{message}</p>}
    </section>
  );
}
