/** Rebuilds reading-order lines and columns from the positioned text pdf.js reports. */
import type { PdfDoc } from './pdfjs';

export interface Segment {
  x: number;
  width: number;
  text: string;
}

export interface Line {
  /** Distance from the top of the page. */
  y: number;
  size: number;
  segments: Segment[];
  text: string;
}

export async function pageLines(doc: PdfDoc, pageNumber: number): Promise<{ lines: Line[]; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const items = (content.items as any[])
    .filter((i) => typeof i.str === 'string' && i.str.trim())
    .map((i) => {
      const [x, y] = viewport.convertToViewportPoint(i.transform[4], i.transform[5]);
      return { x, y, width: i.width as number, size: Math.hypot(i.transform[2], i.transform[3]) || 10, text: i.str as string };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);

  const rows: (typeof items)[] = [];
  for (const item of items) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - item.y) <= Math.max(2, Math.min(row[0].size, item.size) * 0.45)) row.push(item);
    else rows.push([item]);
  }

  const lines = rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    const segments: Segment[] = [];
    for (const item of row) {
      const last = segments[segments.length - 1];
      const gap = last ? item.x - (last.x + last.width) : Infinity;
      if (last && gap < item.size * 1.1) {
        const space = gap > item.size * 0.18 && !last.text.endsWith(' ') && !item.text.startsWith(' ');
        last.text += (space ? ' ' : '') + item.text;
        last.width = item.x + item.width - last.x;
      } else {
        segments.push({ x: item.x, width: item.width, text: item.text });
      }
    }
    segments.forEach((s) => (s.text = s.text.trim()));
    return {
      y: row[0].y,
      size: Math.max(...row.map((r) => r.size)),
      segments,
      text: segments.map((s) => s.text).join('  '),
    };
  });
  return { lines, width: viewport.width, height: viewport.height };
}

export interface Paragraph {
  text: string;
  size: number;
  /** 0 for body text, 1-3 for headings. */
  heading: number;
  bullet: boolean;
  align: 'left' | 'center';
}

export function toParagraphs(lines: Line[], pageWidth: number, bodySize: number): Paragraph[] {
  const out: Paragraph[] = [];
  let previous: Line | null = null;
  for (const line of lines) {
    const ratio = line.size / bodySize;
    const heading = ratio > 1.6 ? 1 : ratio > 1.3 ? 2 : ratio > 1.12 ? 3 : 0;
    const bullet = /^([•●▪◦‣\-–*]|\d{1,3}[.)])\s+/.test(line.text);
    const first = line.segments[0];
    const lastSeg = line.segments[line.segments.length - 1];
    const left = first.x;
    const right = pageWidth - (lastSeg.x + lastSeg.width);
    const align = left > pageWidth * 0.18 && Math.abs(left - right) < pageWidth * 0.04 ? 'center' : 'left';
    const current = out[out.length - 1];
    const continues =
      !!previous &&
      !!current &&
      !heading &&
      !current.heading &&
      !bullet &&
      line.segments.length === 1 &&
      previous.segments.length === 1 &&
      Math.abs(line.size - previous.size) < 0.8 &&
      line.y - previous.y < line.size * 1.75 &&
      // A short previous line usually ends a paragraph.
      previous.segments[0].x + previous.segments[0].width > pageWidth * 0.7;
    if (continues) {
      current.text = current.text.endsWith('-') ? current.text.slice(0, -1) + line.text : `${current.text} ${line.text}`;
    } else {
      out.push({ text: line.text, size: line.size, heading, bullet, align });
    }
    previous = line;
  }
  return out;
}

export function bodyFontSize(lines: Line[]): number {
  const weight = new Map<number, number>();
  for (const l of lines) {
    const s = Math.round(l.size * 2) / 2;
    weight.set(s, (weight.get(s) ?? 0) + l.text.length);
  }
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
}
