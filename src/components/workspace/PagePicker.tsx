import { useRef } from 'react';
import { Check } from 'lucide-react';
import { formatPageRanges, parsePageRanges } from '../../lib/pdf';
import { PageThumb, usePdfDoc } from './pdfView';

export function PagePicker({ file, value, onChange }: { file: Blob; value: string; onChange: (v: string) => void }) {
  const { doc, error } = usePdfDoc(file);
  const anchor = useRef<number | null>(null);
  if (error) return <p className="card p-6 text-sm text-danger">{error}</p>;
  if (!doc) return <p className="card p-10 text-center text-sm text-muted">Reading pages…</p>;

  let selected: number[] = [];
  let problem = '';
  try {
    selected = parsePageRanges(value, doc.numPages);
  } catch (e) {
    problem = (e as Error).message;
  }
  const set = new Set(selected);

  const toggle = (i: number, range: boolean) => {
    const next = new Set(set);
    const on = !next.has(i);
    const from = range && anchor.current !== null ? Math.min(anchor.current, i) : i;
    const to = range && anchor.current !== null ? Math.max(anchor.current, i) : i;
    for (let p = from; p <= to; p++) {
      if (on) next.add(p);
      else next.delete(p);
    }
    anchor.current = i;
    onChange(formatPageRanges([...next]));
  };

  const all = Array.from({ length: doc.numPages }, (_, i) => i);
  const quick: [string, number[]][] = [
    ['All', all],
    ['Odd', all.filter((i) => i % 2 === 0)],
    ['Even', all.filter((i) => i % 2 === 1)],
    ['Invert', all.filter((i) => !set.has(i))],
    ['None', []],
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {quick.map(([label, pages]) => (
          <button key={label} className="btn-secondary px-3 py-1.5 text-xs" onClick={() => onChange(formatPageRanges(pages))}>
            {label}
          </button>
        ))}
        {problem ? (
          <span role="status" className="ml-auto text-xs font-semibold text-danger">
            {problem}
          </span>
        ) : (
          <span className="ml-auto text-xs font-semibold text-muted">
            {set.size} of {doc.numPages} selected. Shift and click selects a range.
          </span>
        )}
      </div>
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
        {all.map((i) => (
          <li key={i}>
            <button
              onClick={(e) => toggle(i, e.shiftKey)}
              aria-pressed={set.has(i)}
              aria-label={`Page ${i + 1}`}
              className={`relative w-full rounded-xl border-2 p-1.5 transition-colors ${
                set.has(i) ? 'border-brand bg-brand-soft' : 'border-line bg-surface hover:border-brand/50'
              }`}
            >
              <PageThumb doc={doc} page={i + 1} width={180} />
              <span className="mt-1 block text-xs font-bold text-muted">{i + 1}</span>
              {set.has(i) && (
                <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white">
                  <Check size={12} strokeWidth={3} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
