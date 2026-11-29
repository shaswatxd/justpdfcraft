import { useEffect, useRef, useState } from 'react';
import { openPdf, PdfDoc, renderPage } from '../../lib/pdfjs';

export function usePdfDoc(file: Blob | undefined) {
  const [state, setState] = useState<{ doc: PdfDoc | null; error: string | null; source?: Blob }>({ doc: null, error: null });

  useEffect(() => {
    if (!file) return;
    let alive = true;
    let close: (() => Promise<void>) | undefined;
    setState({ doc: null, error: null });
    openPdf(file).then(
      (opened) => {
        close = opened.close;
        if (alive) setState({ doc: opened.doc, error: null, source: file });
        else void close();
      },
      (err) => alive && setState({ doc: null, error: err.message })
    );
    return () => {
      alive = false;
      void close?.();
    };
  }, [file]);

  // Never hand out a document that belongs to a previous file.
  return state.source === file ? state : { doc: null, error: state.error };
}

// Rendering one thumbnail at a time keeps large documents responsive.
let queue: Promise<unknown> = Promise.resolve();

export function PageThumb({
  doc,
  page,
  rotate = 0,
  width = 220,
  className = '',
}: {
  doc: PdfDoc;
  page: number;
  rotate?: number;
  width?: number;
  className?: string;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string>();

  useEffect(() => {
    let alive = true;
    setSrc(undefined);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        queue = queue.then(async () => {
          if (!alive) return;
          try {
            const canvas = await renderPage(doc, page, { width });
            if (alive) setSrc(canvas.toDataURL('image/jpeg', 0.82));
            canvas.width = 0;
          } catch {
            /* the document was closed while waiting */
          }
        });
      },
      { rootMargin: '300px' }
    );
    observer.observe(holder.current!);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [doc, page, width]);

  const sideways = rotate % 180 !== 0;
  return (
    <div ref={holder} className={`flex aspect-[3/4] items-center justify-center overflow-hidden ${className}`}>
      {src ? (
        <img
          src={src}
          alt={`Page ${page}`}
          draggable={false}
          className="max-h-full max-w-full bg-white object-contain shadow-sm transition-transform"
          style={{ transform: `rotate(${rotate}deg) scale(${sideways ? 0.75 : 1})` }}
        />
      ) : (
        <span className="h-full w-full animate-pulse rounded-lg bg-surface-2" />
      )}
    </div>
  );
}
