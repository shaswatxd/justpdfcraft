import { PdfDoc, renderPage } from './pdfjs';

export interface PageComparison {
  original: HTMLCanvasElement | null;
  revised: HTMLCanvasElement | null;
  /** Revised page with changed areas tinted red. */
  overlay: HTMLCanvasElement;
  percent: number;
  textA: string;
  textB: string;
}

async function side(doc: PdfDoc, n: number, width: number) {
  if (n > doc.numPages) return { canvas: null, text: '' };
  const canvas = await renderPage(doc, n, { width });
  const content = await (await doc.getPage(n)).getTextContent();
  return { canvas, text: (content.items as any[]).map((i) => i.str ?? '').join(' ') };
}

export async function comparePage(a: PdfDoc, b: PdfDoc, n: number, width: number): Promise<PageComparison> {
  const [x, y] = [await side(a, n, width), await side(b, n, width)];
  const w = Math.max(x.canvas?.width ?? 0, y.canvas?.width ?? 0);
  const h = Math.max(x.canvas?.height ?? 0, y.canvas?.height ?? 0);
  const pixels = (c: HTMLCanvasElement | null) => {
    const copy = document.createElement('canvas');
    copy.width = w;
    copy.height = h;
    const ctx = copy.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    if (c) ctx.drawImage(c, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    copy.width = 0;
    copy.height = 0;
    return data;
  };
  const before = pixels(x.canvas).data;
  const after = pixels(y.canvas);
  const d = after.data;
  let changed = 0;
  for (let i = 0; i < d.length; i += 4) {
    const delta = Math.abs(before[i] - d[i]) + Math.abs(before[i + 1] - d[i + 1]) + Math.abs(before[i + 2] - d[i + 2]);
    if (delta > 60) {
      changed++;
      d[i] = 220;
      d[i + 1] = 38;
      d[i + 2] = 38;
    }
  }
  const overlay = document.createElement('canvas');
  overlay.width = w;
  overlay.height = h;
  overlay.getContext('2d')!.putImageData(after, 0, 0);
  return {
    original: x.canvas,
    revised: y.canvas,
    overlay,
    percent: (changed / (w * h)) * 100,
    textA: x.text,
    textB: y.text,
  };
}

/** Word-level difference using a longest common subsequence. */
export function diffWords(a: string, b: string): { added: string[]; removed: string[] } {
  let x = a.split(/\s+/).filter(Boolean);
  let y = b.split(/\s+/).filter(Boolean);
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let end = 0;
  while (end < x.length - start && end < y.length - start && x[x.length - 1 - end] === y[y.length - 1 - end]) end++;
  x = x.slice(start, x.length - end);
  y = y.slice(start, y.length - end);
  // Very large changes are reported wholesale to bound memory use.
  if (x.length * y.length > 4_000_000) return { removed: x, added: y };
  const table = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const added: string[] = [];
  const removed: string[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) removed.push(x[i++]);
    else added.push(y[j++]);
  }
  removed.push(...x.slice(i));
  added.push(...y.slice(j));
  return { added, removed };
}
