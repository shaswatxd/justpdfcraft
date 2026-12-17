import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRef, PDFStream, rgb } from 'pdf-lib';

/**
 * Loads a document for editing. Files that only restrict printing or copying (no open password)
 * are decrypted first; files that need a password to open are sent to Unlock.
 */
export async function loadPdf(source: Blob | ArrayBuffer | Uint8Array): Promise<PDFDocument> {
  const bytes = source instanceof Blob ? await source.arrayBuffer() : source;
  let encrypted = false;
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    doc.getPageCount();
    return doc;
  } catch (err: any) {
    encrypted = /encrypted/i.test(err?.message ?? '');
    if (!encrypted) throw new Error('This file could not be read as a PDF. It may be damaged: try "Repair PDF".');
  }
  const { decrypt } = await import('./decrypt');
  let open: Uint8Array;
  try {
    open = await decrypt(new Uint8Array(bytes), '');
  } catch {
    throw new Error('This PDF is password protected. Use "Unlock PDF" first.');
  }
  return PDFDocument.load(open, { updateMetadata: false });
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
    if (Math.max(from, to) < 1) throw new Error(`"${part}" has no pages. Pages start at 1.`);
    if (Math.min(from, to) > total || (range && !range[2] && from > total)) {
      throw new Error(`"${part}" is past the end. This file has ${total} page${total === 1 ? '' : 's'}.`);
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

/** Builds a new document holding the given pages of the source, and nothing from the other pages. */
export async function pickPages(source: PDFDocument, indices: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const pages = await out.copyPages(source, indices);
  pages.forEach((p) => out.addPage(p));
  // Links to pages that were left out make pdf-lib copy those pages too, hidden but readable.
  const kept = new Set(pages.map((p) => p.ref));
  for (const page of pages) dropLinksOutside(page.node, kept);
  dropUnreachable(out);
  return out.save();
}

const name = (n: string) => PDFName.of(n);

/** First element of an explicit destination, if it points to a page object. */
function destinationPage(dest: PDFObject | undefined, doc: { lookup: (o: PDFObject) => PDFObject | undefined }) {
  const array = dest instanceof PDFRef ? doc.lookup(dest) : dest;
  if (!(array instanceof PDFArray) || !array.size()) return undefined;
  const target = array.get(0);
  return target instanceof PDFRef ? target : undefined;
}

function dropLinksOutside(page: PDFDict, kept: Set<PDFRef>) {
  const context = page.context;
  const annots = page.lookupMaybe(name('Annots'), PDFArray);
  if (!annots) return;
  const lookup = (o: PDFObject) => context.lookup(o);
  for (let i = annots.size() - 1; i >= 0; i--) {
    const annot = annots.lookup(i);
    if (!(annot instanceof PDFDict)) continue;
    const dest = destinationPage(annot.get(name('Dest')), { lookup });
    if (dest && !kept.has(dest)) annot.delete(name('Dest'));
    const action = annot.lookupMaybe(name('A'), PDFDict);
    if (action && action.get(name('S')) === name('GoTo')) {
      const target = destinationPage(action.get(name('D')), { lookup });
      if (target && !kept.has(target)) annot.delete(name('A'));
    }
  }
}

/** Deletes every object that nothing in the document refers to any more. */
export function dropUnreachable(doc: PDFDocument): void {
  const { context } = doc;
  const seen = new Set<string>();
  const stack: PDFObject[] = [];
  const { Root, Info, Encrypt } = context.trailerInfo;
  for (const start of [Root, Info, Encrypt]) if (start) stack.push(start);
  while (stack.length) {
    const obj = stack.pop()!;
    if (obj instanceof PDFRef) {
      if (seen.has(obj.tag)) continue;
      seen.add(obj.tag);
      const target = context.lookup(obj);
      if (target) stack.push(target);
    } else if (obj instanceof PDFStream) {
      stack.push(obj.dict);
    } else if (obj instanceof PDFDict) {
      for (const [, value] of obj.entries()) stack.push(value);
    } else if (obj instanceof PDFArray) {
      for (const value of obj.asArray()) stack.push(value);
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!seen.has(ref.tag)) context.delete(ref);
  }
}
