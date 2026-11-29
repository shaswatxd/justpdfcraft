import { PDFDocument, rgb } from 'pdf-lib';

/** Loads a document for editing. Encrypted files are rejected because editing them corrupts output. */
export async function loadPdf(source: Blob | ArrayBuffer | Uint8Array): Promise<PDFDocument> {
  const bytes = source instanceof Blob ? await source.arrayBuffer() : source;
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    doc.getPageCount();
    return doc;
  } catch (err: any) {
    if (/encrypted/i.test(err?.message ?? '')) {
      throw new Error('This PDF is password protected. Use "Unlock PDF" first.');
    }
    throw new Error('This file could not be read as a PDF. It may be damaged: try "Repair PDF".');
  }
}

export function color(hex: string) {
  const clean = (hex || '').replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/./g, '$&$&') : clean, 16);
  if (Number.isNaN(n)) return rgb(0, 0, 0);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export const PAGE_SIZES: Record<string, [number, number]> = {
  a3: [841.89, 1190.55],
  a4: [595.28, 841.89],
  a5: [419.53, 595.28],
  letter: [612, 792],
  legal: [612, 1008],
};

/** Parses "1-3, 5, 8-" into zero-based indices, keeping the order the user typed. */
export function parsePageRanges(input: string, total: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const add = (page: number) => {
    if (page >= 1 && page <= total && !seen.has(page - 1)) {
      seen.add(page - 1);
      out.push(page - 1);
    }
  };
  for (const part of String(input).split(',').map((p) => p.trim().toLowerCase()).filter(Boolean)) {
    if (part === 'odd' || part === 'even') {
      for (let p = part === 'odd' ? 1 : 2; p <= total; p += 2) add(p);
      continue;
    }
    const range = part.match(/^(\d*)\s*-\s*(\d*)$/);
    let from: number;
    let to: number;
    if (part === 'all') [from, to] = [1, total];
    else if (range && (range[1] || range[2])) {
      from = range[1] ? Number(range[1]) : 1;
      to = range[2] ? Number(range[2]) : total;
    } else if (/^\d+$/.test(part)) {
      from = to = Number(part);
    } else {
      throw new Error(`"${part}" is not a valid page or range. Use for example 1-3, 5, 8-.`);
    }
    // Clamp so that a typo like 1-999999999 stays cheap.
    const clamp = (n: number) => Math.min(Math.max(n, 0), total + 1);
    const step = from <= to ? 1 : -1;
    for (let p = clamp(from); step > 0 ? p <= clamp(to) : p >= clamp(to); p += step) add(p);
  }
  return out;
}

/** Compact range string for zero-based indices, e.g. [0,1,2,4] -> "1-3, 5". */
export function formatPageRanges(indices: number[]): string {
  const sorted = [...indices].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? `${sorted[i] + 1}` : `${sorted[i] + 1}-${sorted[j] + 1}`);
    i = j + 1;
  }
  return parts.join(', ');
}

/** Builds a new document holding the given pages of the source. */
export async function pickPages(source: PDFDocument, indices: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, indices);
  pages.forEach((p) => out.addPage(p));
  return out.save();
}
