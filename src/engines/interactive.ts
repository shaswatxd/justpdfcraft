/** Engines driven by interactive workspaces: editor, redaction, forms and comparison. */
import { BlendMode, LineCapStyle, PDFArray, PDFDict, PDFDocument, PDFImage, PDFName, PDFPage, degrees } from 'pdf-lib';
import type { Engine, RunContext } from '../lib/types';
import type { Annotation } from '../lib/annotations';
import { baseName, pdfOutput } from '../lib/files';
import { canvasToBytes, releaseCanvas } from '../lib/canvas';
import { color, loadPdf } from '../lib/pdf';
import { openPdf, renderPage } from '../lib/pdfjs';
import { createTextKit, TextKit } from '../lib/textkit';
import { comparePage, diffWords } from '../lib/compare';

type View = { width: number; height: number; rotation: number; toPdf: (x: number, y: number) => number[] };

/** Draws one annotation. Annotation coordinates are fractions of the displayed page. */
type ImageCache = Map<string, Promise<PDFImage>>;

async function drawAnnotation(doc: PDFDocument, kit: TextKit, page: PDFPage, view: View, a: Annotation, images: ImageCache) {
  const at = (fx: number, fy: number) => {
    const [x, y] = view.toPdf(fx * view.width, fy * view.height);
    return { x, y };
  };
  const rotate = degrees(view.rotation);

  if (a.type === 'draw') {
    for (let i = 1; i < a.points.length; i++) {
      page.drawLine({
        start: at(...a.points[i - 1]),
        end: at(...a.points[i]),
        thickness: a.size,
        color: color(a.color),
        lineCap: LineCapStyle.Round,
      });
    }
    return;
  }
  if (a.type === 'text') {
    const lines = a.text.split('\n');
    for (const [i, line] of lines.entries()) {
      const top = a.y + (i * a.size * 1.25) / view.height;
      await kit.draw(page, line, {
        ...at(a.x, top + (a.size * 0.98) / view.height),
        size: a.size,
        bold: a.bold,
        color: a.color,
        rotate: view.rotation,
      });
    }
    return;
  }
  const box = { ...at(a.x, a.y + a.h), width: a.w * view.width, height: a.h * view.height, rotate };
  if (a.type === 'image') {
    // One copy of the picture, however many pages it is placed on.
    if (!images.has(a.src)) images.set(a.src, doc.embedPng(a.src));
    const image = await images.get(a.src)!;
    page.drawImage(image, box);
  } else if (a.type === 'highlight') {
    page.drawRectangle({ ...box, color: color(a.color), blendMode: BlendMode.Multiply });
  } else if (a.type === 'whiteout') {
    page.drawRectangle({ ...box, color: color('#ffffff') });
  } else if (a.type === 'rect') {
    page.drawRectangle({ ...box, borderColor: color(a.color), borderWidth: a.size });
  }
}

async function applyAnnotations(file: Blob, annotations: Annotation[], progress: RunContext['progress']) {
  const doc = await loadPdf(file);
  const kit = await createTextKit(doc);
  const view = await openPdf(file);
  const images: ImageCache = new Map();
  try {
    for (const [n, a] of annotations.entries()) {
      progress((n / annotations.length) * 90, 'Applying your changes');
      const targets = a.allPages ? doc.getPageIndices() : [a.page];
      for (const i of targets) {
        const source = await view.doc.getPage(i + 1);
        const viewport = source.getViewport({ scale: 1 });
        const page = doc.getPage(i);
        page.node.normalize();
        await drawAnnotation(
          doc,
          kit,
          page,
          {
            width: viewport.width,
            height: viewport.height,
            rotation: source.rotate,
            toPdf: (x, y) => viewport.convertToPdfPoint(x, y),
          },
          a,
          images
        );
      }
    }
  } finally {
    await view.close();
  }
  return doc.save();
}

export const edit: Engine = async ({ files, data, progress }) => {
  const [item] = files;
  const annotations = (data?.annotations ?? []) as Annotation[];
  const bytes = await applyAnnotations(item.file, annotations, progress);
  return { outputs: [pdfOutput(bytes, `${baseName(item.name)}_edited.pdf`)] };
};

export const sign: Engine = async ({ files, data, progress }) => {
  const [item] = files;
  const bytes = await applyAnnotations(item.file, data.annotations as Annotation[], progress);
  return {
    outputs: [pdfOutput(bytes, `${baseName(item.name)}_signed.pdf`)],
    note: 'This adds a visual signature. It is not a certificate-based digital signature.',
  };
};

/**
 * True redaction: every affected page is replaced by an image with the marked areas painted
 * over, so the original text and graphics no longer exist in the file.
 */
export const redact: Engine = async ({ files, data, options, progress }) => {
  const [item] = files;
  const marks = (data?.annotations ?? []) as Annotation[];
  const source = await loadPdf(item.file);
  try {
    // Form values live outside the page content, so bake them in first.
    source.getForm().flatten();
  } catch {
    /* no flattenable form */
  }
  const prepared = new Blob([(await source.save()) as BlobPart]);
  const clean = await loadPdf(prepared);
  const out = await PDFDocument.create();
  const view = await openPdf(prepared);
  const affected = new Set<number>();
  for (const m of marks) {
    if (m.allPages) clean.getPageIndices().forEach((i) => affected.add(i));
    else affected.add(m.page);
  }
  // Some PDFs share one resource list between pages. Copying such a page would carry a
  // redacted page's pictures along, so pages sharing them are rebuilt as images too.
  const resources = (i: number) => {
    const dict = clean.getPage(i).node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    return dict ? dict.values().map(String) : [];
  };
  const sensitive = new Set([...affected].flatMap(resources));
  for (const i of clean.getPageIndices()) {
    if (resources(i).some((ref) => sensitive.has(ref))) affected.add(i);
  }
  try {
    const untouched = clean.getPageIndices().filter((i) => !affected.has(i));
    // Annotations can link to other pages, which would drag redacted content into the copy.
    for (const i of untouched) {
      const page = clean.getPage(i);
      page.node.delete(PDFName.of('Annots'));
    }
    const copies = await out.copyPages(clean, untouched);
    for (let i = 0; i < clean.getPageCount(); i++) {
      progress((i / clean.getPageCount()) * 92, `Processing page ${i + 1}`);
      if (!affected.has(i)) {
        out.addPage(copies.shift()!);
        continue;
      }
      const size = (await view.doc.getPage(i + 1)).getViewport({ scale: 1 });
      const canvas = await renderPage(view.doc, i + 1, { scale: Number(options.dpi) / 72 });
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = options.color;
      for (const m of marks) {
        if (m.type !== 'redact' || (!m.allPages && m.page !== i)) continue;
        // A one pixel margin avoids slivers of text at the edges.
        ctx.fillRect(m.x * canvas.width - 1, m.y * canvas.height - 1, m.w * canvas.width + 2, m.h * canvas.height + 2);
      }
      const jpg = await out.embedJpg(await canvasToBytes(canvas, 'image/jpeg', 0.92));
      releaseCanvas(canvas);
      out.addPage([size.width, size.height]).drawImage(jpg, { x: 0, y: 0, width: size.width, height: size.height });
    }
  } finally {
    await view.close();
  }
  return {
    outputs: [pdfOutput(await out.save(), `${baseName(item.name)}_redacted.pdf`)],
    note: 'Redacted pages are now images, so the hidden content is permanently gone. Document properties were dropped. Links on all pages were removed.',
    stats: [
      { label: 'Areas', value: String(marks.length) },
      { label: 'Pages rebuilt', value: String(affected.size) },
    ],
  };
};

export const fillForm: Engine = async ({ files, data, options }) => {
  const [item] = files;
  const values = (data?.values ?? {}) as Record<string, string | boolean>;
  const doc = await loadPdf(item.file);
  const form = doc.getForm();
  const { PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup } = await import('pdf-lib');
  const kit = await createTextKit(doc);
  const images: { field: string; text: string }[] = [];
  for (const field of form.getFields()) {
    const value = values[field.getName()];
    if (value === undefined || field.isReadOnly()) continue;
    if (field instanceof PDFTextField) {
      const text = String(value);
      if (/[^ -~ -ÿ\n\r\t]/.test(text)) images.push({ field: field.getName(), text });
      else {
        const max = field.getMaxLength();
        field.setText(max ? text.slice(0, max) : text);
      }
    } else if (field instanceof PDFCheckBox) {
      if (value) field.check();
      else field.uncheck();
    } else if (field instanceof PDFRadioGroup || field instanceof PDFDropdown || field instanceof PDFOptionList) {
      if (value) field.select(String(value));
    }
  }
  // Scripts the built-in fonts cannot encode are drawn directly onto the page, after flattening
  // so that the field's own background does not cover them.
  const pages = doc.getPages();
  const pageOf = (widget: PDFDict) => {
    const ref = doc.context.getObjectRef(widget);
    const owner = pages.find((p) => p.node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.asArray().some((a) => a === ref));
    return owner ?? pages.find((p) => p.ref === widget.get(PDFName.of('P'))) ?? pages[0];
  };
  const drawn: { page: PDFPage; text: string; rect: { x: number; y: number; width: number; height: number } }[] = [];
  for (const { field, text } of images) {
    const target = form.getTextField(field);
    target.setText('');
    for (const widget of target.acroField.getWidgets()) {
      drawn.push({ page: pageOf(widget.dict), text, rect: widget.getRectangle() });
    }
  }
  const mustFlatten = options.flatten || images.length > 0;
  if (mustFlatten) form.flatten();
  for (const { page, text, rect } of drawn) {
    const size = Math.min(12, rect.height * 0.7);
    await kit.draw(page, text, { x: rect.x + 2, y: rect.y + (rect.height - size) / 2 + 2, size });
  }
  return {
    outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_filled.pdf`)],
    note: images.length && !options.flatten ? 'The form was flattened so that non-Latin text displays correctly.' : undefined,
  };
};

/** Adds fillable fields drawn in the editor. Field boxes are fractions of the displayed page. */
export const createForm: Engine = async ({ files, data, progress }) => {
  const [item] = files;
  const fields = ((data?.annotations ?? []) as Annotation[]).filter((a): a is Extract<Annotation, { type: 'field' }> => a.type === 'field');
  if (!fields.length) throw new Error('Draw at least one field on a page.');
  const { rgb } = await import('pdf-lib');
  const doc = await loadPdf(item.file);
  const form = doc.getForm();
  const view = await openPdf(item.file);
  const taken = new Set(form.getFields().map((f) => f.getName()));
  const look = { backgroundColor: rgb(0.93, 0.95, 1), borderColor: rgb(0.55, 0.6, 0.72), borderWidth: 1 };
  try {
    for (const [n, a] of fields.entries()) {
      progress((n / fields.length) * 90, 'Adding form fields');
      const source = await view.doc.getPage(a.page + 1);
      const viewport = source.getViewport({ scale: 1 });
      const page = doc.getPage(a.page);
      const [x, y] = viewport.convertToPdfPoint(a.x * viewport.width, (a.y + a.h) * viewport.height);
      const box = { x, y, width: a.w * viewport.width, height: a.h * viewport.height, rotate: degrees(source.rotate), ...look };
      // Names must be unique, and a dot would nest the field under another.
      const wanted = (a.name.trim() || `Field ${n + 1}`).replace(/\./g, '_');
      let name = wanted;
      for (let i = 2; taken.has(name); i++) name = `${wanted} ${i}`;
      taken.add(name);
      if (a.field === 'checkbox') {
        const box2 = form.createCheckBox(name);
        if (a.required) box2.enableRequired();
        box2.addToPage(page, box);
      } else if (a.field === 'dropdown') {
        const choices = (a.choices ?? '').split('\n').map((c) => c.trim()).filter(Boolean);
        if (!choices.length) throw new Error(`Add at least one choice to the dropdown "${a.name || name}".`);
        const list = form.createDropdown(name);
        list.addOptions(choices);
        if (a.required) list.enableRequired();
        list.addToPage(page, box);
      } else {
        const text = form.createTextField(name);
        if (a.multiline) text.enableMultiline();
        if (a.required) text.enableRequired();
        text.addToPage(page, box);
        // Auto size keeps any amount of text inside the box.
        text.setFontSize(0);
      }
    }
  } finally {
    await view.close();
  }
  return {
    outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_form.pdf`)],
    stats: [{ label: 'Fields', value: String(fields.length) }],
    note: 'Anyone can now fill this PDF in a PDF reader, or here with Fill PDF Forms.',
  };
};

export const compare: Engine = async ({ files, progress }) => {
  const [a, b] = files;
  const first = await openPdf(a.file);
  const second = await openPdf(b.file);
  const report = await PDFDocument.create();
  const kit = await createTextKit(report);
  try {
    const total = Math.max(first.doc.numPages, second.doc.numPages);
    const rows: { page: number; percent: number; added: string; removed: string }[] = [];
    // Overlays are kept as JPEG bytes, not canvases, so long documents fit in phone memory.
    const visuals: Uint8Array[] = [];
    for (let i = 1; i <= total; i++) {
      progress((i / total) * 88, `Comparing page ${i} of ${total}`);
      const result = await comparePage(first.doc, second.doc, i, 900);
      for (const c of [result.original, result.revised]) if (c) releaseCanvas(c);
      const words = diffWords(result.textA, result.textB);
      if (result.percent > 0 || words.added.length || words.removed.length) {
        rows.push({ page: i, percent: result.percent, added: words.added.join(' '), removed: words.removed.join(' ') });
        visuals.push(await canvasToBytes(result.overlay, 'image/jpeg', 0.85));
      }
      releaseCanvas(result.overlay);
    }

    let page = report.addPage([595.28, 841.89]);
    let y = 790;
    const write = async (text: string, size = 10, bold = false, tone = '#111111') => {
      for (const line of await kit.wrap(text, { size, bold }, 495)) {
        if (y < 55) {
          page = report.addPage([595.28, 841.89]);
          y = 790;
        }
        await kit.draw(page, line, { x: 50, y, size, bold, color: tone });
        y -= size * 1.5;
      }
    };
    await write('Comparison report', 18, true);
    y -= 6;
    await write(`Original: ${a.name} (${first.doc.numPages} pages)`);
    await write(`Revised: ${b.name} (${second.doc.numPages} pages)`);
    await write(rows.length ? `${rows.length} of ${total} page(s) differ.` : 'No differences were found.', 12, true);
    for (const r of rows) {
      y -= 8;
      await write(`Page ${r.page}: ${r.percent.toFixed(2)}% of the page changed visually`, 11, true);
      const cut = (s: string) => (s.length > 1500 ? `${s.slice(0, 1500)} ...` : s);
      if (r.removed) await write(`Removed: ${cut(r.removed)}`, 9, false, '#b42318');
      if (r.added) await write(`Added: ${cut(r.added)}`, 9, false, '#067647');
    }
    for (const [i, bytes] of visuals.entries()) {
      const jpg = await report.embedJpg(bytes);
      const p = report.addPage([595.28, 841.89]);
      const scale = Math.min(515 / jpg.width, 760 / jpg.height);
      await kit.draw(p, `Page ${rows[i].page}: changed areas in red`, { x: 40, y: 810, size: 11, bold: true });
      p.drawImage(jpg, { x: 40, y: 795 - jpg.height * scale, width: jpg.width * scale, height: jpg.height * scale });
    }
    return {
      outputs: [pdfOutput(await report.save(), 'comparison_report.pdf')],
      stats: [
        { label: 'Pages compared', value: String(total) },
        { label: 'Pages changed', value: String(rows.length) },
      ],
    };
  } finally {
    await first.close();
    await second.close();
  }
};
