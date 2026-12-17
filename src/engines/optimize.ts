import {
  BlendMode,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  decodePDFRawStream,
  fill,
  rectangle,
  setFillingRgbColor,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from 'pdf-lib';
import type { Engine, RunContext } from '../lib/types';
import { baseName, formatBytes, pdfOutput } from '../lib/files';
import { canvasToBytes, releaseCanvas } from '../lib/canvas';
import { color, loadPdf, pickPages } from '../lib/pdf';
import { openPdf, renderPage } from '../lib/pdfjs';
import { removeMetadata } from './security';

/** Rebuilds a document from page images. Used where pixels must be changed. */
export async function rasterize(
  source: Blob,
  progress: RunContext['progress'],
  {
    dpi = 144,
    quality = 0.85,
    filter,
    maxSide,
  }: { dpi?: number; quality?: number; filter?: (d: Uint8ClampedArray) => void; maxSide?: number } = {}
): Promise<Uint8Array> {
  const { doc, close } = await openPdf(source);
  try {
    const out = await PDFDocument.create();
    for (let i = 1; i <= doc.numPages; i++) {
      progress((i / doc.numPages) * 92, `Rendering page ${i} of ${doc.numPages}`);
      const size = (await doc.getPage(i)).getViewport({ scale: 1 });
      // Pages far larger than paper, such as photos placed at full size, would otherwise give huge images.
      const scale = maxSide ? Math.min(dpi / 72, maxSide / Math.max(size.width, size.height)) : dpi / 72;
      const canvas = await renderPage(doc, i, { scale });
      if (filter) {
        const ctx = canvas.getContext('2d')!;
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        filter(img.data);
        ctx.putImageData(img, 0, 0);
      }
      const jpg = await out.embedJpg(await canvasToBytes(canvas, 'image/jpeg', quality));
      releaseCanvas(canvas);
      out.addPage([size.width, size.height]).drawImage(jpg, { x: 0, y: 0, width: size.width, height: size.height });
    }
    return await out.save();
  } finally {
    await close();
  }
}

const key = (n: string) => PDFName.of(n);

/** Images that serve as another image's soft mask. They must stay grayscale, so they are left alone. */
export function softMaskRefs(doc: PDFDocument): Set<string> {
  const refs = new Set<string>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const mask = obj.dict.get(key('SMask'));
    if (mask instanceof PDFRef) refs.add(mask.toString());
  }
  return refs;
}

/** Number of colour channels for the colour spaces that survive a JPEG round trip. */
function channels(doc: PDFDocument, dict: PDFDict): number | null {
  const cs = dict.lookup(key('ColorSpace'));
  if (cs === key('DeviceRGB')) return 3;
  if (cs === key('DeviceGray')) return 1;
  if (cs instanceof PDFArray && cs.lookup(0) === key('ICCBased')) {
    const n = (cs.lookup(1) as any)?.dict?.lookup(key('N'));
    if (n instanceof PDFNumber && (n.asNumber() === 3 || n.asNumber() === 1)) return n.asNumber();
  }
  return null;
}

/** Re-encodes embedded raster images in place. Text and vector content are untouched. */
async function recompressImages(
  doc: PDFDocument,
  quality: number,
  maxSide: number,
  progress: RunContext['progress'],
  minBytes = 12_000
): Promise<number> {
  const objects = doc.context.enumerateIndirectObjects();
  const masks = softMaskRefs(doc);
  let changed = 0;
  for (const [i, [ref, obj]] of objects.entries()) {
    if (!(obj instanceof PDFRawStream)) continue;
    if (masks.has(ref.toString())) continue;
    const dict = obj.dict;
    if (dict.lookup(key('Subtype')) !== key('Image')) continue;
    if (dict.has(key('ImageMask')) || dict.has(key('Decode')) || dict.has(key('Mask'))) continue;
    const n = channels(doc, dict);
    if (!n) continue;
    const width = (dict.lookup(key('Width')) as PDFNumber).asNumber();
    const height = (dict.lookup(key('Height')) as PDFNumber).asNumber();
    if (obj.contents.length < minBytes) continue;
    // Decoding a huge image at full size can run a phone out of memory.
    if (width * height > 40_000_000) continue;

    let filter: any = dict.lookup(key('Filter'));
    if (filter instanceof PDFArray && filter.size() === 1) filter = filter.lookup(0);

    progress(10 + (i / objects.length) * 75, 'Optimising images');
    let bitmap: ImageBitmap | null = null;
    try {
      if (filter === key('DCTDecode')) {
        // PDF ignores EXIF orientation, so the browser must not apply it either.
        bitmap = await createImageBitmap(new Blob([obj.contents as BlobPart], { type: 'image/jpeg' }), {
          imageOrientation: 'none',
        } as ImageBitmapOptions);
      } else if (
        filter === key('FlateDecode') &&
        !dict.has(key('DecodeParms')) &&
        (dict.lookup(key('BitsPerComponent')) as PDFNumber)?.asNumber() === 8
      ) {
        const raw = decodePDFRawStream(obj).decode();
        if (raw.length < width * height * n) continue;
        const rgba = new Uint8ClampedArray(width * height * 4);
        for (let p = 0; p < width * height; p++) {
          rgba[p * 4] = raw[p * n];
          rgba[p * 4 + 1] = raw[p * n + (n === 3 ? 1 : 0)];
          rgba[p * 4 + 2] = raw[p * n + (n === 3 ? 2 : 0)];
          rgba[p * 4 + 3] = 255;
        }
        bitmap = await createImageBitmap(new ImageData(rgba, width, height));
      } else continue;

      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const bytes = await canvasToBytes(canvas, 'image/jpeg', quality);
      if (bytes.length < obj.contents.length * 0.92) {
        const next = dict.clone(doc.context);
        next.set(key('Filter'), key('DCTDecode'));
        next.delete(key('DecodeParms'));
        // The canvas always produces a three-channel JPEG.
        next.set(key('ColorSpace'), key('DeviceRGB'));
        next.set(key('BitsPerComponent'), doc.context.obj(8));
        next.set(key('Width'), doc.context.obj(canvas.width));
        next.set(key('Height'), doc.context.obj(canvas.height));
        next.set(key('Length'), doc.context.obj(bytes.length));
        doc.context.assign(ref, PDFRawStream.of(next, bytes));
        changed++;
      }
      releaseCanvas(canvas);
    } catch {
      // Leave images the browser cannot decode exactly as they were.
    } finally {
      bitmap?.close();
    }
  }
  return changed;
}

/** Tries gentler settings first and stops at the first result under the target, so quality drops only as far as needed. */
async function compressToTarget(
  item: { file: Blob },
  original: Uint8Array,
  options: Record<string, any>,
  progress: RunContext['progress']
): Promise<{ bytes: Uint8Array; reached: boolean; rasterized: boolean; images: number }> {
  const target = Number(options.targetKb) * 1024;
  const steps: Array<{ label: string; run: (p: RunContext['progress']) => Promise<[Uint8Array, number]>; raster?: boolean }> = [
    [0, 0],
    [0.74, 2000],
    [0.6, 1600],
    [0.48, 1200],
    [0.36, 900],
    [0.26, 700],
    [0.2, 560],
    [0.15, 440],
  ].map(([quality, side], i) => ({
    label: i ? `image quality ${Math.round(quality * 100)}%` : 'lossless clean-up',
    run: async (p) => {
      const doc = await loadPdf(original);
      // The lowest steps also shrink small images, which only matter when every kilobyte counts.
      const changed = quality ? await recompressImages(doc, quality, side, p, quality < 0.3 ? 3_000 : 12_000) : 0;
      if (options.removeMetadata) removeMetadata(doc);
      return [await doc.save({ useObjectStreams: true }), changed];
    },
  }));
  if (options.allowImages) {
    for (const [dpi, quality] of [[110, 0.6], [90, 0.5], [72, 0.42], [60, 0.34], [50, 0.28]]) {
      // Sized as if the page were A4, so oversized pages do not produce oversized images.
      const maxSide = Math.round(dpi * 11.7);
      steps.push({ label: `pages as images at ${dpi} dpi`, raster: true, run: async (p) => [await rasterize(item.file, p, { dpi, quality, maxSide }), 0] });
    }
  }
  let best = { bytes: original, rasterized: false, images: 0 };
  for (const [i, step] of steps.entries()) {
    const base = (i / steps.length) * 95;
    progress(base, `Trying ${step.label}`);
    const [bytes, images] = await step.run((pct, text) => progress(base + (pct / 100) * (95 / steps.length), text));
    if (bytes.length < best.bytes.length) best = { bytes, rasterized: !!step.raster, images };
    if (best.bytes.length <= target) return { ...best, reached: true };
  }
  return { ...best, reached: false };
}

export const compress: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const original = new Uint8Array(await item.file.arrayBuffer());
  if (options.level === 'target') {
    const { bytes, reached, rasterized, images } = await compressToTarget(item, original, options, progress);
    const saved = Math.round((1 - bytes.length / original.length) * 100);
    const goal = `${Number(options.targetKb)} KB`;
    const notes = [
      reached
        ? `The file is now under ${goal}.`
        : `This file could not be brought under ${goal}. You get the smallest version found.${options.allowImages ? '' : ' Allow turning pages into images to go further.'}`,
    ];
    if (rasterized) notes.push('Pages were converted to images, so text can no longer be selected.');
    return {
      outputs: [pdfOutput(bytes, `${baseName(item.name)}_compressed.pdf`)],
      note: notes.join(' '),
      stats: [
        { label: 'Before', value: formatBytes(original.length) },
        { label: 'After', value: formatBytes(bytes.length) },
        { label: 'Saved', value: `${saved}%` },
        ...(images ? [{ label: 'Images optimised', value: String(images) }] : []),
      ],
    };
  }
  let bytes: Uint8Array;
  let images = 0;

  if (options.level === 'extreme') {
    bytes = await rasterize(item.file, progress, { dpi: 100, quality: 0.55 });
  } else {
    progress(8, 'Analysing document');
    const doc = await loadPdf(original);
    const preset: Record<string, [number, number]> = { recommended: [0.74, 2000], strong: [0.52, 1300] };
    if (preset[options.level]) {
      images = await recompressImages(doc, ...preset[options.level], progress);
    }
    if (options.removeMetadata) removeMetadata(doc);
    progress(90, 'Writing optimised file');
    bytes = await doc.save({ useObjectStreams: true });
  }

  const smaller = bytes.length < original.length;
  const result = smaller ? bytes : original;
  const saved = Math.round((1 - result.length / original.length) * 100);
  return {
    outputs: [pdfOutput(result, `${baseName(item.name)}_compressed.pdf`)],
    note: !smaller
      ? 'This file is already well optimised, so the original was kept. Try a stronger level.'
      : options.level === 'extreme'
        ? 'Pages were converted to images, so text can no longer be selected.'
        : undefined,
    stats: [
      { label: 'Before', value: formatBytes(original.length) },
      { label: 'After', value: formatBytes(result.length) },
      { label: 'Saved', value: `${saved}%` },
      ...(images ? [{ label: 'Images optimised', value: String(images) }] : []),
    ],
  };
};

export const repair: Engine = async ({ files, progress }) => {
  const [item] = files;
  const name = `${baseName(item.name)}_repaired.pdf`;
  progress(20, 'Rebuilding document structure');
  try {
    const doc = await PDFDocument.load(await item.file.arrayBuffer(), { throwOnInvalidObject: false });
    const bytes = await pickPages(doc, doc.getPageIndices());
    const check = await openPdf(bytes);
    const pages = check.doc.numPages;
    await check.close();
    return {
      outputs: [pdfOutput(bytes, name)],
      note: 'The structure was rebuilt and text stays selectable.',
      stats: [{ label: 'Pages recovered', value: String(pages) }],
    };
  } catch (err: any) {
    if (/encrypted/i.test(err?.message)) throw new Error('This PDF is password protected. Use "Unlock PDF" first.');
  }
  progress(35, 'Structure too damaged, recovering page by page');
  try {
    const bytes = await rasterize(item.file, progress, { dpi: 170, quality: 0.9 });
    return {
      outputs: [pdfOutput(bytes, name)],
      note: 'Pages were recovered as images. Run OCR if you need selectable text again.',
    };
  } catch {
    throw new Error('This file is too damaged to recover any pages.');
  }
};

export const grayscale: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const mode = options.mode;
  const bytes = await rasterize(item.file, progress, {
    dpi: Number(options.dpi),
    filter: (d) => {
      for (let i = 0; i < d.length; i += 4) {
        let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (mode === 'contrast') g = Math.max(0, Math.min(255, (g - 85) * 2.4));
        if (mode === 'bw') g = g > Number(options.threshold) ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = g;
      }
    },
  });
  return {
    outputs: [pdfOutput(bytes, `${baseName(item.name)}_grayscale.pdf`)],
    note: 'Pages were converted to images. Run OCR if you need selectable text again.',
  };
};

/** Dark mode through blend modes, so text stays sharp and selectable. */
export const invert: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const pages = doc.getPages();
  for (const [i, page] of pages.entries()) {
    progress((i / pages.length) * 90, `Styling page ${i + 1}`);
    const { x, y, width, height } = page.getMediaBox();
    const area = { x, y, width, height };
    // normalize() isolates the original content in its own graphics state.
    page.node.normalize();
    // Opaque paper underneath, otherwise transparent areas do not invert.
    const paper = doc.context.register(
      doc.context.contentStream([
        pushGraphicsState(),
        ...rectangleOps(x, y, width, height),
        popGraphicsState(),
      ])
    );
    const contents = page.node.Contents();
    // Blank pages (such as the ones Merge and Organize add) have no content array yet.
    if (contents instanceof PDFArray) contents.insert(0, paper);
    else page.node.set(PDFName.of('Contents'), doc.context.obj([paper]));
    page.drawRectangle({ ...area, color: rgb(1, 1, 1), blendMode: BlendMode.Difference });
    const tint = { dark: '#ffffff', sepia: '#f2e2c4', green: '#cfeed8' }[options.theme as string] ?? '#ffffff';
    if (tint !== '#ffffff') page.drawRectangle({ ...area, color: color(tint), blendMode: BlendMode.Multiply });
    const lift = { dark: '#121316', sepia: '#1d1710', green: '#0d1712' }[options.theme as string] ?? '#121316';
    page.drawRectangle({ ...area, color: color(lift), blendMode: BlendMode.Screen });
  }
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_dark.pdf`)] };
};

function rectangleOps(x: number, y: number, w: number, h: number) {
  return [setFillingRgbColor(1, 1, 1), rectangle(x, y, w, h), fill()];
}

export const flatten: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const name = `${baseName(item.name)}_flattened.pdf`;
  if (options.mode === 'image') {
    const bytes = await rasterize(item.file, progress, { dpi: 170, quality: 0.9 });
    return { outputs: [pdfOutput(bytes, name)], note: 'Every layer is now part of the page image.' };
  }
  const doc = await loadPdf(item.file);
  const form = doc.getForm();
  const count = form.getFields().length;
  if (count) {
    try {
      form.flatten();
    } catch {
      throw new Error('These form fields cannot be flattened directly. Choose "Flatten as images".');
    }
  }
  return {
    outputs: [pdfOutput(await doc.save(), name)],
    note: count ? undefined : 'No form fields were found. Use "Flatten as images" to lock annotations too.',
    stats: [{ label: 'Fields flattened', value: String(count) }],
  };
};

export const removeBlank: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  const view = await openPdf(item.file);
  const keep: number[] = [];
  const blank: number[] = [];
  const limit = { strict: 0.0005, normal: 0.004, loose: 0.015 }[options.sensitivity as string] ?? 0.004;
  try {
    for (let i = 1; i <= view.doc.numPages; i++) {
      progress((i / view.doc.numPages) * 90, `Checking page ${i}`);
      const page = await view.doc.getPage(i);
      const text = await page.getTextContent();
      page.cleanup();
      if (text.items.some((t: any) => t.str?.trim())) {
        keep.push(i - 1);
        continue;
      }
      const canvas = await renderPage(view.doc, i, { width: 240 });
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let ink = 0;
      for (let p = 0; p < data.length; p += 4) {
        if (data[p] + data[p + 1] + data[p + 2] < 690) ink++;
      }
      (ink / (data.length / 4) > limit ? keep : blank).push(i - 1);
      releaseCanvas(canvas);
    }
  } finally {
    await view.close();
  }
  if (!keep.length) throw new Error('Every page looks blank. Try the "Strict" setting.');
  return {
    outputs: [pdfOutput(await pickPages(doc, keep), `${baseName(item.name)}_no-blanks.pdf`)],
    note: blank.length ? `Removed page(s): ${blank.map((p) => p + 1).join(', ')}` : 'No blank pages were found.',
    stats: [
      { label: 'Removed', value: String(blank.length) },
      { label: 'Kept', value: String(keep.length) },
    ],
  };
};
