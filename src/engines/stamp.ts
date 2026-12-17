import { PDFArray, PDFDocument, PDFPage, degrees } from 'pdf-lib';
import type { Engine, RunContext } from '../lib/types';
import { baseName, pdfOutput } from '../lib/files';
import { loadPdf, parsePageRanges } from '../lib/pdf';
import { createTextKit } from '../lib/textkit';
import { imageToCanvas, canvasToBytes } from '../lib/canvas';

/** The page as the reader sees it, with a mapping back to PDF coordinates. */
function frame(page: PDFPage) {
  const box = page.getCropBox();
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const sideways = angle % 180 !== 0;
  const width = sideways ? box.height : box.width;
  const height = sideways ? box.width : box.height;
  /** (x, y) measured from the visual bottom-left corner. */
  const map = (x: number, y: number) => {
    if (angle === 90) return { x: box.x + box.width - y, y: box.y + x };
    if (angle === 180) return { x: box.x + box.width - x, y: box.y + box.height - y };
    if (angle === 270) return { x: box.x + y, y: box.y + box.height - x };
    return { x: box.x + x, y: box.y + y };
  };
  return { width, height, angle, map };
}

/** Anchor for a block of the given size at one of the nine positions. */
function anchor(position: string, W: number, H: number, w: number, h: number, margin: number) {
  const [v, hz = 'center'] = position === 'center' ? ['middle', 'center'] : position.split('-');
  const x = hz === 'left' ? margin : hz === 'right' ? W - w - margin : (W - w) / 2;
  const y = v === 'bottom' ? margin : v === 'top' ? H - h - margin : (H - h) / 2;
  return { x, y };
}

async function eachPage(
  doc: PDFDocument,
  pages: string,
  progress: RunContext['progress'],
  work: (page: PDFPage, index: number, order: number, total: number) => Promise<void>
) {
  const targets = parsePageRanges(pages || 'all', doc.getPageCount()).sort((a, b) => a - b);
  if (!targets.length) throw new Error('No pages matched your selection.');
  for (const [order, i] of targets.entries()) {
    progress((order / targets.length) * 90, `Stamping page ${i + 1}`);
    await work(doc.getPage(i), i, order, targets.length);
  }
}

export const watermark: Engine = async ({ files, options, data, progress }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const kit = await createTextKit(doc);
  const rotation = Number(options.rotation);
  const rad = (rotation * Math.PI) / 180;
  const opacity = Number(options.opacity) / 100;

  let image: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  if (options.type === 'image') {
    if (!data?.image) throw new Error('Choose a watermark image in the options panel.');
    const canvas = await imageToCanvas(data.image);
    image = await doc.embedPng(await canvasToBytes(canvas, 'image/png'));
  }

  await eachPage(doc, options.pages, progress, async (page) => {
    const f = frame(page);
    let w: number;
    let h: number;
    const size = Number(options.size);
    if (image) {
      w = (f.width * Number(options.scale)) / 100;
      h = (w * image.height) / image.width;
    } else {
      w = await kit.width(options.text, { size, bold: true });
      h = size * 0.72;
    }
    // Bounding box of the rotated block, used to place it fully on the page.
    const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
    const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
    const centres: { x: number; y: number }[] = [];
    if (options.tile) {
      const stepX = bw + 90;
      const stepY = bh + 90;
      for (let y = stepY / 2; y < f.height + bh / 2; y += stepY) {
        for (let x = stepX / 2; x < f.width + bw / 2; x += stepX) centres.push({ x, y });
      }
    } else {
      const a = anchor(options.position, f.width, f.height, bw, bh, 36);
      centres.push({ x: a.x + bw / 2, y: a.y + bh / 2 });
    }
    for (const c of centres) {
      const vx = c.x - (w / 2) * Math.cos(rad) + (h / 2) * Math.sin(rad);
      const vy = c.y - (w / 2) * Math.sin(rad) - (h / 2) * Math.cos(rad);
      const p = f.map(vx, vy);
      if (image) {
        page.drawImage(image, { ...p, width: w, height: h, opacity, rotate: degrees(rotation + f.angle) });
      } else {
        await kit.draw(page, options.text, {
          ...p,
          size,
          bold: true,
          color: options.color,
          opacity,
          rotate: rotation + f.angle,
        });
      }
    }
  });
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_watermarked.pdf`)] };
};

const roman = (n: number) => {
  const table: [number, string][] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'],
    [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let out = '';
  for (const [v, s] of table) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out;
};

export const pageNumbers: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const kit = await createTextKit(doc);
  const start = Math.max(0, Number(options.start));
  const size = Number(options.size);
  await eachPage(doc, options.pages, progress, async (page, i, order, total) => {
    const n = start + order;
    const last = start + total - 1;
    const label =
      {
        n: `${n}`,
        page: `Page ${n}`,
        of: `Page ${n} of ${last}`,
        slash: `${n} / ${last}`,
        roman: n > 0 ? roman(n) : `${n}`,
        dash: `- ${n} -`,
      }[options.format as string] ?? `${n}`;
    const f = frame(page);
    const w = await kit.width(label, { size });
    let position: string = options.position;
    // Mirror the side on even pages for book-style printing.
    if (options.mirror && i % 2 === 1) {
      position = position.replace(/left|right/, (s) => (s === 'left' ? 'right' : 'left'));
    }
    const a = anchor(position, f.width, f.height, w, size * 0.75, Number(options.margin));
    await kit.draw(page, label, { ...f.map(a.x, a.y), size, color: options.color, rotate: f.angle });
  });
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_numbered.pdf`)] };
};

export const headerFooter: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const kit = await createTextKit(doc);
  const size = Number(options.size);
  const margin = Number(options.margin);
  const total = doc.getPageCount();
  const date = new Date().toLocaleDateString();
  const slots: [string, string][] = [
    ['headerLeft', 'top-left'],
    ['headerCenter', 'top-center'],
    ['headerRight', 'top-right'],
    ['footerLeft', 'bottom-left'],
    ['footerCenter', 'bottom-center'],
    ['footerRight', 'bottom-right'],
  ];
  await eachPage(doc, options.pages, progress, async (page, i) => {
    const f = frame(page);
    for (const [field, position] of slots) {
      const text = String(options[field] ?? '')
        .replace(/\{page\}/gi, String(i + 1))
        .replace(/\{total\}/gi, String(total))
        .replace(/\{date\}/gi, date)
        .replace(/\{file\}/gi, baseName(item.name));
      if (!text.trim()) continue;
      const w = await kit.width(text, { size });
      const a = anchor(position, f.width, f.height, w, size * 0.75, margin);
      await kit.draw(page, text, { ...f.map(a.x, a.y), size, color: options.color, rotate: f.angle });
    }
  });
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_header-footer.pdf`)] };
};

export const bates: Engine = async ({ files, options, progress }) => {
  // The counter continues across files, which is the point of Bates numbering.
  let n = Math.max(0, Number(options.start));
  const outputs = [];
  for (const [k, item] of files.entries()) {
    const doc = await loadPdf(item.file);
    const kit = await createTextKit(doc);
    const size = Number(options.size);
    await eachPage(
      doc,
      'all',
      (p, m) => progress(((k + p / 100) / files.length) * 95, m),
      async (page) => {
        const label = `${options.prefix}${String(n++).padStart(Number(options.digits), '0')}${options.suffix}`;
        const f = frame(page);
        const w = await kit.width(label, { size, family: 'mono', bold: true });
        const a = anchor(options.position, f.width, f.height, w, size * 0.75, 24);
        await kit.draw(page, label, { ...f.map(a.x, a.y), size, family: 'mono', bold: true, rotate: f.angle });
      }
    );
    outputs.push(pdfOutput(await doc.save(), `${baseName(item.name)}_bates.pdf`));
  }
  return { outputs, stats: [{ label: 'Next number', value: String(n) }] };
};

export const qrStamp: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const { default: QRCode } = await import('qrcode');
  const doc = await loadPdf(item.file);
  const kit = await createTextKit(doc);
  const url = await QRCode.toDataURL(options.content, {
    width: 600,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: options.color, light: '#ffffff' },
  });
  const image = await doc.embedPng(url);
  const size = Number(options.size);
  await eachPage(doc, options.pages, progress, async (page) => {
    const f = frame(page);
    const captionH = options.caption ? 14 : 0;
    const a = anchor(options.position, f.width, f.height, size, size + captionH, 24);
    page.drawImage(image, { ...f.map(a.x, a.y + captionH), width: size, height: size, rotate: degrees(f.angle) });
    if (options.caption) {
      const w = await kit.width(options.caption, { size: 9 });
      await kit.draw(page, options.caption, { ...f.map(a.x + (size - w) / 2, a.y + 3), size: 9, rotate: f.angle });
    }
  });
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_qr.pdf`)] };
};

/** Moves the stream pdf-lib just appended to the front, so it is painted under the existing content. */
function sendLastToBack(page: PDFPage) {
  const contents = page.node.Contents();
  if (!(contents instanceof PDFArray) || contents.size() < 2) return;
  const last = contents.get(contents.size() - 1);
  contents.remove(contents.size() - 1);
  contents.insert(0, last);
}

export const letterhead: Engine = async ({ files, options, data, progress }) => {
  const [item] = files;
  if (!data?.letterhead) throw new Error('Choose your letterhead PDF in the options panel.');
  const doc = await loadPdf(item.file);
  const design = await loadPdf(data.letterhead);
  const later = options.secondPage && design.getPageCount() > 1;
  const [first, rest] = await doc.embedPdf(design, later ? [0, 1] : [0]);
  const behind = options.layer !== 'front';
  await eachPage(doc, options.pages, progress, async (page, index) => {
    const art = index > 0 && rest ? rest : first;
    const f = frame(page);
    // Stretch to the page, or keep the design's shape and pin it to the top.
    const height = options.fit === 'width' ? (art.height * f.width) / art.width : f.height;
    page.drawPage(art, { ...f.map(0, f.height - height), width: f.width, height, rotate: degrees(f.angle) });
    if (behind) sendLastToBack(page);
  });
  return {
    outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_letterhead.pdf`)],
    note: behind ? 'If a page hides the letterhead, its content has a solid background. Choose "On top of the content" instead.' : undefined,
  };
};
