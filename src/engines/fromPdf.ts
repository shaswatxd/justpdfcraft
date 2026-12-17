import type { Engine, Output, RunContext } from '../lib/types';
import { baseName, textOutput } from '../lib/files';
import { canvasToBlob, canvasToBytes, releaseCanvas } from '../lib/canvas';
import { OPS, openPdf, PdfDoc, renderPage } from '../lib/pdfjs';
import { parsePageRanges } from '../lib/pdf';
import { bodyFontSize, Line, pageLines, toParagraphs } from '../lib/textLines';

const NO_TEXT = 'No selectable text was found. This looks like a scan: run "OCR PDF" first.';

async function withPdf<T>(file: Blob, work: (doc: PdfDoc) => Promise<T>): Promise<T> {
  const { doc, close } = await openPdf(file);
  try {
    return await work(doc);
  } finally {
    await close();
  }
}

async function readAll(doc: PdfDoc, progress: RunContext['progress']) {
  const pages: { lines: Line[]; width: number; height: number }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    progress((i / doc.numPages) * 70, `Reading page ${i} of ${doc.numPages}`);
    pages.push(await pageLines(doc, i));
  }
  return pages;
}

export const pdfToImages: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  return withPdf(item.file, async (doc) => {
    const targets = parsePageRanges(options.pages || 'all', doc.numPages);
    if (!targets.length) throw new Error('No pages matched your selection.');
    const mime = `image/${options.format}`;
    const ext = options.format === 'jpeg' ? 'jpg' : options.format;
    const outputs: Output[] = [];
    for (const [n, i] of targets.entries()) {
      progress((n / targets.length) * 95, `Rendering page ${i + 1}`);
      const canvas = await renderPage(doc, i + 1, { scale: Number(options.dpi) / 72 });
      const blob = await canvasToBlob(canvas, mime, Number(options.quality) / 100);
      releaseCanvas(canvas);
      // Browsers without a WebP encoder quietly return PNG; name the file for what it is.
      const actual = blob.type === mime ? ext : blob.type === 'image/png' ? 'png' : ext;
      outputs.push({ name: `${baseName(item.name)}_page_${String(i + 1).padStart(3, '0')}.${actual}`, blob });
    }
    return { outputs, stats: [{ label: 'Images', value: String(outputs.length) }] };
  });
};

export const pdfToWord: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const docx = await import('docx');
  const twip = (pt: number) => Math.round(pt * 20);

  return withPdf(item.file, async (doc) => {
    const sections: any[] = [];
    if (options.mode === 'layout') {
      for (let i = 1; i <= doc.numPages; i++) {
        progress((i / doc.numPages) * 85, `Capturing page ${i}`);
        const size = (await doc.getPage(i)).getViewport({ scale: 1 });
        const canvas = await renderPage(doc, i, { scale: 2 });
        const data = await canvasToBytes(canvas, 'image/jpeg', 0.9);
        releaseCanvas(canvas);
        // docx image sizes are CSS pixels (96 dpi).
        const px = (pt: number) => Math.floor((pt * 96) / 72) - 2;
        sections.push({
          properties: { page: { size: { width: twip(size.width), height: twip(size.height) }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
          children: [
            new docx.Paragraph({
              children: [new docx.ImageRun({ type: 'jpg', data, transformation: { width: px(size.width), height: px(size.height) } })],
            }),
          ],
        });
      }
    } else {
      const pages = await readAll(doc, progress);
      const all = pages.flatMap((p) => p.lines);
      if (!all.length) throw new Error(NO_TEXT);
      const body = bodyFontSize(all);
      const headings = [docx.HeadingLevel.HEADING_1, docx.HeadingLevel.HEADING_2, docx.HeadingLevel.HEADING_3];
      const children: any[] = [];
      for (const [n, page] of pages.entries()) {
        for (const [k, p] of toParagraphs(page.lines, page.width, body).entries()) {
          const text = p.bullet ? p.text.replace(/^[•●▪◦‣\-–*]\s+/, '') : p.text;
          const dot = p.bullet && text !== p.text;
          children.push(
            new docx.Paragraph({
              heading: p.heading ? headings[p.heading - 1] : undefined,
              bullet: dot ? { level: 0 } : undefined,
              alignment: p.align === 'center' ? docx.AlignmentType.CENTER : undefined,
              pageBreakBefore: n > 0 && k === 0,
              spacing: { after: 120 },
              children: [new docx.TextRun({ text, size: Math.round(p.size * 2) })],
            })
          );
        }
      }
      const first = pages[0];
      sections.push({
        properties: { page: { size: { width: twip(Math.min(first.width, first.height)), height: twip(Math.max(first.width, first.height)), orientation: first.width > first.height ? docx.PageOrientation.LANDSCAPE : docx.PageOrientation.PORTRAIT } } },
        children,
      });
    }
    progress(92, 'Writing Word document');
    const blob = await docx.Packer.toBlob(new docx.Document({ sections }));
    return {
      outputs: [{ name: `${baseName(item.name)}.docx`, blob }],
      note:
        options.mode === 'layout'
          ? 'Each page is placed as a picture: it looks identical but the text is not editable.'
          : 'Text, headings and lists are editable. Complex layouts, tables and images are not reproduced.',
    };
  });
};

export const pdfToExcel: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const XLSX = await import('xlsx');
  return withPdf(item.file, async (doc) => {
    const pages = await readAll(doc, progress);
    if (!pages.some((p) => p.lines.length)) throw new Error(NO_TEXT);

    const toRows = (lines: Line[]) => {
      // Cluster segment start positions into shared column anchors.
      const starts = lines.filter((l) => l.segments.length > 1).flatMap((l) => l.segments.map((s) => s.x)).sort((a, b) => a - b);
      const anchors: number[] = [];
      for (const x of starts) {
        if (!anchors.length || x - anchors[anchors.length - 1] > 18) anchors.push(x);
      }
      if (!anchors.length) anchors.push(0);
      return lines.map((line) => {
        const row: (string | number)[] = [];
        for (const seg of line.segments) {
          let col = 0;
          for (let c = 0; c < anchors.length; c++) if (seg.x >= anchors[c] - 9) col = c;
          while (row[col] !== undefined) col++;
          // Commas count only as thousands separators ("1,234.5"); "12,5" or "1.234,56" stay text.
          const plain = /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(seg.text);
          const grouped = /^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(seg.text);
          const numeric = seg.text.replace(/,/g, '');
          const isNumber = options.numbers && (plain || grouped);
          row[col] = isNumber ? Number(numeric) : seg.text;
        }
        return Array.from(row, (v) => v ?? '');
      });
    };

    const book = XLSX.utils.book_new();
    const append = (rows: (string | number)[][], name: string) => {
      const sheet = XLSX.utils.aoa_to_sheet(rows);
      const cols = Math.max(1, ...rows.map((r) => r.length));
      sheet['!cols'] = Array.from({ length: cols }, (_, c) => ({
        wch: Math.min(48, Math.max(8, ...rows.slice(0, 500).map((r) => String(r[c] ?? '').length))),
      }));
      XLSX.utils.book_append_sheet(book, sheet, name);
    };
    if (options.sheets === 'single') {
      append(pages.flatMap((p) => toRows(p.lines)), 'Data');
    } else {
      pages.forEach((p, i) => append(toRows(p.lines), `Page ${i + 1}`));
    }
    progress(90, 'Writing spreadsheet');
    const ext = options.format as 'xlsx' | 'csv';
    if (ext === 'csv') {
      const csv = book.SheetNames.map((n) => XLSX.utils.sheet_to_csv(book.Sheets[n])).join('\n');
      return { outputs: [textOutput('﻿' + csv, `${baseName(item.name)}.csv`, 'text/csv')] };
    }
    const bytes = XLSX.write(book, { bookType: 'xlsx', type: 'array' });
    return {
      outputs: [
        {
          name: `${baseName(item.name)}.xlsx`,
          blob: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
        },
      ],
      note: 'Columns are detected from text positions. Check merged or multi-line cells.',
    };
  });
};

export const pdfToPowerPoint: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const { default: PptxGenJS } = await import('pptxgenjs');
  return withPdf(item.file, async (doc) => {
    const deck = new PptxGenJS();
    const first = (await doc.getPage(1)).getViewport({ scale: 1 });
    const W = first.width / 72;
    const H = first.height / 72;
    // PowerPoint limits slides to 56 inches.
    const k = Math.min(1, 56 / Math.max(W, H));
    deck.defineLayout({ name: 'SOURCE', width: W * k, height: H * k });
    deck.layout = 'SOURCE';
    for (let i = 1; i <= doc.numPages; i++) {
      progress((i / doc.numPages) * 85, `Building slide ${i} of ${doc.numPages}`);
      const slide = deck.addSlide();
      const { lines, width, height } = await pageLines(doc, i);
      const fit = Math.min((W * k) / (width / 72), (H * k) / (height / 72));
      const offX = (W * k - (width / 72) * fit) / 2;
      const offY = (H * k - (height / 72) * fit) / 2;
      if (options.mode === 'text') {
        for (const line of lines) {
          for (const seg of line.segments) {
            slide.addText(seg.text, {
              x: offX + (seg.x / 72) * fit,
              y: offY + ((line.y - line.size) / 72) * fit,
              w: Math.min(W * k, (seg.width / 72) * fit * 1.12 + 0.12),
              h: ((line.size * 1.3) / 72) * fit,
              fontSize: Math.max(4, Math.round(line.size * fit * 2) / 2),
              margin: 0,
              valign: 'top',
              color: '111111',
            });
          }
        }
      } else {
        const canvas = await renderPage(doc, i, { scale: 2 });
        const data = canvas.toDataURL('image/jpeg', 0.9);
        releaseCanvas(canvas);
        slide.addImage({ data, x: offX, y: offY, w: (width / 72) * fit, h: (height / 72) * fit });
        const notes = lines.map((l) => l.text).join('\n');
        if (notes) slide.addNotes(notes);
      }
    }
    progress(92, 'Writing presentation');
    const blob = (await deck.write({ outputType: 'blob' })) as Blob;
    return {
      outputs: [{ name: `${baseName(item.name)}.pptx`, blob }],
      note:
        options.mode === 'text'
          ? 'Slides contain editable text boxes. Pictures and graphics are not included.'
          : 'Each slide looks exactly like the page. Page text is added to the speaker notes.',
    };
  });
};

export const pdfToText: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  return withPdf(item.file, async (doc) => {
    const pages = await readAll(doc, progress);
    if (!pages.some((p) => p.lines.length)) throw new Error(NO_TEXT);
    const text = pages
      .map((p, i) => {
        const body = p.lines.map((l) => l.text).join('\n');
        return options.markers ? `--- Page ${i + 1} ---\n${body}` : body;
      })
      .join('\n\n');
    return {
      outputs: [textOutput(text, `${baseName(item.name)}.txt`)],
      stats: [{ label: 'Words', value: String(text.split(/\s+/).filter(Boolean).length) }],
    };
  });
};

export const pdfToMarkdown: Engine = async ({ files, progress }) => {
  const [item] = files;
  return withPdf(item.file, async (doc) => {
    const pages = await readAll(doc, progress);
    const all = pages.flatMap((p) => p.lines);
    if (!all.length) throw new Error(NO_TEXT);
    const body = bodyFontSize(all);
    const md = pages
      .map((p) =>
        toParagraphs(p.lines, p.width, body)
          .map((para) => {
            if (para.heading) return `${'#'.repeat(para.heading)} ${para.text}`;
            if (para.bullet) return para.text.replace(/^[•●▪◦‣–*]\s+/, '- ').replace(/^(\d+)\)\s+/, '$1. ');
            return para.text;
          })
          .join('\n\n')
      )
      .join('\n\n');
    return { outputs: [textOutput(md, `${baseName(item.name)}.md`, 'text/markdown')] };
  });
};

export const extractImages: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const minSide = Number(options.minSize);
  return withPdf(item.file, async (doc) => {
    const outputs: Output[] = [];
    const seen = new Set<string>();
    for (let i = 1; i <= doc.numPages; i++) {
      progress((i / doc.numPages) * 95, `Searching page ${i}`);
      const page = await doc.getPage(i);
      const ops = await page.getOperatorList();
      for (const [k, fn] of ops.fnArray.entries()) {
        if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject) continue;
        const arg = ops.argsArray[k][0];
        let image: any = arg;
        if (typeof arg === 'string') {
          if (seen.has(arg)) continue;
          seen.add(arg);
          const store = arg.startsWith('g_') ? page.commonObjs : page.objs;
          // Give up on an image that never finishes decoding instead of hanging the tool.
          image = await Promise.race([
            new Promise((resolve) => store.get(arg, resolve)),
            new Promise((resolve) => setTimeout(() => resolve(null), 15_000)),
          ]);
        }
        if (!image || image.width < minSide || image.height < minSide) continue;
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d')!;
        if (image.bitmap) ctx.drawImage(image.bitmap, 0, 0);
        else if (image.data) {
          const rgba = new Uint8ClampedArray(image.width * image.height * 4);
          const src = image.data as Uint8Array;
          if (image.kind === 1) {
            const stride = (image.width + 7) >> 3;
            for (let y = 0; y < image.height; y++) {
              for (let x = 0; x < image.width; x++) {
                const v = src[y * stride + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0;
                rgba.set([v, v, v, 255], (y * image.width + x) * 4);
              }
            }
          } else {
            const n = image.kind === 3 ? 4 : 3;
            for (let p = 0; p < image.width * image.height; p++) {
              rgba[p * 4] = src[p * n];
              rgba[p * 4 + 1] = src[p * n + 1];
              rgba[p * 4 + 2] = src[p * n + 2];
              rgba[p * 4 + 3] = n === 4 ? src[p * n + 3] : 255;
            }
          }
          ctx.putImageData(new ImageData(rgba, image.width, image.height), 0, 0);
        } else continue;
        outputs.push({
          name: `${baseName(item.name)}_p${i}_img${outputs.length + 1}.png`,
          blob: await canvasToBlob(canvas, 'image/png'),
        });
        releaseCanvas(canvas);
      }
      page.cleanup();
    }
    if (!outputs.length) throw new Error('No embedded images of that size were found.');
    return { outputs, stats: [{ label: 'Images found', value: String(outputs.length) }] };
  });
};
