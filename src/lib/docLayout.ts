/**
 * Small flow-layout engine: HTML (from Word, Markdown or raw input) -> blocks -> PDF pages.
 * Nothing is ever truncated: text wraps, tables split across pages and wide tables are
 * divided into column groups.
 */
import { PDFDocument, PDFImage, PDFPage } from 'pdf-lib';
import { createTextKit, TextKit, TextStyle } from './textkit';
import { color, PAGE_SIZES } from './pdf';
import { canvasToBytes, imageToCanvas, releaseCanvas } from './canvas';

export interface Run {
  text: string;
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
  color?: string;
}

export type Block =
  | {
      type: 'text';
      runs: Run[];
      size?: number;
      align?: 'left' | 'center' | 'right';
      indent?: number;
      marker?: string;
      before?: number;
      after?: number;
      background?: string;
      keepWithNext?: boolean;
      quote?: boolean;
    }
  | { type: 'table'; rows: Run[][][]; header: boolean }
  | { type: 'image'; src: string; width?: number }
  | { type: 'rule' }
  | { type: 'pagebreak' };

export interface LayoutOptions {
  paper?: string;
  orientation?: 'portrait' | 'landscape';
  margin?: number;
  fontSize?: number;
  family?: 'sans' | 'serif' | 'mono';
  pageNumbers?: boolean;
}

interface Token {
  text: string;
  style: TextStyle;
  width: number;
}

export async function renderBlocks(
  blocks: Block[],
  options: LayoutOptions,
  progress?: (percent: number, message: string) => void
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const kit = await createTextKit(doc);
  const [a, b] = PAGE_SIZES[options.paper ?? 'a4'] ?? PAGE_SIZES.a4;
  const [W, H] = options.orientation === 'landscape' ? [b, a] : [a, b];
  const margin = options.margin ?? 54;
  const base = options.fontSize ?? 11;
  const family = options.family ?? 'sans';
  const contentW = W - margin * 2;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - margin;
  const room = () => y - margin;
  const newPage = () => {
    page = doc.addPage([W, H]);
    y = H - margin;
  };

  for (const [index, block] of blocks.entries()) {
    if (index % 25 === 0) progress?.(25 + (index / blocks.length) * 65, 'Laying out pages');
    if (block.type === 'pagebreak') {
      if (y < H - margin) newPage();
      continue;
    }
    if (block.type === 'rule') {
      if (room() < 16) newPage();
      page.drawLine({ start: { x: margin, y: y - 8 }, end: { x: W - margin, y: y - 8 }, thickness: 0.6, color: color('#c9ccd3') });
      y -= 18;
      continue;
    }
    if (block.type === 'image') {
      const image = await embedImage(doc, block.src);
      if (!image) continue;
      let w = Math.min(block.width ?? image.width * 0.75, contentW);
      let h = (w * image.height) / image.width;
      const maxH = H - margin * 2;
      if (h > maxH) {
        w *= maxH / h;
        h = maxH;
      }
      if (h > room()) newPage();
      page.drawImage(image, { x: margin + (contentW - w) / 2, y: y - h, width: w, height: h });
      y -= h + 10;
      continue;
    }
    if (block.type === 'table') {
      await drawTable(block);
      continue;
    }

    const size = block.size ?? base;
    const indent = block.indent ?? 0;
    const lines = await wrapRuns(kit, block.runs, size, family, contentW - indent);
    if (!lines.length) {
      y -= size * 0.9;
      continue;
    }
    const leading = size * 1.45;
    if (y < H - margin) y -= block.before ?? 0;
    // Do not leave a heading alone at the bottom of a page.
    if (block.keepWithNext && room() < leading * lines.length + base * 3 && y < H - margin) newPage();
    for (const [n, line] of lines.entries()) {
      if (room() < leading) newPage();
      const lineW = line.reduce((s, t) => s + t.width, 0);
      let x = margin + indent;
      if (block.align === 'center') x = margin + indent + (contentW - indent - lineW) / 2;
      if (block.align === 'right') x = W - margin - lineW;
      if (block.background) {
        page.drawRectangle({ x: margin + indent - 6, y: y - leading, width: contentW - indent + 12, height: leading + 0.5, color: color(block.background) });
      }
      if (block.quote) {
        page.drawRectangle({ x: margin + indent - 10, y: y - leading, width: 2.5, height: leading, color: color('#b6bcc8') });
      }
      const baseline = y - size * 1.05;
      if (n === 0 && block.marker) {
        const mw = await kit.width(block.marker, { size, family });
        await kit.draw(page, block.marker, { x: margin + indent - mw - 6, y: baseline, size, family });
      }
      // Join neighbouring tokens with the same style so extracted text keeps its words.
      for (let i = 0; i < line.length; ) {
        let j = i + 1;
        let text = line[i].text;
        let w = line[i].width;
        while (j < line.length && line[j].style === line[i].style) {
          text += line[j].text;
          w += line[j].width;
          j++;
        }
        await kit.draw(page, text, { ...line[i].style, x, y: baseline });
        x += w;
        i = j;
      }
      y -= leading;
    }
    y -= block.after ?? size * 0.55;
  }

  async function drawTable(table: Extract<Block, { type: 'table' }>) {
    const cols = Math.max(0, ...table.rows.map((r) => r.length));
    if (!cols) return;
    const size = Math.max(7, base - 1.5);
    const pad = 4;
    const natural: number[] = Array(cols).fill(24);
    // Sampling keeps very large sheets fast.
    for (const row of table.rows.slice(0, 200)) {
      for (const [c, cell] of row.entries()) {
        const text = cell.map((r) => r.text).join('').slice(0, 80);
        natural[c] = Math.max(natural[c], Math.min(220, (await kit.width(text, { size, family })) + pad * 2 + 2));
      }
    }
    // Group columns so that no column gets squeezed below a readable width.
    const groups: number[][] = [];
    let group: number[] = [];
    let used = 0;
    for (let c = 0; c < cols; c++) {
      const min = Math.min(natural[c], 62);
      if (group.length && used + min > contentW) {
        groups.push(group);
        group = [];
        used = 0;
      }
      group.push(c);
      used += min;
    }
    groups.push(group);

    for (const columns of groups) {
      const mins = columns.map((c) => Math.min(natural[c], 62));
      const minTotal = mins.reduce((s, v) => s + v, 0);
      const extra = columns.map((c, i) => natural[c] - mins[i]);
      const extraTotal = extra.reduce((s, v) => s + v, 0);
      const spare = Math.max(0, contentW - minTotal);
      const widths = mins.map((m, i) => m + (extraTotal > spare ? (extra[i] / extraTotal) * spare : extra[i]));
      const leading = size * 1.35;

      const layoutRow = async (row: Run[][], head: boolean) =>
        Promise.all(
          columns.map((c, i) =>
            wrapRuns(kit, (row[c] ?? []).map((r) => ({ ...r, bold: r.bold || head })), size, family, widths[i] - pad * 2)
          )
        );

      const paintRow = async (cells: Token[][][], head: boolean) => {
        let done = 0;
        const total = Math.max(1, ...cells.map((c) => c.length));
        while (done < total) {
          let fit = Math.floor((room() - pad * 2) / leading);
          if (fit < 1 || (done === 0 && total <= Math.floor((H - margin * 2) / leading) - 2 && total > fit)) {
            newPage();
            if (table.header && !head) await paintRow(await layoutRow(table.rows[0], true), true);
            fit = Math.max(1, Math.floor((room() - pad * 2) / leading));
          }
          const take = Math.min(fit, total - done);
          const h = take * leading + pad * 2;
          let x = margin;
          for (const [i, cell] of cells.entries()) {
            page.drawRectangle({
              x,
              y: y - h,
              width: widths[i],
              height: h,
              borderColor: color('#c9ccd3'),
              borderWidth: 0.5,
              ...(head ? { color: color('#eef0f4') } : {}),
            });
            for (let l = 0; l < take; l++) {
              let tx = x + pad;
              for (const token of cell[done + l] ?? []) {
                await kit.draw(page, token.text, { ...token.style, x: tx, y: y - pad - l * leading - size * 0.95 });
                tx += token.width;
              }
            }
            x += widths[i];
          }
          y -= h;
          done += take;
        }
      };

      for (const [r, row] of table.rows.entries()) {
        if (r % 40 === 0) progress?.(25 + (r / table.rows.length) * 65, `Writing table rows (${r}/${table.rows.length})`);
        const head = table.header && r === 0;
        await paintRow(await layoutRow(row, head), head);
      }
      y -= 12;
    }
  }

  if (options.pageNumbers) {
    const pages = doc.getPages();
    for (const [i, p] of pages.entries()) {
      const label = `${i + 1} / ${pages.length}`;
      const w = await kit.width(label, { size: 8.5 });
      await kit.draw(p, label, { x: (W - w) / 2, y: margin / 2 - 3, size: 8.5, color: '#6b7280' });
    }
  }
  return doc.save();
}

async function wrapRuns(
  kit: TextKit,
  runs: Run[],
  size: number,
  family: 'sans' | 'serif' | 'mono',
  maxWidth: number
): Promise<Token[][]> {
  const lines: Token[][] = [];
  let line: Token[] = [];
  let width = 0;
  const flush = () => {
    lines.push(line);
    line = [];
    width = 0;
  };
  for (const run of runs) {
    const style: TextStyle = {
      size,
      bold: run.bold,
      italic: run.italic,
      family: run.mono ? 'mono' : family,
      color: run.color,
    };
    for (const [n, hard] of run.text.split('\n').entries()) {
      if (n > 0) flush();
      for (const part of hard.split(/(\s+)/)) {
        if (!part) continue;
        const w = await kit.width(part, style);
        const blank = !part.trim();
        if (width + w <= maxWidth || (blank && line.length)) {
          if (blank && !line.length && !run.mono) continue;
          line.push({ text: part, style, width: w });
          width += w;
          continue;
        }
        if (line.length) flush();
        if (blank) continue;
        if (w <= maxWidth) {
          line.push({ text: part, style, width: w });
          width = w;
          continue;
        }
        let chunk = '';
        let cw = 0;
        for (const ch of Array.from(part)) {
          const next = await kit.width(chunk + ch, style);
          if (chunk && next > maxWidth) {
            line.push({ text: chunk, style, width: cw });
            flush();
            chunk = ch;
            cw = await kit.width(ch, style);
          } else {
            chunk += ch;
            cw = next;
          }
        }
        line.push({ text: chunk, style, width: cw });
        width = cw;
      }
    }
  }
  if (line.length) flush();
  return lines;
}

async function embedImage(doc: PDFDocument, src: string): Promise<PDFImage | null> {
  // Only embedded images: fetching remote URLs would leak what the user is converting.
  if (!src.startsWith('data:image/')) return null;
  try {
    const blob = await (await fetch(src)).blob();
    const canvas = await imageToCanvas(blob);
    const png = blob.type === 'image/png' || blob.type === 'image/gif';
    const bytes = await canvasToBytes(canvas, png ? 'image/png' : 'image/jpeg', 0.9);
    releaseCanvas(canvas);
    return png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  } catch {
    return null;
  }
}

const HEADING: Record<string, number> = { H1: 2, H2: 1.6, H3: 1.3, H4: 1.12, H5: 1, H6: 0.92 };
const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'SVG', 'OBJECT']);
const BLOCKS = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BODY', 'DIV', 'FIGURE', 'FIGCAPTION', 'FOOTER', 'FORM', 'HEADER', 'MAIN', 'NAV', 'P', 'SECTION', 'DL', 'DT', 'DD', 'CENTER']);

/** Parses HTML without executing it and turns it into layout blocks. */
export function htmlToBlocks(html: string, baseSize = 11): Block[] {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  const blocks: Block[] = [];
  let runs: Run[] = [];

  type Context = {
    bold?: boolean;
    italic?: boolean;
    mono?: boolean;
    color?: string;
    align?: 'left' | 'center' | 'right';
    indent: number;
    quote?: boolean;
  };

  const flush = (ctx: Context, extra: Partial<Extract<Block, { type: 'text' }>> = {}) => {
    const text = runs.map((r) => r.text).join('');
    if (text.trim() || extra.marker) {
      blocks.push({ type: 'text', runs, align: ctx.align, indent: ctx.indent, quote: ctx.quote, ...extra });
    }
    runs = [];
  };

  const visit = (node: Node, ctx: Context, inline: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = node.textContent ?? '';
      if (!ctx.mono) text = text.replace(/\s+/g, ' ');
      if (!ctx.mono && !text.trim() && !runs.length) return;
      if (text) runs.push({ text, bold: ctx.bold, italic: ctx.italic, mono: ctx.mono, color: ctx.color });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (SKIP.has(tag)) return;
    const style = el.getAttribute('style') ?? '';
    if (/display\s*:\s*none/i.test(style) || el.hasAttribute('hidden')) return;

    const next: Context = { ...ctx };
    const align = (style.match(/text-align\s*:\s*(left|center|right)/i)?.[1] ?? el.getAttribute('align') ?? (tag === 'CENTER' ? 'center' : ''))?.toLowerCase();
    if (align === 'left' || align === 'center' || align === 'right') next.align = align;
    const hex = style.match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{3,6})\b/i)?.[1];
    if (hex) next.color = hex;
    if (tag === 'B' || tag === 'STRONG' || /font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) next.bold = true;
    if (tag === 'I' || tag === 'EM' || /font-style\s*:\s*italic/i.test(style)) next.italic = true;
    if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP') next.mono = true;
    if (tag === 'A') next.color = '#1d4ed8';

    const children = (c: Context) => el.childNodes.forEach((n) => visit(n, c, inline));

    if (tag === 'BR') {
      runs.push({ text: '\n' });
      return;
    }
    if (inline) {
      if (tag === 'IMG') return;
      if (BLOCKS.has(tag) && runs.length) runs.push({ text: '\n' });
      children(next);
      return;
    }
    if (tag === 'IMG') {
      flush(ctx);
      const width = Number(el.getAttribute('width')) || undefined;
      blocks.push({ type: 'image', src: el.getAttribute('src') ?? '', width: width ? width * 0.75 : undefined });
      return;
    }
    if (tag in HEADING) {
      flush(ctx);
      children({ ...next, bold: true });
      flush(next, { size: baseSize * HEADING[tag], before: baseSize * 0.8, keepWithNext: true });
      return;
    }
    if (tag === 'HR') {
      flush(ctx);
      blocks.push({ type: 'rule' });
      return;
    }
    if (tag === 'PRE') {
      flush(ctx);
      runs = [{ text: (el.textContent ?? '').replace(/\n$/, ''), mono: true }];
      flush({ ...next, indent: next.indent + 6 }, { size: baseSize * 0.9, background: '#f1f2f5' });
      return;
    }
    if (tag === 'BLOCKQUOTE') {
      flush(ctx);
      const c = { ...next, indent: next.indent + 18, quote: true, color: next.color ?? '#4b5563' };
      children(c);
      flush(c);
      return;
    }
    if (tag === 'UL' || tag === 'OL') {
      flush(ctx);
      let n = Number(el.getAttribute('start')) || 1;
      for (const li of Array.from(el.children)) {
        if (li.tagName !== 'LI') {
          visit(li, { ...next, indent: next.indent + 20 }, false);
          continue;
        }
        const c = { ...next, indent: next.indent + 20 };
        let marker: string | undefined = tag === 'OL' ? `${n++}.` : '•';
        const emit = () => {
          if (runs.some((r) => r.text.trim())) {
            flush(c, { marker, after: baseSize * 0.2 });
            marker = undefined;
          }
        };
        li.childNodes.forEach((child) => {
          if (child.nodeType === 1 && /^(UL|OL|TABLE|PRE|IMG)$/.test((child as Element).tagName)) {
            emit();
            visit(child, c, false);
          } else if (child.nodeType === 1 && (child as Element).tagName === 'P') {
            visit(child, c, true);
            emit();
          } else visit(child, c, false);
        });
        emit();
        runs = [];
      }
      return;
    }
    if (tag === 'TABLE') {
      flush(ctx);
      const rows: Run[][][] = [];
      let header = false;
      const trs = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el);
      for (const [r, tr] of trs.entries()) {
        const cells: Run[][] = [];
        for (const cell of Array.from(tr.children)) {
          if (r === 0 && cell.tagName === 'TH') header = true;
          cells.push(inlineRuns(cell, { ...next, indent: 0, bold: cell.tagName === 'TH' }));
          for (let s = 1; s < Number(cell.getAttribute('colspan') || 1); s++) cells.push([]);
        }
        rows.push(cells);
      }
      blocks.push({ type: 'table', rows, header });
      return;
    }
    if (BLOCKS.has(tag) || tag === 'LI') {
      flush(ctx);
      children(next);
      flush(next);
      if (/page-break-after\s*:\s*always/i.test(style)) blocks.push({ type: 'pagebreak' });
      return;
    }
    children(next);
  };

  function inlineRuns(el: Element, ctx: Context): Run[] {
    const saved = runs;
    runs = [];
    el.childNodes.forEach((n) => visit(n, ctx, true));
    const result = runs;
    runs = saved;
    return result;
  }

  dom.body.childNodes.forEach((n) => visit(n, { indent: 0 }, false));
  flush({ indent: 0 });
  return blocks;
}
