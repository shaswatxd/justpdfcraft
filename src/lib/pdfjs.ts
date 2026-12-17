import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const assets = () => new URL(`${import.meta.env.BASE_URL}vendor/pdfjs/`, window.location.origin).href;

export type PdfDoc = Awaited<ReturnType<typeof openPdf>>['doc'];

export const OPS = pdfjs.OPS;

/** Opens a document with pdf.js. Call close() when done. */
export async function openPdf(source: Blob | ArrayBuffer | Uint8Array, password?: string) {
  const buffer = source instanceof Blob ? await source.arrayBuffer() : source;
  // pdf.js transfers the buffer to its worker, so always hand it a copy.
  const data = new Uint8Array(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)).slice();
  const base = assets();
  const task = pdfjs.getDocument({
    data,
    password,
    cMapUrl: `${base}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  });
  try {
    const doc = await task.promise;
    return { doc, close: () => task.destroy() };
  } catch (err: any) {
    await task.destroy();
    if (err?.name === 'PasswordException') {
      throw new Error('This PDF is password protected. Use "Unlock PDF" first.');
    }
    throw new Error('This file could not be read as a PDF. It may be damaged: try "Repair PDF".');
  }
}

export interface RenderOptions {
  scale?: number;
  /** Fit the rendered width to this many pixels (overrides scale). */
  width?: number;
  rotate?: number;
}

const MAX_PIXELS = 16_000_000;

export async function renderPage(
  doc: PdfDoc,
  pageNumber: number,
  { scale = 1, width, rotate = 0 }: RenderOptions = {}
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const rotation = (page.rotate + rotate + 360) % 360;
  const unit = page.getViewport({ scale: 1, rotation });
  let s = width ? width / unit.width : scale;
  if (unit.width * unit.height * s * s > MAX_PIXELS) {
    s = Math.sqrt(MAX_PIXELS / (unit.width * unit.height));
  }
  const viewport = page.getViewport({ scale: s, rotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  try {
    await page.render({ canvas, viewport }).promise;
  } finally {
    // Frees decoded images and fonts of this page; long documents otherwise pile them up.
    page.cleanup();
  }
  return canvas;
}
