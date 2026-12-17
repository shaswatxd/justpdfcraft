import { PDFDocument, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import type { Engine } from '../lib/types';
import { baseName, extension, pdfOutput } from '../lib/files';
import { canvasToBytes, imageToCanvas, releaseCanvas } from '../lib/canvas';
import { color, PAGE_SIZES } from '../lib/pdf';
import { Block, htmlToBlocks, renderBlocks } from '../lib/docLayout';
import { createTextKit } from '../lib/textkit';

export const imagesToPdf: Engine = async ({ files, options, progress }) => {
  const doc = await PDFDocument.create();
  const margin = { none: 0, small: 24, large: 48 }[options.margin as string] ?? 0;
  const quality = { original: 0.95, balanced: 0.82, small: 0.6 }[options.quality as string] ?? 0.82;
  for (const [i, item] of files.entries()) {
    progress((i / files.length) * 90, `Adding ${item.name}`);
    const type = item.file.type || `image/${extension(item.name)}`;
    let bytes: Uint8Array | null = null;
    let png = type === 'image/png';
    // Pass JPEG and PNG through untouched when possible, to avoid any quality loss.
    const untouched = options.quality === 'original' && !item.rotation && (png || /jpe?g/.test(type));
    if (untouched && !(await hasExifRotation(item.file))) {
      bytes = new Uint8Array(await item.file.arrayBuffer());
    } else {
      let canvas = await imageToCanvas(item.file);
      if (item.rotation) canvas = rotateCanvas(canvas, item.rotation);
      png = png && options.quality === 'original';
      if (!png) flattenOnWhite(canvas);
      bytes = await canvasToBytes(canvas, png ? 'image/png' : 'image/jpeg', quality);
      releaseCanvas(canvas);
    }
    await addImagePage(doc, bytes, png, options, margin);
  }
  const name = files.length === 1 ? baseName(files[0].name) : 'images';
  return {
    outputs: [pdfOutput(await doc.save(), `${name}.pdf`)],
    stats: [{ label: 'Pages', value: String(files.length) }],
  };
};

async function addImagePage(doc: PDFDocument, bytes: Uint8Array, png: boolean, options: Record<string, any>, margin: number) {
  const image = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  let pw: number;
  let ph: number;
  if (options.pageSize === 'fit') {
    // Treat image pixels as 96 dpi.
    pw = image.width * 0.75 + margin * 2;
    ph = image.height * 0.75 + margin * 2;
  } else {
    const [a, b] = PAGE_SIZES[options.pageSize] ?? PAGE_SIZES.a4;
    const wide = options.orientation === 'auto' ? image.width > image.height : options.orientation === 'landscape';
    [pw, ph] = wide ? [b, a] : [a, b];
  }
  const scale = Math.min((pw - margin * 2) / image.width, (ph - margin * 2) / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  doc.addPage([pw, ph]).drawImage(image, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
}

/** Image to PDF for page photos: straightens, trims the background and cleans up the paper. */
export const scanToPdf: Engine = async ({ files, options, progress }) => {
  const { planScan, toGray, whitenLevels, adaptiveThreshold } = await import('../lib/scanFix');
  const doc = await PDFDocument.create();
  const margin = { none: 0, small: 24, large: 48 }[options.margin as string] ?? 0;
  const quality = { original: 0.95, balanced: 0.82, small: 0.6 }[options.quality as string] ?? 0.82;
  const look = String(options.look ?? 'color');
  let straightened = 0;
  let cropped = 0;
  for (const [i, item] of files.entries()) {
    progress((i / files.length) * 90, `Cleaning up ${item.name}`);
    let canvas = await imageToCanvas(item.file);
    if (item.rotation) canvas = rotateCanvas(canvas, item.rotation);
    flattenOnWhite(canvas);

    if (options.straighten || options.autoCrop) {
      const small = shrink(canvas, 700);
      const pixels = small.getContext('2d')!.getImageData(0, 0, small.width, small.height);
      const gray = toGray(pixels.data, small.width, small.height);
      releaseCanvas(small);
      const plan = planScan(gray, { straighten: !!options.straighten, crop: !!options.autoCrop });
      if (plan.angle) {
        canvas = turnCanvas(canvas, plan.angle, borderColor(pixels));
        straightened++;
      }
      if (plan.crop) {
        canvas = cropCanvas(canvas, plan.crop);
        cropped++;
      }
    }

    let png = false;
    if (look !== 'color') {
      // About 300 dpi on A4 is plenty for a page and keeps memory in check on phones.
      if (Math.max(canvas.width, canvas.height) > 3200) {
        const smaller = shrink(canvas, 3200);
        releaseCanvas(canvas);
        canvas = smaller;
      }
      const ctx = canvas.getContext('2d')!;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const gray = toGray(pixels.data, canvas.width, canvas.height);
      const levels = look === 'bw' ? adaptiveThreshold(gray) : whitenLevels(gray);
      for (let p = 0, q = 0; p < levels.length; p++, q += 4) {
        pixels.data[q] = pixels.data[q + 1] = pixels.data[q + 2] = levels[p];
      }
      ctx.putImageData(pixels, 0, 0);
      png = look === 'bw';
    }
    const bytes = await canvasToBytes(canvas, png ? 'image/png' : 'image/jpeg', quality);
    releaseCanvas(canvas);
    await addImagePage(doc, bytes, png, options, margin);
  }
  const name = files.length === 1 ? baseName(files[0].name) : 'scan';
  const stats = [{ label: 'Pages', value: String(files.length) }];
  if (options.straighten) stats.push({ label: 'Straightened', value: String(straightened) });
  if (options.autoCrop) stats.push({ label: 'Trimmed', value: String(cropped) });
  return {
    outputs: [pdfOutput(await doc.save(), `${name}.pdf`)],
    stats,
    note:
      (options.straighten || options.autoCrop) && !straightened && !cropped
        ? 'The photos already looked straight and trimmed, so they were kept as they are.'
        : undefined,
  };
};

function shrink(source: HTMLCanvasElement, longest: number): HTMLCanvasElement {
  const scale = Math.min(1, longest / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function borderColor(pixels: ImageData): string {
  const { data, width, height } = pixels;
  const sum = [0, 0, 0];
  let n = 0;
  const add = (x: number, y: number) => {
    const p = (y * width + x) * 4;
    sum[0] += data[p];
    sum[1] += data[p + 1];
    sum[2] += data[p + 2];
    n++;
  };
  for (let x = 0; x < width; x++) {
    add(x, 0);
    add(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    add(0, y);
    add(width - 1, y);
  }
  return `rgb(${sum.map((v) => Math.round(v / n)).join(',')})`;
}

/** Turns clockwise by `angle` degrees, keeping the canvas size, so crop fractions still line up. */
function turnCanvas(source: HTMLCanvasElement, angle: number, fill: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  releaseCanvas(source);
  return canvas;
}

function cropCanvas(source: HTMLCanvasElement, box: { x: number; y: number; width: number; height: number }): HTMLCanvasElement {
  const sx = Math.round(box.x * source.width);
  const sy = Math.round(box.y * source.height);
  const sw = Math.max(1, Math.round(box.width * source.width));
  const sh = Math.max(1, Math.round(box.height * source.height));
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  canvas.getContext('2d')!.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  releaseCanvas(source);
  return canvas;
}

async function hasExifRotation(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 131072).arrayBuffer());
  if (head[0] !== 0xff || head[1] !== 0xd8) return false;
  // Orientation tag 0x0112 in either byte order with a value other than 1.
  for (let i = 0; i < head.length - 12; i++) {
    if (head[i] === 0x01 && head[i + 1] === 0x12 && head[i + 2] === 0 && head[i + 3] === 3) return head[i + 9] > 1;
    if (head[i] === 0x12 && head[i + 1] === 0x01 && head[i + 2] === 3 && head[i + 3] === 0) return head[i + 8] > 1;
  }
  return false;
}

function rotateCanvas(source: HTMLCanvasElement, angle: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const sideways = angle % 180 !== 0;
  canvas.width = sideways ? source.height : source.width;
  canvas.height = sideways ? source.width : source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  releaseCanvas(source);
  return canvas;
}

function flattenOnWhite(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'source-over';
}

const layoutFrom = (o: any) => ({
  paper: o.paper,
  orientation: o.orientation,
  margin: Number(o.margin),
  fontSize: Number(o.fontSize),
  family: o.family,
  pageNumbers: o.pageNumbers,
});

export const wordToPdf: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  if (extension(item.name) === 'doc') {
    throw new Error('Old .doc files are not supported. Open it in Word or Google Docs and save as .docx.');
  }
  progress(10, 'Reading document');
  const { default: mammoth } = await import('mammoth');
  let html: string;
  try {
    html = (await mammoth.convertToHtml({ arrayBuffer: await item.file.arrayBuffer() })).value;
  } catch {
    throw new Error('This does not look like a valid .docx file.');
  }
  const blocks = htmlToBlocks(html, Number(options.fontSize));
  const bytes = await renderBlocks(blocks, layoutFrom(options), progress);
  return {
    outputs: [pdfOutput(bytes, `${baseName(item.name)}.pdf`)],
    note: 'Text, headings, lists, tables and images are converted. Exact Word page layout may differ.',
  };
};

export const textToPdf: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const text = (await item.file.text()).replace(/\r\n?/g, '\n');
  const mono = options.family === 'mono';
  const blocks: Block[] = text.split('\n').map((line) => ({
    type: 'text',
    runs: line.trim() ? [{ text: line, mono }] : [],
    after: 0,
  }));
  const bytes = await renderBlocks(blocks, layoutFrom(options), progress);
  return { outputs: [pdfOutput(bytes, `${baseName(item.name)}.pdf`)] };
};

export const markdownToPdf: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  progress(10, 'Parsing Markdown');
  const { marked } = await import('marked');
  const html = await marked.parse(await item.file.text(), { gfm: true });
  const blocks = htmlToBlocks(html, Number(options.fontSize));
  const bytes = await renderBlocks(blocks, layoutFrom(options), progress);
  return { outputs: [pdfOutput(bytes, `${baseName(item.name)}.pdf`)] };
};

export const htmlToPdf: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  progress(10, 'Parsing HTML');
  const blocks = htmlToBlocks(await item.file.text(), Number(options.fontSize));
  if (!blocks.length) throw new Error('No visible content was found in this HTML.');
  const bytes = await renderBlocks(blocks, layoutFrom(options), progress);
  return {
    outputs: [pdfOutput(bytes, `${baseName(item.name)}.pdf`)],
    note: 'Document structure is converted. Advanced CSS and remote images are ignored for privacy.',
  };
};

export const excelToPdf: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  progress(10, 'Reading workbook');
  const XLSX = await import('xlsx');
  const ext = extension(item.name);
  const book =
    ext === 'csv'
      ? XLSX.read(await item.file.text(), { type: 'string', raw: true })
      : XLSX.read(await item.file.arrayBuffer(), { type: 'array' });
  const blocks: Block[] = [];
  let rowsTotal = 0;
  for (const name of book.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<any[]>(book.Sheets[name], {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    });
    // Trim columns that are empty in every row.
    let last = 0;
    for (const row of rows) {
      for (let c = row.length - 1; c >= last; c--) {
        if (String(row[c]).trim()) {
          last = c + 1;
          break;
        }
      }
    }
    if (!last) continue;
    if (blocks.length) blocks.push({ type: 'pagebreak' });
    if (book.SheetNames.length > 1) {
      blocks.push({ type: 'text', runs: [{ text: name, bold: true }], size: Number(options.fontSize) * 1.35, keepWithNext: true });
    }
    rowsTotal += rows.length;
    blocks.push({
      type: 'table',
      header: options.header,
      rows: rows.map((row) => Array.from({ length: last }, (_, c) => [{ text: String(row[c] ?? '') }])),
    });
  }
  if (!blocks.length) throw new Error('This workbook has no data.');
  const bytes = await renderBlocks(blocks, layoutFrom(options), progress);
  return {
    outputs: [pdfOutput(bytes, `${baseName(item.name)}.pdf`)],
    stats: [{ label: 'Rows', value: String(rowsTotal) }],
  };
};

const EMU = 12700;

export const powerpointToPdf: Engine = async ({ files, progress }) => {
  const [item] = files;
  if (extension(item.name) === 'ppt') {
    throw new Error('Old .ppt files are not supported. Save the presentation as .pptx first.');
  }
  progress(5, 'Opening presentation');
  const zip = await JSZip.loadAsync(await item.file.arrayBuffer()).catch(() => {
    throw new Error('This does not look like a valid .pptx file.');
  });
  const xml = async (path: string) => {
    const f = zip.file(path);
    return f ? new DOMParser().parseFromString(await f.async('text'), 'application/xml') : null;
  };
  const all = (node: Document | Element, name: string) => Array.from(node.getElementsByTagName(name));
  const relations = async (path: string) => {
    const dir = path.slice(0, path.lastIndexOf('/'));
    const rels = await xml(`${dir}/_rels/${path.slice(dir.length + 1)}.rels`);
    const map = new Map<string, { target: string; type: string }>();
    for (const r of rels ? all(rels, 'Relationship') : []) {
      const raw = r.getAttribute('Target') ?? '';
      const parts: string[] = [];
      for (const p of (raw.startsWith('/') ? raw.slice(1) : `${dir}/${raw}`).split('/')) {
        if (p === '..') parts.pop();
        else parts.push(p);
      }
      map.set(r.getAttribute('Id')!, { target: parts.join('/'), type: r.getAttribute('Type') ?? '' });
    }
    return map;
  };

  const presentation = await xml('ppt/presentation.xml');
  if (!presentation) throw new Error('This does not look like a valid .pptx file.');
  const size = all(presentation, 'p:sldSz')[0];
  const W = Number(size?.getAttribute('cx') ?? 9144000) / EMU;
  const H = Number(size?.getAttribute('cy') ?? 6858000) / EMU;
  const presRels = await relations('ppt/presentation.xml');
  const slidePaths = all(presentation, 'p:sldId')
    .map((s) => presRels.get(s.getAttribute('r:id')!)?.target)
    .filter(Boolean) as string[];

  const doc = await PDFDocument.create();
  const kit = await createTextKit(doc);

  const box = (shape: Element) => {
    const xfrm = all(shape, 'a:xfrm')[0] ?? all(shape, 'p:xfrm')[0];
    const off = xfrm && all(xfrm, 'a:off')[0];
    const ext = xfrm && all(xfrm, 'a:ext')[0];
    if (!off || !ext) return null;
    return {
      x: Number(off.getAttribute('x')) / EMU,
      y: Number(off.getAttribute('y')) / EMU,
      w: Number(ext.getAttribute('cx')) / EMU,
      h: Number(ext.getAttribute('cy')) / EMU,
    };
  };
  const placeholder = (shape: Element) => {
    const ph = all(shape, 'p:ph')[0];
    return ph ? { type: ph.getAttribute('type') ?? 'body', idx: ph.getAttribute('idx') } : null;
  };

  for (const [s, path] of slidePaths.entries()) {
    progress(10 + (s / slidePaths.length) * 85, `Rendering slide ${s + 1} of ${slidePaths.length}`);
    const slide = await xml(path);
    if (!slide) continue;
    const rels = await relations(path);
    const page = doc.addPage([W, H]);

    // Placeholders without a position inherit it from the layout, then the master.
    const parents: Document[] = [];
    const layoutPath = [...rels.values()].find((r) => r.type.endsWith('/slideLayout'))?.target;
    if (layoutPath) {
      const layout = await xml(layoutPath);
      if (layout) parents.push(layout);
      const masterPath = [...(await relations(layoutPath)).values()].find((r) => r.type.endsWith('/slideMaster'))?.target;
      const master = masterPath ? await xml(masterPath) : null;
      if (master) parents.push(master);
    }
    const inherited = (ph: { type: string; idx: string | null }) => {
      for (const parent of parents) {
        for (const shape of all(parent, 'p:sp')) {
          const other = placeholder(shape);
          if (!other) continue;
          const match = ph.idx ? other.idx === ph.idx : other.type.replace('ctrT', 't') === ph.type.replace('ctrT', 't');
          const b = match && box(shape);
          if (b) return b;
        }
      }
      return null;
    };

    const bg = all(slide, 'p:bg')[0]?.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val');
    if (bg) page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: color(bg) });

    const tree = all(slide, 'p:spTree')[0];
    if (!tree) continue;
    const shapes = Array.from(tree.getElementsByTagName('*')).filter((e) =>
      ['p:sp', 'p:pic', 'p:graphicFrame'].includes(e.tagName)
    );
    let fallbackTop = 40;
    for (const shape of shapes) {
      const ph = placeholder(shape);
      const b = box(shape) ?? (ph && inherited(ph));
      if (shape.tagName === 'p:pic') {
        const id = all(shape, 'a:blip')[0]?.getAttribute('r:embed');
        const target = id ? rels.get(id)?.target : undefined;
        const file = target ? zip.file(target) : null;
        if (!file || !b || !/\.(png|jpe?g|gif|bmp|webp)$/i.test(target!)) continue;
        try {
          const canvas = await imageToCanvas(await file.async('blob'));
          const isPng = /png|gif/i.test(target!);
          const bytes = await canvasToBytes(canvas, isPng ? 'image/png' : 'image/jpeg', 0.9);
          releaseCanvas(canvas);
          const image = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
          page.drawImage(image, { x: b.x, y: H - b.y - b.h, width: b.w, height: b.h });
        } catch {
          /* unsupported image */
        }
        continue;
      }
      if (shape.tagName === 'p:graphicFrame') {
        const rows = all(shape, 'a:tr');
        if (!rows.length || !b) continue;
        const widths = all(shape, 'a:gridCol').map((c) => Number(c.getAttribute('w')) / EMU);
        let top = b.y;
        for (const row of rows) {
          const cells = all(row, 'a:tc');
          const lines = await Promise.all(
            cells.map((cell, c) =>
              kit.wrap(all(cell, 'a:t').map((t) => t.textContent).join(''), { size: 11 }, (widths[c] ?? 80) - 8)
            )
          );
          const h = Math.max(Number(row.getAttribute('h')) / EMU, Math.max(1, ...lines.map((l) => l.length)) * 14 + 8);
          let left = b.x;
          for (const [c, cellLines] of lines.entries()) {
            page.drawRectangle({ x: left, y: H - top - h, width: widths[c] ?? 80, height: h, borderColor: rgb(0.7, 0.72, 0.76), borderWidth: 0.6 });
            for (const [l, text] of cellLines.entries()) {
              await kit.draw(page, text, { x: left + 4, y: H - top - 15 - l * 14, size: 11 });
            }
            left += widths[c] ?? 80;
          }
          top += h;
        }
        continue;
      }
      const paragraphs = all(shape, 'a:p');
      if (!paragraphs.some((p) => p.textContent?.trim())) continue;
      const area = b ?? { x: 40, y: fallbackTop, w: W - 80, h: H - fallbackTop - 20 };
      const isTitle = !!ph && /title|ctrTitle/i.test(ph.type);
      const laid: { text: string; size: number; bold: boolean; align: string; color?: string; gap: number }[] = [];
      for (const p of paragraphs) {
        const runs = all(p, 'a:r').concat(all(p, 'a:fld'));
        const text = runs.map((r) => all(r, 'a:t')[0]?.textContent ?? '').join('');
        const rPr = runs[0] ? all(runs[0], 'a:rPr')[0] : undefined;
        const sz = Number(rPr?.getAttribute('sz')) / 100 || (isTitle ? 32 : 18);
        const level = Number(all(p, 'a:pPr')[0]?.getAttribute('lvl') ?? 0);
        const bullet = !!ph && !isTitle && ph.type !== 'subTitle' && text.trim() && !all(p, 'a:buNone').length;
        const align = all(p, 'a:pPr')[0]?.getAttribute('algn') ?? (ph && /ctrTitle|subTitle/.test(ph.type) ? 'ctr' : 'l');
        const fill = rPr?.getElementsByTagName('a:srgbClr')[0]?.getAttribute('val');
        const prefix = `${'    '.repeat(level)}${bullet ? '•  ' : ''}`;
        const bold = rPr?.getAttribute('b') === '1';
        const lines = await kit.wrap(prefix + text, { size: sz, bold }, area.w - 14);
        lines.forEach((l, n) =>
          laid.push({ text: l, size: sz, bold, align, color: fill ? `#${fill}` : undefined, gap: n ? 0 : sz * 0.2 })
        );
      }
      const height = laid.reduce((sum, l) => sum + l.size * 1.2 + l.gap, 0);
      // Shrink to fit, the way PowerPoint's autofit does.
      const k = Math.min(1, (area.h - 6) / Math.max(1, height));
      let top = area.y + (isTitle ? Math.max(0, (area.h - height * k) / 2) : 4);
      for (const l of laid) {
        const s_ = l.size * k;
        top += l.gap * k;
        const w = await kit.width(l.text, { size: s_, bold: l.bold });
        const x = l.align === 'ctr' ? area.x + (area.w - w) / 2 : l.align === 'r' ? area.x + area.w - w - 7 : area.x + 7;
        await kit.draw(page, l.text, { x, y: H - top - s_, size: s_, bold: l.bold, color: l.color });
        top += s_ * 1.2;
      }
      if (!b) fallbackTop = top + 10;
    }
  }
  if (!doc.getPageCount()) throw new Error('No slides were found in this presentation.');
  return {
    outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}.pdf`)],
    note: 'Text, pictures and tables are placed on each slide. Themes, charts and effects are not reproduced.',
    stats: [{ label: 'Slides', value: String(doc.getPageCount()) }],
  };
};
