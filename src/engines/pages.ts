import { PDFDocument, PDFHexString, PDFName, degrees, rgb } from 'pdf-lib';
import type { Engine, Output } from '../lib/types';
import { baseName, pdfOutput } from '../lib/files';
import { loadPdf, PAGE_SIZES, parsePageRanges, pickPages } from '../lib/pdf';

const turn = (current: number, extra: number) => degrees((((current + extra) % 360) + 360) % 360);

/** Adds one top-level bookmark per entry, each opening its page at the top. */
function addOutline(doc: PDFDocument, entries: { title: string; page: number }[]) {
  if (!entries.length) return;
  const ctx = doc.context;
  const root = ctx.nextRef();
  const refs = entries.map(() => ctx.nextRef());
  entries.forEach((entry, i) => {
    const item: Record<string, any> = {
      Title: PDFHexString.fromText(entry.title),
      Parent: root,
      Dest: [doc.getPage(entry.page).ref, PDFName.of('Fit')],
    };
    if (i > 0) item.Prev = refs[i - 1];
    if (i < refs.length - 1) item.Next = refs[i + 1];
    ctx.assign(refs[i], ctx.obj(item));
  });
  ctx.assign(root, ctx.obj({ Type: 'Outlines', First: refs[0], Last: refs[refs.length - 1], Count: refs.length }));
  doc.catalog.set(PDFName.of('Outlines'), root);
  doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
}

export const merge: Engine = async ({ files, options, progress }) => {
  const out = await PDFDocument.create();
  const lost = new Set<string>();
  const starts: { title: string; page: number }[] = [];
  for (const [i, item] of files.entries()) {
    progress((i / files.length) * 90, `Adding ${item.name}`);
    const src = await loadPdf(item.file);
    if (src.catalog.has(PDFName.of('AcroForm'))) lost.add('Form fields still show what was typed, but can no longer be edited.');
    if (src.catalog.has(PDFName.of('Outlines'))) lost.add('Bookmarks inside the original files are not carried over.');
    const pages = await out.copyPages(src, src.getPageIndices());
    if (pages.length) starts.push({ title: item.name.replace(/\.pdf$/i, ''), page: out.getPageCount() });
    for (const page of pages) {
      if (item.rotation) page.setRotation(turn(page.getRotation().angle, item.rotation));
      out.addPage(page);
    }
    // Pad odd-length documents so each file starts on a fresh sheet when printed duplex.
    if (options.padToEven && pages.length % 2 === 1 && i < files.length - 1) {
      const { width, height } = pages[pages.length - 1].getSize();
      out.addPage([width, height]);
    }
  }
  if (options.bookmarks) addOutline(out, starts);
  return {
    outputs: [pdfOutput(await out.save(), 'merged.pdf')],
    note: lost.size ? [...lost].join(' ') : undefined,
    stats: [
      { label: 'Files merged', value: String(files.length) },
      { label: 'Total pages', value: String(out.getPageCount()) },
    ],
  };
};

/** Takes one page from each document in turn, e.g. to combine front and back scans. */
export const interleave: Engine = async ({ files, options, progress }) => {
  const out = await PDFDocument.create();
  const docs = [];
  for (const f of files) docs.push(await loadPdf(f.file));
  const queues = docs.map((d, i) => {
    const idx = d.getPageIndices();
    return options.reverseSecond && i === 1 ? idx.reverse() : idx;
  });
  const copied = [];
  for (const [i, d] of docs.entries()) copied.push(await out.copyPages(d, queues[i]));
  const step = Math.max(1, Number(options.step) || 1);
  const longest = Math.max(...copied.map((c) => c.length));
  for (let at = 0; at < longest; at += step) {
    progress((at / longest) * 90, 'Interleaving pages');
    for (const pages of copied) pages.slice(at, at + step).forEach((p) => out.addPage(p));
  }
  return { outputs: [pdfOutput(await out.save(), 'mixed.pdf')] };
};

export const split: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const src = await loadPdf(item.file);
  const total = src.getPageCount();
  const name = baseName(item.name);
  let groups: number[][] = [];

  if (options.mode === 'every') {
    const n = Math.max(1, Math.floor(Number(options.every) || 1));
    for (let i = 0; i < total; i += n) {
      groups.push(src.getPageIndices().slice(i, i + n));
    }
  } else if (options.mode === 'size') {
    const limit = Math.max(0.1, Number(options.maxMb) || 5) * 1024 * 1024;
    let start = 0;
    while (start < total) {
      // Binary search for the longest run of pages that fits the limit.
      let lo = start + 1;
      let hi = total;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        const bytes = await pickPages(src, src.getPageIndices().slice(start, mid));
        if (bytes.length <= limit) lo = mid;
        else hi = mid - 1;
        progress((start / total) * 90, `Measuring part ${groups.length + 1}`);
      }
      groups.push(src.getPageIndices().slice(start, lo));
      start = lo;
    }
  } else {
    groups = String(options.ranges)
      .split(/[,;]/)
      .filter((r) => r.trim())
      .map((r) => parsePageRanges(r, total))
      .filter((g) => g.length);
    if (options.mergeRanges && groups.length) groups = [[...new Set(groups.flat())]];
  }
  if (!groups.length) throw new Error(`No pages matched. This document has ${total} pages.`);

  const outputs: Output[] = [];
  for (const [i, g] of groups.entries()) {
    progress((i / groups.length) * 95, `Writing part ${i + 1} of ${groups.length}`);
    const label = g.length === 1 ? `page_${g[0] + 1}` : `pages_${g[0] + 1}-${g[g.length - 1] + 1}`;
    outputs.push(pdfOutput(await pickPages(src, g), `${name}_${label}.pdf`));
  }
  const oversize =
    options.mode === 'size' && outputs.some((o) => o.blob.size > (Number(options.maxMb) || 5) * 1024 * 1024);
  return {
    outputs,
    note: oversize ? 'Some single pages are larger than the size limit and could not be split further.' : undefined,
    stats: [{ label: 'Parts', value: String(outputs.length) }],
  };
};

export interface PagePlan {
  /** Index into the file list, or -1 for a blank page. */
  file: number;
  page: number;
  rotation: number;
}

export const organize: Engine = async ({ files, data, progress }) => {
  const plan = (data?.pages ?? []) as PagePlan[];
  if (!plan.length) throw new Error('Keep at least one page.');
  const out = await PDFDocument.create();
  const docs = [];
  for (const f of files) docs.push(await loadPdf(f.file));

  // Copy per source document in one pass so shared fonts and images are stored once.
  const copies = new Map<string, any[]>();
  for (const [d, doc] of docs.entries()) {
    const wanted = plan.filter((p) => p.file === d).map((p) => p.page);
    if (!wanted.length) continue;
    const pages = await out.copyPages(doc, wanted);
    wanted.forEach((page, i) => {
      const key = `${d}:${page}`;
      copies.set(key, [...(copies.get(key) ?? []), pages[i]]);
    });
  }
  let previous: [number, number] = PAGE_SIZES.a4;
  for (const [i, p] of plan.entries()) {
    progress((i / plan.length) * 90, `Placing page ${i + 1}`);
    if (p.file < 0) {
      const blank = out.addPage(previous);
      blank.setRotation(turn(0, p.rotation));
      continue;
    }
    const page = copies.get(`${p.file}:${p.page}`)!.shift();
    if (p.rotation) page.setRotation(turn(page.getRotation().angle, p.rotation));
    out.addPage(page);
    previous = [page.getWidth(), page.getHeight()];
  }
  return {
    outputs: [pdfOutput(await out.save(), `${baseName(files[0].name)}_organized.pdf`)],
    stats: [{ label: 'Pages', value: String(out.getPageCount()) }],
  };
};

export const rotate: Engine = async ({ files, options }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const angle = Number(options.angle) + item.rotation;
  const targets = parsePageRanges(options.pages || 'all', doc.getPageCount());
  if (!targets.length) throw new Error('No pages matched your selection.');
  for (const i of targets) {
    const page = doc.getPage(i);
    page.setRotation(turn(page.getRotation().angle, angle));
  }
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_rotated.pdf`)] };
};

export const removePages: Engine = async ({ files, options }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const drop = new Set(parsePageRanges(options.pages, doc.getPageCount()));
  if (!drop.size) throw new Error('Select at least one page to remove.');
  const keep = doc.getPageIndices().filter((i) => !drop.has(i));
  if (!keep.length) throw new Error('You cannot remove every page.');
  return {
    outputs: [pdfOutput(await pickPages(doc, keep), `${baseName(item.name)}_trimmed.pdf`)],
    stats: [
      { label: 'Removed', value: String(drop.size) },
      { label: 'Remaining', value: String(keep.length) },
    ],
  };
};

export const extractPages: Engine = async ({ files, options }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const picked = parsePageRanges(options.pages, doc.getPageCount());
  if (!picked.length) throw new Error('Select at least one page.');
  const name = baseName(item.name);
  if (options.separate) {
    const outputs: Output[] = [];
    for (const i of picked) outputs.push(pdfOutput(await pickPages(doc, [i]), `${name}_page_${i + 1}.pdf`));
    return { outputs };
  }
  return { outputs: [pdfOutput(await pickPages(doc, picked), `${name}_extracted.pdf`)] };
};

export const reverse: Engine = async ({ files }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  return {
    outputs: [pdfOutput(await pickPages(doc, doc.getPageIndices().reverse()), `${baseName(item.name)}_reversed.pdf`)],
  };
};

export const crop: Engine = async ({ files, options }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const targets = parsePageRanges(options.pages || 'all', doc.getPageCount());
  if (!targets.length) throw new Error('No pages matched your selection.');
  for (const i of targets) {
    const page = doc.getPage(i);
    const box = page.getCropBox();
    const angle = ((page.getRotation().angle % 360) + 360) % 360;
    // Margins are chosen on the page as displayed; map them back through the rotation.
    const sides = [options.top, options.right, options.bottom, options.left].map(Number);
    const shift = angle / 90;
    const [top, right, bottom, left] = [0, 1, 2, 3].map((k) => sides[(k + shift) % 4]);
    const w = (v: number) => (options.unit === 'pt' ? v : (box.width * v) / 100);
    const h = (v: number) => (options.unit === 'pt' ? v : (box.height * v) / 100);
    const width = box.width - w(left) - w(right);
    const height = box.height - h(top) - h(bottom);
    if (width < 10 || height < 10) throw new Error('These margins remove the whole page. Use smaller values.');
    page.setCropBox(box.x + w(left), box.y + h(bottom), width, height);
  }
  return {
    outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_cropped.pdf`)],
    note: 'Cropping hides the margins; the hidden content stays inside the file. Use Redact to delete content.',
  };
};

/** Draws each source page, respecting its rotation, centred inside a box on the sheet. */
async function placePages(
  out: PDFDocument,
  source: PDFDocument,
  place: (i: number, w: number, h: number) => { page: any; x: number; y: number; w: number; h: number; border?: boolean }
) {
  for (const [i, src] of source.getPages().entries()) {
    const box = src.getCropBox();
    const angle = ((src.getRotation().angle % 360) + 360) % 360;
    const sideways = angle % 180 !== 0;
    const viewW = sideways ? box.height : box.width;
    const viewH = sideways ? box.width : box.height;
    const slot = place(i, viewW, viewH);
    if (!src.node.Contents()) continue;
    const embedded = await out.embedPage(src, {
      left: box.x,
      bottom: box.y,
      right: box.x + box.width,
      top: box.y + box.height,
    });
    const scale = Math.min(slot.w / viewW, slot.h / viewH);
    const dw = viewW * scale;
    const dh = viewH * scale;
    const x = slot.x + (slot.w - dw) / 2;
    const y = slot.y + (slot.h - dh) / 2;
    // A /Rotate of 90 means clockwise, so draw rotated by -angle and shift back into the box.
    const origin = { 0: [x, y], 90: [x, y + dh], 180: [x + dw, y + dh], 270: [x + dw, y] }[angle as 0 | 90 | 180 | 270] ?? [x, y];
    slot.page.drawPage(embedded, {
      x: origin[0],
      y: origin[1],
      xScale: scale,
      yScale: scale,
      rotate: degrees(-angle),
    });
    if (slot.border) {
      slot.page.drawRectangle({ x, y, width: dw, height: dh, borderColor: rgb(0.75, 0.77, 0.8), borderWidth: 0.6 });
    }
  }
}

export const nup: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const src = await loadPdf(item.file);
  const out = await PDFDocument.create();
  const per = Number(options.perSheet);
  const grid: Record<number, [number, number, boolean]> = {
    2: [2, 1, true],
    4: [2, 2, false],
    6: [3, 2, true],
    9: [3, 3, false],
    16: [4, 4, false],
  };
  const [cols, rows, landscape] = grid[per] ?? grid[4];
  const wide = options.orientation === 'auto' ? landscape : options.orientation === 'landscape';
  const [a, b] = PAGE_SIZES[options.paper] ?? PAGE_SIZES.a4;
  const [sw, sh] = wide ? [b, a] : [a, b];
  const gap = Number(options.gap);
  const cw = (sw - gap * (cols + 1)) / cols;
  const ch = (sh - gap * (rows + 1)) / rows;
  const sheets = Array.from({ length: Math.ceil(src.getPageCount() / per) }, () => out.addPage([sw, sh]));
  progress(20, 'Laying out sheets');
  await placePages(out, src, (i) => {
    const slot = i % per;
    return {
      page: sheets[Math.floor(i / per)],
      x: gap + (slot % cols) * (cw + gap),
      y: sh - (Math.floor(slot / cols) + 1) * (ch + gap),
      w: cw,
      h: ch,
      border: options.borders,
    };
  });
  return {
    outputs: [pdfOutput(await out.save(), `${baseName(item.name)}_${per}-up.pdf`)],
    stats: [{ label: 'Sheets', value: String(sheets.length) }],
  };
};

export const resize: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const src = await loadPdf(item.file);
  const out = await PDFDocument.create();
  const [a, b] = PAGE_SIZES[options.paper] ?? PAGE_SIZES.a4;
  const margin = Number(options.margin);
  const sheets: any[] = [];
  progress(30, 'Resizing pages');
  await placePages(out, src, (i, w, h) => {
    const wide = options.orientation === 'auto' ? w > h : options.orientation === 'landscape';
    const [pw, ph] = wide ? [b, a] : [a, b];
    sheets[i] = out.addPage([pw, ph]);
    return { page: sheets[i], x: margin, y: margin, w: pw - margin * 2, h: ph - margin * 2 };
  });
  return { outputs: [pdfOutput(await out.save(), `${baseName(item.name)}_${options.paper}.pdf`)] };
};
