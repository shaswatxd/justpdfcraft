import { PDFDocument, degrees } from 'pdf-lib';
import type { Engine, Output } from '../lib/types';
import { baseName, isPdf, pdfOutput, textOutput } from '../lib/files';
import { imageToCanvas, canvasToBytes, releaseCanvas } from '../lib/canvas';
import { loadPdf } from '../lib/pdf';
import { openPdf, renderPage } from '../lib/pdfjs';

const DPI = 220;

export const ocr: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const { createWorker } = await import('tesseract.js');
  const vendor = new URL(`${import.meta.env.BASE_URL}vendor/`, window.location.origin).href;
  let status = { base: 0, span: 5, label: 'Loading the OCR engine' };

  progress(1, status.label);
  const worker = await createWorker(String(options.language).split('+'), 1, {
    workerPath: `${vendor}tesseract/worker.min.js`,
    corePath: `${vendor}tesseract`,
    langPath: `${vendor}tessdata`,
    workerBlobURL: false,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') progress(status.base + m.progress * status.span, status.label);
    },
    errorHandler: () => {},
  }).catch(() => {
    throw new Error('The OCR engine could not be loaded. Check your connection once, then it works offline.');
  });

  try {
    await worker.setParameters({ user_defined_dpi: String(DPI) });
    const texts: string[] = [];
    const confidences: number[] = [];
    let skipped = 0;

    const recognise = async (canvas: HTMLCanvasElement) => {
      const { data } = await worker.recognize(canvas, { pdfTextOnly: true } as any, { text: true, pdf: true });
      texts.push(data.text.trim());
      if (data.text.trim()) confidences.push(data.confidence);
      return new Uint8Array(data.pdf as number[]);
    };

    let out: PDFDocument;
    if (isPdf(item.file)) {
      out = await loadPdf(item.file);
      const view = await openPdf(item.file);
      try {
        const total = view.doc.numPages;
        for (let i = 1; i <= total; i++) {
          status = { base: 5 + ((i - 1) / total) * 90, span: 90 / total, label: `Reading page ${i} of ${total}` };
          progress(status.base, status.label);
          const content = await (await view.doc.getPage(i)).getTextContent();
          const existing = (content.items as any[]).map((t) => t.str ?? '').join(' ').trim();
          if (options.skipText && existing.length > 20) {
            texts.push(existing);
            skipped++;
            continue;
          }
          const canvas = await renderPage(view.doc, i, { scale: DPI / 72 });
          const layer = await recognise(canvas);
          releaseCanvas(canvas);

          // Overlay the invisible text on the untouched original page.
          const [embedded] = await out.embedPdf(layer);
          const page = out.getPage(i - 1);
          const box = page.getCropBox();
          const angle = ((page.getRotation().angle % 360) + 360) % 360;
          const viewW = angle % 180 ? box.height : box.width;
          const viewH = angle % 180 ? box.width : box.height;
          const origin = (
            { 0: [0, 0], 90: [box.width, 0], 180: [box.width, box.height], 270: [0, box.height] } as Record<number, number[]>
          )[angle] ?? [0, 0];
          page.node.normalize();
          page.drawPage(embedded, {
            x: box.x + origin[0],
            y: box.y + origin[1],
            width: viewW,
            height: viewH,
            rotate: degrees(angle),
          });
        }
      } finally {
        await view.close();
      }
    } else {
      status = { base: 5, span: 90, label: 'Reading image' };
      const canvas = await imageToCanvas(item.file);
      const layer = await recognise(canvas);
      out = await PDFDocument.create();
      const [embedded] = await out.embedPdf(layer);
      const page = out.addPage([embedded.width, embedded.height]);
      const jpg = await out.embedJpg(await canvasToBytes(canvas, 'image/jpeg', 0.9));
      page.drawImage(jpg, { x: 0, y: 0, width: embedded.width, height: embedded.height });
      page.drawPage(embedded);
      releaseCanvas(canvas);
    }

    progress(97, 'Saving results');
    const name = baseName(item.name);
    const text = texts.join('\n\n');
    const outputs: Output[] = [];
    if (options.output !== 'text') outputs.push(pdfOutput(await out.save(), `${name}_searchable.pdf`));
    if (options.output !== 'pdf') outputs.push(textOutput(text, `${name}.txt`));
    const confidence = confidences.length ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length) : null;
    return {
      outputs,
      note: skipped ? `${skipped} page(s) already had text and were left as they were.` : undefined,
      stats: [
        { label: 'Words', value: String(text.split(/\s+/).filter(Boolean).length) },
        ...(confidence !== null ? [{ label: 'Confidence', value: `${confidence}%` }] : []),
      ],
    };
  } finally {
    await worker.terminate();
  }
};
