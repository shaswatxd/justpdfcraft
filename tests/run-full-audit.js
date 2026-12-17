// End-to-end audit: runs every tool in a real browser and validates the downloaded output.
// Usage: npm run build && npm run test:e2e   (optional: node tests/run-full-audit.js merge-pdf ocr-pdf)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import XLSX from 'xlsx';
import * as docx from 'docx';
import PptxGenJS from 'pptxgenjs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'tests', 'output');
const FIX = path.join(OUT, 'fixtures');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(FIX, { recursive: true });
const fix = (name) => path.join(FIX, name);

/* ───────── Fixtures ───────── */
async function textPdf(name, pages, prefix) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`${prefix} page ${i}`, { x: 60, y: 760, size: 24, font });
    page.drawText(`Secret code ZEBRA${i} belongs here.`, { x: 60, y: 700, size: 14, font });
  }
  doc.setAuthor('Private Author');
  fs.writeFileSync(fix(name), await doc.save());
}

async function makeFixtures(browser) {
  await textPdf('five.pdf', 5, 'Alpha');
  await textPdf('two.pdf', 2, 'Bravo');

  const page = await browser.newPage({ viewport: { width: 1000, height: 420 } });
  await page.setContent(
    '<body style="margin:0;padding:60px;font:48px Arial;background:#fff">The quick brown fox jumps<br>over the lazy dog.<br><br>Invoice number 48213</body>'
  );
  await page.screenshot({ path: fix('scan.png') });
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.setContent('<body style="margin:0;background:linear-gradient(45deg,#123,#fc9,#2a7)"><canvas id=c width=1400 height=1000></canvas><script>const x=c.getContext("2d");for(let i=0;i<9000;i++){x.fillStyle=`hsl(${i%360} 60% 50% / .5)`;x.fillRect(Math.random()*1400,Math.random()*1000,30,30)}</script></body>');
  await page.screenshot({ path: fix('photo.png') });
  await page.close();

  const scanned = await PDFDocument.create();
  const img = await scanned.embedPng(fs.readFileSync(fix('scan.png')));
  scanned.addPage([500, 210]).drawImage(img, { x: 0, y: 0, width: 500, height: 210 });
  fs.writeFileSync(fix('scanned.pdf'), await scanned.save());

  const heavy = await PDFDocument.create();
  const photo = await heavy.embedPng(fs.readFileSync(fix('photo.png')));
  heavy.addPage([700, 500]).drawImage(photo, { x: 0, y: 0, width: 700, height: 500 });
  fs.writeFileSync(fix('heavy.pdf'), await heavy.save());

  const blank = await PDFDocument.load(fs.readFileSync(fix('two.pdf')));
  blank.insertPage(1, [595, 842]);
  fs.writeFileSync(fix('blanks.pdf'), await blank.save());

  const form = await PDFDocument.create();
  const fp = form.addPage([400, 300]);
  const acro = form.getForm();
  acro.createTextField('fullName').addToPage(fp, { x: 40, y: 200, width: 220, height: 24 });
  acro.createCheckBox('agree').addToPage(fp, { x: 40, y: 150, width: 18, height: 18 });
  fp.drawRectangle({ x: 10, y: 10, width: 20, height: 20, color: rgb(0, 0, 0) });
  fs.writeFileSync(fix('form.pdf'), await form.save());

  const rows = Array.from({ length: 120 }, (_, r) => Array.from({ length: 14 }, (_, c) => (r === 0 ? `Head${c + 1}` : `R${r}C${c + 1}`)));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Data');
  fs.writeFileSync(fix('big.xlsx'), XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }));

  const word = new docx.Document({
    sections: [{
      children: [
        new docx.Paragraph({ text: 'Project Report', heading: docx.HeadingLevel.HEADING_1 }),
        new docx.Paragraph(`${'A long sentence that must wrap across lines. '.repeat(30)}ENDMARKER`),
        new docx.Paragraph('नमस्ते दुनिया'),
        new docx.Paragraph({ text: 'First bullet', bullet: { level: 0 } }),
        new docx.Table({ rows: [new docx.TableRow({ children: ['Left cell', 'Right cell'].map((t) => new docx.TableCell({ children: [new docx.Paragraph(t)] })) })] }),
      ],
    }],
  });
  fs.writeFileSync(fix('report.docx'), await docx.Packer.toBuffer(word));

  const deck = new PptxGenJS();
  const s = deck.addSlide();
  s.addText('Quarterly Review', { x: 0.5, y: 0.5, w: 8, h: 1, fontSize: 32 });
  s.addImage({ data: `image/png;base64,${fs.readFileSync(fix('scan.png')).toString('base64')}`, x: 1, y: 2, w: 5, h: 2 });
  deck.addSlide().addText('Second slide body', { x: 1, y: 1, w: 6, h: 1 });
  fs.writeFileSync(fix('deck.pptx'), await deck.write({ outputType: 'nodebuffer' }));

  fs.writeFileSync(fix('page.html'), '<h1>Hello HTML</h1><p>Some <b>bold</b> text.</p><ul><li>One</li><li>Two</li></ul><table><tr><th>K</th><th>V</th></tr><tr><td>alpha</td><td>beta</td></tr></table><script>document.write("EVIL")</script>');
  fs.writeFileSync(fix('notes.md'), '# Notes Title\n\nSome **markdown** text.\n\n- item one\n- item two\n\n```\ncode block\n```\n');
  fs.writeFileSync(fix('long.txt'), `${'word '.repeat(80)}TAILWORD\nहिन्दी पंक्ति\n`);
  // Pages carrying each possible /Rotate value, as produced by many scanners.
  const rotated = await PDFDocument.create();
  const rf = await rotated.embedFont(StandardFonts.Helvetica);
  for (const angle of [90, 180, 270]) {
    const rp = rotated.addPage([595, 842]);
    rp.drawText(`ORIG${angle}`, { x: 250, y: 420, size: 24, font: rf });
    rp.setRotation({ type: 'degrees', angle });
  }
  fs.writeFileSync(fix('rotated.pdf'), await rotated.save());

  // One resource list shared by two pages: redacting page 1 must not leave its picture behind.
  const shared = await PDFDocument.create();
  const secret = await shared.embedPng(fs.readFileSync(fix('scan.png')));
  const p1 = shared.addPage([500, 210]);
  p1.drawImage(secret, { x: 0, y: 0, width: 500, height: 210 });
  const p2 = shared.addPage([500, 210]);
  await shared.flush();
  p2.node.set(PDFName.of('Resources'), p1.node.get(PDFName.of('Resources')));
  fs.writeFileSync(fix('shared.pdf'), await shared.save());

  // Scanned pages stored sideways, for OCR placement.
  const turned = await PDFDocument.create();
  const scanImage = await turned.embedPng(fs.readFileSync(fix('scan.png')));
  const tp = turned.addPage([210, 500]);
  tp.drawImage(scanImage, { x: 210, y: 0, width: 500, height: 210, rotate: { type: 'degrees', angle: 90 } });
  tp.setRotation({ type: 'degrees', angle: 90 });
  fs.writeFileSync(fix('scan-rotated.pdf'), await turned.save());

  const hindi = await browser.newPage({ viewport: { width: 1000, height: 300 } });
  await hindi.setContent('<meta charset="utf-8"><body style="margin:0;padding:60px;font:56px sans-serif">भारत एक महान देश है</body>');
  await hindi.screenshot({ path: fix('hindi.png') });
  await hindi.close();

  // Realistic damage: the cross-reference table and trailer are gone.
  const plain = Buffer.from(await (await PDFDocument.load(fs.readFileSync(fix('five.pdf')))).save({ useObjectStreams: false }));
  fs.writeFileSync(fix('broken.pdf'), plain.subarray(0, plain.lastIndexOf('\nxref')));
}

/* ───────── Output inspection ───────── */
/** Text runs with their on-screen position (fractions of the page) and reading angle. */
async function placed(buffer) {
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), verbosity: 0 });
  const doc = await task.promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    const view = p.getViewport({ scale: 1 });
    for (const item of (await p.getTextContent()).items) {
      if (!item.str.trim()) continue;
      const m = pdfjs.Util.transform(view.transform, item.transform);
      out.push({ page: i, text: item.str, x: m[4] / view.width, y: m[5] / view.height, angle: Math.round((Math.atan2(m[1], m[0]) * 180) / Math.PI) });
    }
  }
  await task.destroy();
  return out;
}
async function readPdf(buffer, password) {
  const task = pdfjs.getDocument({ data: new Uint8Array(buffer), password, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  const sizes = [];
  const rotations = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i);
    pages.push((await p.getTextContent()).items.map((t) => t.str).join(' ').replace(/\s+/g, ' '));
    const v = p.getViewport({ scale: 1 });
    sizes.push([Math.round(v.width), Math.round(v.height)]);
    rotations.push(p.rotate);
  }
  const meta = await doc.getMetadata();
  await task.destroy();
  return { count: pages.length, pages, text: pages.join('\n'), sizes, rotations, meta };
}
const zipNames = async (buffer) => Object.keys((await JSZip.loadAsync(buffer)).files);
const zipText = async (buffer, file) => (await JSZip.loadAsync(buffer)).file(file).async('text');
const pdfCheck = (fn) => async (out) => fn(await readPdf(out.buffer), out);

async function hasImage(buffer, width, height) {
  const doc = await PDFDocument.load(buffer);
  return doc.context.enumerateIndirectObjects().some(([, obj]) => {
    const w = obj.dict?.get(PDFName.of('Width'))?.asNumber?.();
    const h = obj.dict?.get(PDFName.of('Height'))?.asNumber?.();
    return w === width && h === height;
  });
}

/* ───────── Interactions ───────── */
const opt = (name) => (page) => page.getByRole('radio', { name, exact: true }).click();
const fill = (key, value) => (page) => page.locator(`#opt-${key}`).fill(String(value));
const steps = (...list) => async (page) => {
  for (const step of list) await step(page);
};
const pickPages = (...numbers) => async (page) => {
  for (const n of numbers) await page.getByRole('button', { name: `Page ${n}`, exact: true }).click();
};
async function dragOnPage(page, from, to) {
  const stage = page.getByTestId('editor-page');
  await stage.locator('img').first().waitFor();
  await stage.scrollIntoViewIfNeeded();
  const b = await stage.boundingBox();
  await page.mouse.move(b.x + b.width * from[0], b.y + b.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * to[0], b.y + b.height * to[1], { steps: 8 });
  await page.mouse.up();
}

const CASES = [
  { id: 'merge-pdf', files: ['five.pdf', 'two.pdf'], check: pdfCheck((p) => assert.equal(p.count, 7)) },
  { id: 'split-pdf', files: ['five.pdf'], setup: fill('ranges', '1-2, 3-5'), check: async (o) => assert.equal((await zipNames(o.buffer)).length, 2) },
  { id: 'organize-pdf', files: ['five.pdf'], setup: (p) => p.getByRole('button', { name: 'Delete page 1', exact: true }).click(), check: pdfCheck((p) => { assert.equal(p.count, 4); assert.match(p.pages[0], /page 2/); }) },
  { id: 'rotate-pdf', files: ['two.pdf'], check: pdfCheck((p) => assert.deepEqual(p.rotations, [90, 90])) },
  { id: 'remove-pages', files: ['five.pdf'], setup: pickPages(2, 3), check: pdfCheck((p) => { assert.equal(p.count, 3); assert.doesNotMatch(p.text, /ZEBRA2/); }) },
  { id: 'extract-pages', files: ['five.pdf'], setup: pickPages(4), check: pdfCheck((p) => { assert.equal(p.count, 1); assert.match(p.text, /ZEBRA4/); }) },
  { id: 'alternate-mix', files: ['five.pdf', 'two.pdf'], check: pdfCheck((p) => { assert.equal(p.count, 7); assert.match(p.pages[1], /Bravo page 1/); }) },
  { id: 'reverse-pages', files: ['five.pdf'], check: pdfCheck((p) => assert.match(p.pages[0], /page 5/)) },
  { id: 'crop-pdf', files: ['two.pdf'], check: pdfCheck((p) => assert.deepEqual(p.sizes[0], [536, 758])) },
  { id: 'resize-pdf', files: ['heavy.pdf'], check: pdfCheck((p) => assert.deepEqual(p.sizes[0], [842, 595])) },
  { id: 'nup-pdf', files: ['five.pdf'], check: pdfCheck((p) => { assert.equal(p.count, 2); assert.match(p.pages[0], /page 4/); }) },
  { id: 'compress-pdf', files: ['heavy.pdf'], setup: (p) => p.getByRole('radio', { name: /^Strong/ }).click(), check: pdfCheck((p, o) => assert.ok(o.buffer.length < fs.statSync(fix('heavy.pdf')).size * 0.7, `size ${o.buffer.length}`)) },
  { id: 'ocr-pdf', files: ['scanned.pdf'], timeout: 90000, check: pdfCheck((p) => { assert.match(p.text, /quick\s+brown\s+fox/i); assert.match(p.text, /48213/); }) },
  { id: 'repair-pdf', files: ['broken.pdf'], check: pdfCheck((p) => { assert.equal(p.count, 5); assert.match(p.text, /ZEBRA5/); }) },
  { id: 'grayscale-pdf', files: ['two.pdf'], check: pdfCheck((p) => assert.equal(p.count, 2)) },
  { id: 'flatten-pdf', files: ['form.pdf'], check: async (o) => assert.equal((await PDFDocument.load(o.buffer)).getForm().getFields().length, 0) },
  { id: 'remove-blank-pages', files: ['blanks.pdf'], check: pdfCheck((p) => assert.equal(p.count, 2)) },
  { id: 'jpg-to-pdf', files: ['scan.png', 'photo.png'], check: pdfCheck((p) => assert.equal(p.count, 2)) },
  { id: 'scan-to-pdf', files: ['scan.png'], check: pdfCheck((p) => assert.equal(p.count, 1)) },
  { id: 'word-to-pdf', files: ['report.docx'], check: pdfCheck((p) => { for (const w of [/Project Report/, /ENDMARKER/, /First bullet/, /Right cell/]) assert.match(p.text, w); }) },
  { id: 'excel-to-pdf', files: ['big.xlsx'], check: pdfCheck((p) => { for (const w of ['R119C1', 'R119C14', 'Head14']) assert.ok(p.text.includes(w), w); }) },
  { id: 'powerpoint-to-pdf', files: ['deck.pptx'], check: pdfCheck((p) => { assert.equal(p.count, 2); assert.match(p.text, /Quarterly Review/); assert.match(p.text, /Second slide body/); }) },
  { id: 'html-to-pdf', files: ['page.html'], check: pdfCheck((p) => { assert.match(p.text, /Hello HTML/); assert.match(p.text, /beta/); assert.doesNotMatch(p.text, /EVIL/); }) },
  { id: 'markdown-to-pdf', files: ['notes.md'], check: pdfCheck((p) => { assert.match(p.text, /Notes Title/); assert.match(p.text, /code block/); }) },
  { id: 'text-to-pdf', files: ['long.txt'], check: pdfCheck((p) => assert.match(p.text, /TAILWORD/)) },
  { id: 'pdf-to-jpg', files: ['two.pdf'], check: async (o) => { const n = await zipNames(o.buffer); assert.equal(n.length, 2); assert.match(n[0], /\.jpg$/); } },
  { id: 'pdf-to-word', files: ['two.pdf'], check: async (o) => assert.match(await zipText(o.buffer, 'word/document.xml'), /ZEBRA2/) },
  { id: 'pdf-to-excel', files: ['two.pdf'], check: (o) => { const b = XLSX.read(o.buffer); assert.equal(b.SheetNames.length, 2); assert.match(XLSX.utils.sheet_to_csv(b.Sheets['Page 2']), /ZEBRA2/); } },
  { id: 'pdf-to-powerpoint', files: ['two.pdf'], check: async (o) => { assert.match(o.name, /\.pptx$/); const n = await zipNames(o.buffer); assert.ok(n.includes('ppt/slides/slide2.xml')); } },
  { id: 'pdf-to-text', files: ['two.pdf'], check: (o) => assert.match(o.buffer.toString(), /ZEBRA2/) },
  { id: 'pdf-to-markdown', files: ['two.pdf'], check: (o) => assert.match(o.buffer.toString(), /^#+ Alpha|Bravo page 1/m) },
  { id: 'extract-images', files: ['heavy.pdf'], check: (o) => assert.equal(o.buffer.subarray(1, 4).toString(), 'PNG') },
  { id: 'pdf-to-pdfa', files: ['two.pdf'], check: pdfCheck((p) => assert.equal(p.count, 2)) },
  {
    id: 'edit-pdf', files: ['two.pdf'],
    setup: steps(
      (p) => p.getByRole('button', { name: 'Text', exact: true }).click(),
      async (p) => { await dragOnPage(p, [0.2, 0.5], [0.2, 0.5]); await p.getByLabel('Text content').fill('ADDEDTEXT'); },
      (p) => p.getByRole('button', { name: 'Highlight', exact: true }).click(),
      (p) => dragOnPage(p, [0.1, 0.1], [0.5, 0.2]),
      (p) => p.getByRole('button', { name: 'Draw', exact: true }).click(),
      (p) => dragOnPage(p, [0.3, 0.7], [0.6, 0.8])
    ),
    check: pdfCheck((p) => assert.match(p.pages[0], /ADDEDTEXT/)),
  },
  {
    id: 'sign-pdf', files: ['two.pdf'],
    setup: async (p) => {
      await p.getByTestId('editor-page').waitFor();
      await p.getByRole('button', { name: 'Signature', exact: true }).click();
      const c = p.getByLabel('Signature area');
      const b = await c.boundingBox();
      await p.mouse.move(b.x + 40, b.y + 60);
      await p.mouse.down();
      await p.mouse.move(b.x + 220, b.y + 100, { steps: 10 });
      await p.mouse.up();
      await p.getByRole('button', { name: 'Use signature' }).click();
    },
    check: pdfCheck((p, o) => { assert.equal(p.count, 2); assert.ok(o.buffer.includes('/Image')); }),
  },
  {
    id: 'redact-pdf', files: ['two.pdf'],
    setup: async (p) => {
      await p.getByLabel('Find text to redact').fill('ZEBRA1');
      await p.getByRole('button', { name: 'Mark all matches' }).click();
      await p.getByText(/Marked \d/).waitFor();
    },
    check: pdfCheck((p) => { assert.equal(p.count, 2); assert.doesNotMatch(p.text, /ZEBRA1/); assert.match(p.text, /ZEBRA2/); }),
  },
  {
    id: 'fill-forms', files: ['form.pdf'],
    setup: async (p) => { await p.getByLabel('fullName').fill('Asha Verma'); await p.getByLabel('agree').check(); },
    check: async (o) => { const f = (await PDFDocument.load(o.buffer)).getForm(); assert.equal(f.getTextField('fullName').getText(), 'Asha Verma'); assert.ok(f.getCheckBox('agree').isChecked()); },
  },
  {
    id: 'create-form', files: ['two.pdf'],
    setup: async (p) => {
      await p.getByTestId('editor-page').waitFor();
      await dragOnPage(p, [0.2, 0.3], [0.2, 0.3]);
    },
    check: async (o) => {
      const f = (await PDFDocument.load(o.buffer)).getForm();
      assert.ok(f.getFields().length >= 1, 'at least one form field created');
    },
  },
  {
    id: 'letterhead-pdf', files: ['two.pdf'],
    setup: (p) => p.locator('#lh-file').setInputFiles(fix('five.pdf')),
    check: pdfCheck((p) => { assert.equal(p.count, 2); assert.match(p.pages[0], /Alpha page 1/); assert.match(p.pages[0], /Bravo page 1/); }),
  },
  {
    id: 'compress-pdf', label: 'compress (60 KB target)', files: ['heavy.pdf'], timeout: 45000,
    setup: steps((p) => p.getByRole('radio', { name: /^Target size/ }).click(), fill('targetKb', '60'), (p) => p.getByLabel('Turn pages into images if needed').check()),
    check: async (o) => {
      assert.ok(o.buffer.length <= 60 * 1024, `expected <= 60 KB, got ${Math.round(o.buffer.length / 1024)} KB`);
      const p = await readPdf(o.buffer);
      assert.equal(p.count, 1);
    },
  },
  { id: 'watermark-pdf', files: ['two.pdf'], setup: fill('text', 'WMTEST'), check: pdfCheck((p) => assert.match(p.pages[1], /WMTEST/)) },
  { id: 'page-numbers', files: ['five.pdf'], check: pdfCheck((p) => assert.match(p.pages[4], /Page 5 of 5/)) },
  { id: 'header-footer', files: ['two.pdf'], setup: fill('headerLeft', 'HDR {file}'), check: pdfCheck((p) => assert.match(p.pages[1], /HDR two/)) },
  { id: 'bates-numbering', files: ['two.pdf', 'five.pdf'], check: async (o) => { const z = await JSZip.loadAsync(o.buffer); const last = await readPdf(await z.file('five_bates.pdf').async('nodebuffer')); assert.match(last.pages[0], /DOC-000003/); } },
  { id: 'qr-stamp', files: ['two.pdf'], setup: fill('content', 'https://justpdfcraft.xyz'), check: pdfCheck((p, o) => assert.ok(o.buffer.includes('/Image'))) },
  { id: 'invert-pdf', files: ['two.pdf'], check: pdfCheck((p) => assert.match(p.text, /ZEBRA2/)) },
  { id: 'protect-pdf', files: ['two.pdf'], setup: steps(fill('password', 'S3cret!pass'), fill('confirm', 'S3cret!pass')), check: async (o) => { await assert.rejects(readPdf(o.buffer)); assert.equal((await readPdf(o.buffer, 'S3cret!pass')).count, 2); fs.writeFileSync(fix('locked.pdf'), o.buffer); } },
  { id: 'unlock-pdf', files: ['locked.pdf'], setup: fill('password', 'S3cret!pass'), check: pdfCheck((p) => assert.match(p.text, /ZEBRA2/)) },
  { id: 'sanitize-pdf', files: ['two.pdf'], check: pdfCheck((p, o) => { assert.ok(!p.meta.info.Author); assert.ok(!o.buffer.includes('Private Author')); }) },
  { id: 'edit-metadata', files: ['two.pdf'], setup: (p) => p.locator('#meta-title').fill('My New Title'), check: pdfCheck((p) => assert.equal(p.meta.info.Title, 'My New Title')) },
  { id: 'compare-pdf', files: ['five.pdf', 'two.pdf'], setup: (p) => p.getByTestId('compare-summary').waitFor(), check: pdfCheck((p) => assert.match(p.text, /Comparison report/)) },
];

/* Stamps must appear upright and in the chosen spot whatever the page rotation is. */
const upright = (word, at) => async (o) => {
  const hits = (await placed(o.buffer)).filter((t) => t.text.includes(word));
  assert.equal(new Set(hits.map((h) => h.page)).size, 3, `${word} on every page`);
  for (const h of hits) {
    assert.equal(h.angle, 0, `page ${h.page} angle ${h.angle}`);
    assert.ok(Math.abs(h.x - at[0]) < 0.12 && Math.abs(h.y - at[1]) < 0.08, `page ${h.page} at ${h.x.toFixed(2)},${h.y.toFixed(2)}`);
  }
};
/* Re-laid pages must keep the reading direction the source page showed. */
const keepsDirection = async (o) => {
  const before = await placed(fs.readFileSync(fix('rotated.pdf')));
  const after = await placed(o.buffer);
  for (const b of before) {
    const a = after.find((t) => t.text === b.text);
    assert.ok(a, `${b.text} kept`);
    assert.equal(Math.abs(a.angle), Math.abs(b.angle), `${b.text} angle`);
    assert.ok(a.x > 0 && a.x < 1 && a.y > 0 && a.y < 1, `${b.text} on the sheet at ${a.x.toFixed(2)},${a.y.toFixed(2)}`);
  }
};
CASES.push(
  { id: 'page-numbers', label: 'page-numbers (rotated)', files: ['rotated.pdf'], check: upright('of 3', [0.43, 0.96]) },
  { id: 'watermark-pdf', label: 'watermark (rotated)', files: ['rotated.pdf'], setup: steps(fill('text', 'MARK'), fill('rotation', 0)), check: upright('MARK', [0.36, 0.52]) },
  { id: 'header-footer', label: 'header-footer (rotated)', files: ['rotated.pdf'], setup: fill('headerLeft', 'TOPLEFT'), check: upright('TOPLEFT', [0.06, 0.05]) },
  {
    id: 'edit-pdf', label: 'edit-pdf (rotated)', files: ['rotated.pdf'],
    setup: steps(
      (p) => p.getByRole('button', { name: 'Text', exact: true }).click(),
      async (p) => {
        await dragOnPage(p, [0.2, 0.3], [0.2, 0.3]);
        await p.getByLabel('Text content').fill('EDITED');
        await p.getByLabel('On every page').check();
      }
    ),
    check: upright('EDITED', [0.2, 0.31]),
  },
  { id: 'resize-pdf', label: 'resize (rotated)', files: ['rotated.pdf'], check: keepsDirection },
  { id: 'nup-pdf', label: 'nup (rotated)', files: ['rotated.pdf'], check: keepsDirection }
);

CASES.push(
  {
    id: 'redact-pdf', label: 'redact (shared resources)', files: ['shared.pdf'],
    setup: steps((p) => dragOnPage(p, [0.05, 0.05], [0.95, 0.95])),
    // Both pages are rebuilt, so only their two fresh images may remain.
    check: async (o) => assert.ok(!(await hasImage(o.buffer, 1000, 420)), 'original picture still inside the file'),
  },
  {
    id: 'ocr-pdf', label: 'ocr (rotated scan)', files: ['scan-rotated.pdf'], timeout: 90000,
    check: async (o) => {
      const hit = (await placed(o.buffer)).find((t) => /quick/i.test(t.text));
      assert.ok(hit, 'word found');
      assert.equal(hit.angle, 0);
      assert.ok(hit.x > 0.05 && hit.x < 0.45 && hit.y > 0.1 && hit.y < 0.5, `at ${hit.x.toFixed(2)},${hit.y.toFixed(2)}`);
    },
  },
  {
    id: 'ocr-pdf', label: 'ocr (hindi image to text)', files: ['hindi.png'], timeout: 90000,
    setup: steps(opt('हिन्दी'), opt('Text')),
    check: (o) => assert.match(o.buffer.toString('utf8'), /भारत/),
  }
);

/* ───────── Runner ───────── */
const only = process.argv.slice(2);
const server = await preview({ root, preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const BASE = 'http://localhost:4179';
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge', headless: true });
const results = [];
const external = new Set();
const consoleErrors = [];

const record = (name, error) => {
  results.push({ name, ok: !error, error });
  console.log(`${error ? 'FAIL' : 'PASS'}  ${name}${error ? `  -> ${error}` : ''}`);
};

try {
  await makeFixtures(browser);
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
  context.on('request', (r) => {
    const url = r.url();
    if (/^https?:/.test(url) && !url.startsWith(BASE)) external.add(url);
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(`${page.url()}: ${m.text()}`));

  const registered = await (async () => {
    await page.goto(BASE);
    return page.locator('footer a[href^="/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href').slice(1)).filter((id) => id && id !== 'privacy'));
  })();
  const covered = new Set([...CASES.map((c) => c.id), 'handwriting']);
  record('every tool has a test', registered.filter((id) => !covered.has(id)).join(', ') || null);

  for (const test of CASES.filter((c) => !only.length || only.includes(c.id))) {
    try {
      await page.goto(`${BASE}/${test.id}`);
      await page.getByTestId('file-input').setInputFiles(test.files.map(fix));
      await test.setup?.(page);
      const run = page.getByTestId('run');
      await run.click({ timeout: 20000 });
      const alert = page.getByRole('alert');
      await page.getByTestId('result').or(alert).first().waitFor({ timeout: test.timeout ?? 30000 });
      if (await alert.count()) throw new Error(await alert.innerText());
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('result').getByRole('button', { name: /^Download( all as ZIP)?$/ }).click(),
      ]);
      const target = path.join(OUT, `${test.id}__${download.suggestedFilename()}`);
      await download.saveAs(target);
      await test.check({ buffer: fs.readFileSync(target), name: download.suggestedFilename() });
      record(test.label ?? test.id);
    } catch (e) {
      await page.screenshot({ path: path.join(OUT, `fail-${test.id}.png`) }).catch(() => {});
      record(test.label ?? test.id, e.message.split('\n').slice(0, 4).join(' | '));
    }
  }

  if (!only.length) {
    try {
      await page.goto(`${BASE}/handwriting`);
      await page.getByRole('button', { name: /Generate Handwritten/ }).click();
      await page.getByRole('button', { name: 'Download PDF' }).waitFor({ timeout: 30000 });
      record('handwriting');
    } catch (e) {
      record('handwriting', e.message.split('\n')[0]);
    }

    try {
      await page.goto(BASE);
      await page.getByTestId('smart-input').setInputFiles(fix('two.pdf'));
      await page.getByRole('dialog').getByRole('button', { name: 'Compress PDF' }).click();
      await page.getByTestId('run').waitFor();
      await page.getByText('2 pages').waitFor();
      await page.goto(BASE);
      await page.getByRole('searchbox').fill('redact');
      await page.getByRole('searchbox').press('Enter');
      await page.waitForURL(/\/redact-pdf$/);
      await page.getByRole('banner').getByRole('button', { name: 'Search tools' }).click();
      await page.getByRole('dialog').getByLabel('Search tools').fill('merge');
      await page.getByRole('dialog').getByLabel('Search tools').press('Enter');
      await page.waitForURL(/\/merge-pdf$/);
      record('home drop and search');
    } catch (e) {
      record('home drop and search', e.message.split('\n')[0]);
    }

    // Every tool has its own crawlable page; old hash links and in-app navigation still work.
    try {
      for (const id of covered) {
        const html = await (await page.request.get(`${BASE}/${id}`)).text();
        assert.ok(html.includes(`<link rel="canonical" href="https://justpdfcraft.xyz/${id}" />`), `${id} canonical`);
        assert.match(html, /<h1[^>]*>[^<]+<\/h1>[\s\S]*How to use/, `${id} content`);
      }
      const sitemap = await (await page.request.get(`${BASE}/sitemap.xml`)).text();
      assert.equal(sitemap.match(/<loc>/g).length, covered.size + 2);
      record('prerendered pages and sitemap');
    } catch (e) {
      record('prerendered pages and sitemap', e.message.split('\n')[0]);
    }

    try {
      await page.goto(`${BASE}/#compress-pdf`);
      await page.waitForURL(/\/compress-pdf$/);
      await page.getByRole('heading', { level: 1, name: 'Compress PDF' }).waitFor();
      await page.evaluate(() => (window.stayed = true));
      await page.locator('footer a[href="/split-pdf"]').click();
      await page.getByRole('heading', { level: 1, name: 'Split PDF' }).waitFor();
      assert.match(await page.title(), /^Split PDF/);
      await page.goBack();
      await page.getByRole('heading', { level: 1, name: 'Compress PDF' }).waitFor();
      assert.ok(await page.evaluate(() => window.stayed), 'navigation reloaded the page');
      await page.goto(`${BASE}/no-such-tool`);
      await page.getByRole('heading', { name: 'That page does not exist' }).waitFor();
      record('routing, old links and not found');
    } catch (e) {
      record('routing, old links and not found', e.message.split('\n')[0]);
    }

    // Offline: with the service worker installed, a tool must work with the network off.
    try {
      const offline = await browser.newContext({ acceptDownloads: true });
      const p = await offline.newPage();
      await p.goto(BASE);
      await p.evaluate(() => navigator.serviceWorker.ready);
      await p.waitForFunction(() => !!navigator.serviceWorker.controller);
      await offline.setOffline(true);
      await p.reload();
      await p.goto(`${BASE}/merge-pdf`);
      await p.getByTestId('file-input').setInputFiles([fix('two.pdf'), fix('five.pdf')]);
      await p.getByTestId('run').click();
      await p.getByTestId('result').waitFor({ timeout: 20000 });
      await offline.close();
      record('works offline');
    } catch (e) {
      record('works offline', e.message.split('\n')[0]);
    }

    // Round 7: chain multiple tools one after another on a single file via "Continue with this file".
    try {
      await page.goto(`${BASE}/compress-pdf`);
      await page.getByTestId('file-input').setInputFiles(fix('five.pdf'));
      await page.getByTestId('run').click();
      await page.getByTestId('result').waitFor({ timeout: 20000 });

      await page.getByRole('button', { name: /Watermark/ }).click();
      await page.waitForURL(/\/watermark-pdf$/);
      await fill('text', 'CHAIN7')(page);
      await page.getByTestId('run').click();
      await page.getByTestId('result').waitFor({ timeout: 20000 });

      await page.getByRole('button', { name: /Page Numbers/ }).click();
      await page.waitForURL(/\/page-numbers$/);
      await page.getByTestId('run').click();
      await page.getByTestId('result').waitFor({ timeout: 20000 });

      await page.getByRole('button', { name: /Protect PDF/ }).click();
      await page.waitForURL(/\/protect-pdf$/);
      await fill('password', 'Chain7!Pass')(page);
      await fill('confirm', 'Chain7!Pass')(page);
      await page.getByTestId('run').click();
      await page.getByTestId('result').waitFor({ timeout: 20000 });

      const dlPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download', exact: true }).click();
      const dl = await dlPromise;
      const outBuf = fs.readFileSync(await dl.path());
      const unlocked = await readPdf(outBuf, 'Chain7!Pass');
      assert.equal(unlocked.count, 5);
      assert.match(unlocked.pages[4], /CHAIN7/);
      assert.match(unlocked.pages[4], /Page 5 of 5/);
      record('multi-tool chain (Round 7)');
    } catch (e) {
      record('multi-tool chain (Round 7)', e.message.split('\n')[0]);
    }
  }

  record('no third-party requests', [...external].slice(0, 5).join(', ') || null);
  record('no console errors', consoleErrors.slice(0, 8).join('\n   ') || null);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
process.exit(failed ? 1 : 0);
