import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import {
  UploadedFile,
  ProcessResult,
  CropOptions,
  FlattenOptions,
  HeaderFooterOptions,
  GrayscaleOptions,
  NupOptions,
  RemovePagesOptions,
  ExtractPagesOptions,
  InvertOptions,
} from '../types/pdf';
import { createPdfBlob } from '../utils/blob';
import { parsePageRanges } from './split';
import { getPdfPageCount, renderPdfPageToCanvas } from '../utils/pdfRenderer';

function buildResult(
  bytes: Uint8Array,
  fileName: string,
  originalSize: number,
  isZip = false
): ProcessResult {
  const blob = isZip
    ? new Blob([bytes as any], { type: 'application/zip' })
    : createPdfBlob(bytes);
  return {
    blob,
    fileName,
    downloadUrl: URL.createObjectURL(blob),
    originalSize,
    newSize: blob.size,
    isZip,
  };
}

function parseHexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return rgb(0.2, 0.2, 0.2);
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  return rgb(isNaN(r) ? 0.2 : r, isNaN(g) ? 0.2 : g, isNaN(b) ? 0.2 : b);
}

/**
 * Shared helper for pixel-filtered rasterized PDF generation (Grayscale & Dark Mode).
 */
async function transformPdfPixels(
  fileItem: UploadedFile,
  scale: number,
  suffix: string,
  pixelTransform: (data: Uint8ClampedArray) => void,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Reading PDF pages...', 10);
  const buffer = await fileItem.file.arrayBuffer();
  const totalPages = await getPdfPageCount(buffer);
  const outPdf = await PDFDocument.create();

  for (let i = 1; i <= totalPages; i++) {
    onProgress?.(`Processing page ${i} of ${totalPages}...`, Math.round(10 + (i / totalPages) * 80));
    const canvas = await renderPdfPageToCanvas(buffer, i, scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      pixelTransform(imgData.data);
      ctx.putImageData(imgData, 0, 0);
    }

    const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const jpgBytes = await fetch(jpgDataUrl).then((r) => r.arrayBuffer());
    const embeddedImg = await outPdf.embedJpg(jpgBytes);

    // Maintain original standard points dimensions (scale down from canvas scale)
    const ptWidth = canvas.width / scale;
    const ptHeight = canvas.height / scale;
    const page = outPdf.addPage([ptWidth, ptHeight]);
    page.drawImage(embeddedImg, { x: 0, y: 0, width: ptWidth, height: ptHeight });
  }

  onProgress?.('Saving transformed PDF...', 95);
  const pdfBytes = await outPdf.save();
  const baseName = fileItem.name.replace(/\.pdf$/i, '');
  return buildResult(pdfBytes, `${baseName}_${suffix}.pdf`, fileItem.size);
}

/**
 * 1. Crop PDF margins (percent or points) across all pages.
 */
export async function cropPdf(
  fileItem: UploadedFile,
  options: CropOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Loading PDF document...', 20);
  const buffer = await fileItem.file.arrayBuffer();
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();

  pages.forEach((page, idx) => {
    onProgress?.(`Cropping page ${idx + 1} of ${pages.length}...`, Math.round(25 + ((idx + 1) / pages.length) * 65));
    const { width, height } = page.getSize();
    const left = options.unit === 'percent' ? (width * options.left) / 100 : options.left;
    const right = options.unit === 'percent' ? (width * options.right) / 100 : options.right;
    const top = options.unit === 'percent' ? (height * options.top) / 100 : options.top;
    const bottom = options.unit === 'percent' ? (height * options.bottom) / 100 : options.bottom;

    const newWidth = Math.max(36, width - left - right);
    const newHeight = Math.max(36, height - top - bottom);
    const cropX = Math.max(0, Math.min(width - 36, left));
    const cropY = Math.max(0, Math.min(height - 36, bottom));

    page.setCropBox(cropX, cropY, newWidth, newHeight);
    page.setMediaBox(cropX, cropY, newWidth, newHeight);
  });

  onProgress?.('Saving cropped PDF...', 95);
  const pdfBytes = await pdfDoc.save();
  return buildResult(pdfBytes, `${fileItem.name.replace(/\.pdf$/i, '')}_cropped.pdf`, fileItem.size);
}

/**
 * 2. Flatten PDF form fields and optionally rasterize annotations into static pages.
 */
export async function flattenPdf(
  fileItem: UploadedFile,
  options: FlattenOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Inspecting PDF form fields and annotations...', 20);
  const buffer = await fileItem.file.arrayBuffer();

  if (options.rasterizePages) {
    return transformPdfPixels(
      fileItem,
      1.5,
      'flattened',
      () => {}, // Keep pixels unchanged; rasterization locks all layers permanently
      onProgress
    );
  }

  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  try {
    const form = pdfDoc.getForm();
    if (options.flattenForms) {
      form.flatten();
    }
  } catch {
    // Document may not contain AcroForm dictionary; continue safely
  }

  onProgress?.('Writing flattened PDF...', 90);
  const pdfBytes = await pdfDoc.save();
  return buildResult(pdfBytes, `${fileItem.name.replace(/\.pdf$/i, '')}_flattened.pdf`, fileItem.size);
}

/**
 * 3. Add custom Header & Footer with dynamic tokens ({page}, {total}, {date}).
 */
export async function addHeaderFooter(
  fileItem: UploadedFile,
  options: HeaderFooterOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Loading PDF for header & footer stamping...', 20);
  const buffer = await fileItem.file.arrayBuffer();
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  const textColor = parseHexToRgb(options.color);
  const todayStr = new Date().toLocaleDateString();

  const resolveTokens = (template: string, pageNum: number) =>
    template
      .replace(/\{page\}/gi, String(pageNum))
      .replace(/\{total\}/gi, String(totalPages))
      .replace(/\{date\}/gi, todayStr);

  pages.forEach((page, idx) => {
    const pageNum = idx + 1;
    onProgress?.(`Stamping page ${pageNum} of ${totalPages}...`, Math.round(25 + (pageNum / totalPages) * 65));
    const { width, height } = page.getSize();
    const margin = Math.max(12, options.margin);
    const size = Math.max(6, options.fontSize);

    const slots: Array<{ text: string; xAlign: 'left' | 'center' | 'right'; y: number }> = [
      { text: resolveTokens(options.headerLeft, pageNum), xAlign: 'left', y: height - margin - size },
      { text: resolveTokens(options.headerCenter, pageNum), xAlign: 'center', y: height - margin - size },
      { text: resolveTokens(options.headerRight, pageNum), xAlign: 'right', y: height - margin - size },
      { text: resolveTokens(options.footerLeft, pageNum), xAlign: 'left', y: margin },
      { text: resolveTokens(options.footerCenter, pageNum), xAlign: 'center', y: margin },
      { text: resolveTokens(options.footerRight, pageNum), xAlign: 'right', y: margin },
    ];

    for (const slot of slots) {
      if (!slot.text.trim()) continue;
      const textWidth = font.widthOfTextAtSize(slot.text, size);
      let x = margin;
      if (slot.xAlign === 'center') x = (width - textWidth) / 2;
      if (slot.xAlign === 'right') x = width - margin - textWidth;
      page.drawText(slot.text, { x, y: slot.y, size, font, color: textColor });
    }
  });

  onProgress?.('Saving document...', 95);
  const pdfBytes = await pdfDoc.save();
  return buildResult(pdfBytes, `${fileItem.name.replace(/\.pdf$/i, '')}_header_footer.pdf`, fileItem.size);
}

/**
 * 4. Convert PDF pages to crisp Grayscale / Black & White.
 */
export async function convertToGrayscale(
  fileItem: UploadedFile,
  options: GrayscaleOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  const highContrast = options.contrast === 'high';
  return transformPdfPixels(
    fileItem,
    options.dpiScale || 1.5,
    'grayscale',
    (data) => {
      for (let i = 0; i < data.length; i += 4) {
        let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (highContrast) {
          gray = gray > 175 ? 255 : gray < 85 ? 0 : (gray - 85) * (255 / 90);
        }
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      }
    },
    onProgress
  );
}

/**
 * 5. Invert PDF Colors (Dark Mode PDF for comfortable night reading).
 */
export async function invertPdfColors(
  fileItem: UploadedFile,
  options: InvertOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  const sepia = options.mode === 'warm-sepia';
  return transformPdfPixels(
    fileItem,
    options.dpiScale || 1.5,
    'darkmode',
    (data) => {
      for (let i = 0; i < data.length; i += 4) {
        const invR = 255 - data[i];
        const invG = 255 - data[i + 1];
        const invB = 255 - data[i + 2];
        if (sepia) {
          // Soft warm slate dark mode
          data[i] = Math.min(255, Math.max(24, invR * 0.96 + 10));
          data[i + 1] = Math.min(255, Math.max(24, invG * 0.92 + 8));
          data[i + 2] = Math.min(255, Math.max(22, invB * 0.84));
        } else {
          data[i] = Math.max(18, invR);
          data[i + 1] = Math.max(18, invG);
          data[i + 2] = Math.max(22, invB);
        }
      }
    },
    onProgress
  );
}

/**
 * 6. N-Up PDF (combine 2, 4, 6, or 9 pages onto a single sheet).
 */
export async function nupPdf(
  fileItem: UploadedFile,
  options: NupOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Loading source PDF...', 15);
  const buffer = await fileItem.file.arrayBuffer();
  const sourcePdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = sourcePdf.getPageCount();
  const outPdf = await PDFDocument.create();

  const layoutMap: Record<2 | 4 | 6 | 9, { cols: number; rows: number; defaultLand: boolean }> = {
    2: { cols: 2, rows: 1, defaultLand: true },
    4: { cols: 2, rows: 2, defaultLand: false },
    6: { cols: 3, rows: 2, defaultLand: true },
    9: { cols: 3, rows: 3, defaultLand: false },
  };
  const { cols, rows, defaultLand } = layoutMap[options.pagesPerSheet] || layoutMap[4];

  const useLandscape =
    options.orientation === 'landscape'
      ? true
      : options.orientation === 'portrait'
      ? false
      : defaultLand;

  const sheetWidth = useLandscape ? 841.89 : 595.28; // A4
  const sheetHeight = useLandscape ? 595.28 : 841.89;
  const padding = 18;
  const cellW = (sheetWidth - padding * (cols + 1)) / cols;
  const cellH = (sheetHeight - padding * (rows + 1)) / rows;

  const embeddedPages = await outPdf.embedPages(sourcePdf.getPages());
  const perSheet = cols * rows;

  for (let start = 0; start < totalPages; start += perSheet) {
    onProgress?.(
      `Composing sheet ${Math.floor(start / perSheet) + 1}...`,
      Math.round(25 + (start / totalPages) * 65)
    );
    const sheet = outPdf.addPage([sheetWidth, sheetHeight]);

    for (let slot = 0; slot < perSheet && start + slot < totalPages; slot++) {
      const emb = embeddedPages[start + slot];
      const col = slot % cols;
      const row = Math.floor(slot / cols);

      const boxX = padding + col * (cellW + padding);
      const boxY = sheetHeight - padding - (row + 1) * cellH - row * padding;

      const scale = Math.min(cellW / emb.width, cellH / emb.height);
      const drawW = emb.width * scale;
      const drawH = emb.height * scale;
      const drawX = boxX + (cellW - drawW) / 2;
      const drawY = boxY + (cellH - drawH) / 2;

      sheet.drawPage(emb, { x: drawX, y: drawY, width: drawW, height: drawH });

      if (options.drawBorders) {
        sheet.drawRectangle({
          x: drawX,
          y: drawY,
          width: drawW,
          height: drawH,
          borderColor: rgb(0.75, 0.78, 0.84),
          borderWidth: 0.75,
        });
      }
    }
  }

  onProgress?.('Saving N-Up PDF...', 95);
  const pdfBytes = await outPdf.save();
  return buildResult(pdfBytes, `${fileItem.name.replace(/\.pdf$/i, '')}_${options.pagesPerSheet}up.pdf`, fileItem.size);
}

/**
 * 7. Remove specific pages from a PDF.
 */
export async function removePagesPdf(
  fileItem: UploadedFile,
  options: RemovePagesOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Reading PDF...', 20);
  const buffer = await fileItem.file.arrayBuffer();
  const sourcePdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = sourcePdf.getPageCount();

  const removeSet = new Set(parsePageRanges(options.pagesToRemove, totalPages));
  const keepIndices: number[] = [];
  for (let i = 0; i < totalPages; i++) {
    if (!removeSet.has(i)) keepIndices.push(i);
  }

  if (keepIndices.length === 0) {
    throw new Error('Cannot remove all pages from the document. Keep at least 1 page.');
  }

  onProgress?.(`Keeping ${keepIndices.length} of ${totalPages} pages...`, 60);
  const newPdf = await PDFDocument.create();
  const copied = await newPdf.copyPages(sourcePdf, keepIndices);
  copied.forEach((p) => newPdf.addPage(p));

  const pdfBytes = await newPdf.save();
  return buildResult(pdfBytes, `${fileItem.name.replace(/\.pdf$/i, '')}_edited.pdf`, fileItem.size);
}

/**
 * 8. Extract specific pages into a single PDF or separate PDFs (ZIP).
 */
export async function extractPagesPdf(
  fileItem: UploadedFile,
  options: ExtractPagesOptions,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Reading source PDF...', 20);
  const buffer = await fileItem.file.arrayBuffer();
  const sourcePdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = sourcePdf.getPageCount();

  const indices = parsePageRanges(options.pagesToExtract, totalPages);
  if (indices.length === 0) {
    throw new Error('No valid pages matched your selection. Try e.g. "1, 3-5".');
  }

  const baseName = fileItem.name.replace(/\.pdf$/i, '');

  if (options.separateFiles && indices.length > 1) {
    const zip = new JSZip();
    for (let i = 0; i < indices.length; i++) {
      onProgress?.(`Extracting page ${indices[i] + 1}...`, Math.round(25 + ((i + 1) / indices.length) * 65));
      const single = await PDFDocument.create();
      const [page] = await single.copyPages(sourcePdf, [indices[i]]);
      single.addPage(page);
      zip.file(`${baseName}_page_${indices[i] + 1}.pdf`, await single.save());
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    return buildResult(zipBytes, `${baseName}_extracted_pages.zip`, fileItem.size, true);
  }

  onProgress?.(`Extracting ${indices.length} page(s)...`, 65);
  const newPdf = await PDFDocument.create();
  const copied = await newPdf.copyPages(sourcePdf, indices);
  copied.forEach((p) => newPdf.addPage(p));

  const pdfBytes = await newPdf.save();
  return buildResult(pdfBytes, `${baseName}_extracted.pdf`, fileItem.size);
}

/**
 * 9. Reverse page order of a PDF document.
 */
export async function reversePagesPdf(
  fileItem: UploadedFile,
  onProgress?: (message: string, percent: number) => void
): Promise<ProcessResult> {
  onProgress?.('Reading PDF pages...', 25);
  const buffer = await fileItem.file.arrayBuffer();
  const sourcePdf = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = sourcePdf.getPageCount();

  const reversedIndices = Array.from({ length: totalPages }, (_, i) => totalPages - 1 - i);
  onProgress?.('Reversing page sequence...', 65);
  const newPdf = await PDFDocument.create();
  const copied = await newPdf.copyPages(sourcePdf, reversedIndices);
  copied.forEach((p) => newPdf.addPage(p));

  const pdfBytes = await newPdf.save();
  return buildResult(pdfBytes, `${fileItem.name.replace(/\.pdf$/i, '')}_reversed.pdf`, fileItem.size);
}
