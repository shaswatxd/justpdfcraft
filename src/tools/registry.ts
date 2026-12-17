import {
  Archive, ArrowDownUp, Combine, Contrast, Crop, EyeOff, FileArchive, FileCode, FileDown, FileImage, FileOutput,
  FilePlus2, FileSpreadsheet, FileText, FileType, FormInput, GitCompare, Grid2x2, Hash, Images, ImagePlus, Layers,
  LayoutGrid, Lock, Moon, NotebookPen, PanelTop, PenLine, PencilRuler, Presentation, QrCode, RotateCw, Scaling,
  ScanLine, ScanText, Scissors, ShieldCheck, Shuffle, Signature, SquareDashed, Stamp, Tags, Trash2, Unlock,
  Wrench, ListOrdered, ScrollText, TextCursorInput,
} from 'lucide-react';
import type { CategoryId, Field, Tool } from '../lib/types';

export const CATEGORIES: { id: CategoryId; name: string; blurb: string; color: string }[] = [
  { id: 'organize', name: 'Organize', blurb: 'Merge, split and arrange pages', color: '#2438c9' },
  { id: 'optimize', name: 'Optimize', blurb: 'Smaller, cleaner, repaired files', color: '#0f766a' },
  { id: 'convert-to-pdf', name: 'Convert to PDF', blurb: 'Office, images and web content', color: '#a65f00' },
  { id: 'convert-from-pdf', name: 'Convert from PDF', blurb: 'Take your content back out', color: '#0a6c9e' },
  { id: 'edit', name: 'Edit & Sign', blurb: 'Annotate, sign, stamp and fill', color: '#7b3aa6' },
  { id: 'security', name: 'Security', blurb: 'Protect, redact and verify', color: '#b83221' },
];

export const categoryOf = (id: CategoryId) => CATEGORIES.find((c) => c.id === id)!;

const PDF = '.pdf,application/pdf';
const IMAGES = '.jpg,.jpeg,.png,.webp,.bmp,.gif,image/jpeg,image/png,image/webp,image/bmp,image/gif';

/* Reusable fields */
const opts = (...pairs: (string | [string | number, string, string?])[]) =>
  pairs.map((p) => (typeof p === 'string' ? { value: p, label: p } : { value: p[0], label: p[1], hint: p[2] }));

const pagesField = (label = 'Pages', def = 'all'): Field => ({
  key: 'pages', label, type: 'text', default: def, placeholder: 'all, 1-3, 5, odd, even',
});
const position = (def: string): Field => ({ key: 'position', label: 'Position', type: 'position', default: def });
const paperField = (def = 'a4'): Field => ({
  key: 'paper', label: 'Paper size', type: 'select', default: def,
  choices: opts(['a4', 'A4'], ['letter', 'US Letter'], ['legal', 'US Legal'], ['a3', 'A3'], ['a5', 'A5']),
});
const orientationField = (def = 'portrait', auto = false): Field => ({
  key: 'orientation', label: 'Orientation', type: 'segmented', default: def,
  choices: opts(...(auto ? [['auto', 'Auto'] as [string, string]] : []), ['portrait', 'Portrait'], ['landscape', 'Landscape']),
});
const layoutFields = (o: { size?: number; orientation?: string; family?: string; numbers?: boolean } = {}): Field[] => [
  paperField(),
  orientationField(o.orientation ?? 'portrait'),
  {
    key: 'family', label: 'Font', type: 'segmented', default: o.family ?? 'sans',
    choices: opts(['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']),
  },
  { key: 'fontSize', label: 'Text size', type: 'slider', default: o.size ?? 11, min: 7, max: 18, suffix: 'pt' },
  { key: 'margin', label: 'Margin', type: 'slider', default: 48, min: 18, max: 90, suffix: 'pt' },
  { key: 'pageNumbers', label: 'Add page numbers', type: 'toggle', default: o.numbers ?? false },
];

const needsPages = (o: Record<string, any>) =>
  String(o.pages ?? '').trim() ? null : 'Select at least one page.';

export const TOOLS: Tool[] = [
  /* ───────────── Organize ───────────── */
  {
    id: 'merge-pdf', title: 'Merge PDF', category: 'organize', icon: Combine, badge: 'Popular',
    description: 'Combine several PDFs into one, in exactly the order you want.',
    keywords: 'join combine append jodo', accept: PDF, multiple: true, minFiles: 2, action: 'Merge files',
    fields: [
      { key: 'bookmarks', label: 'Add a bookmark for each file', type: 'toggle', default: true, help: 'Lets readers jump to each file from the bookmarks panel.' },
      { key: 'padToEven', label: 'Start each file on a new sheet (duplex)', type: 'toggle', default: false },
    ],
    load: async () => (await import('../engines/pages')).merge,
  },
  {
    id: 'split-pdf', title: 'Split PDF', category: 'organize', icon: Scissors, badge: 'Popular',
    description: 'Split by ranges, every N pages, or into parts under a size limit.',
    keywords: 'separate divide cut burst', accept: PDF, action: 'Split PDF', workspace: 'select-pages', pagesKey: 'ranges',
    fields: [
      { key: 'mode', label: 'Split by', type: 'segmented', default: 'ranges', choices: opts(['ranges', 'Ranges'], ['every', 'Every N'], ['size', 'File size']) },
      { key: 'ranges', label: 'Ranges (each comma part becomes a file)', type: 'text', default: '', placeholder: '1-3, 4-6, 9', showIf: (o) => o.mode === 'ranges' },
      { key: 'mergeRanges', label: 'Put all ranges into one file', type: 'toggle', default: false, showIf: (o) => o.mode === 'ranges' },
      { key: 'every', label: 'Pages per file', type: 'number', default: 1, min: 1, showIf: (o) => o.mode === 'every' },
      { key: 'maxMb', label: 'Maximum size per file', type: 'number', default: 5, min: 0.1, step: 0.5, suffix: 'MB', showIf: (o) => o.mode === 'size' },
    ],
    validate: (o) => (o.mode === 'ranges' && !String(o.ranges).trim() ? 'Click pages or type a range.' : null),
    load: async () => (await import('../engines/pages')).split,
  },
  {
    id: 'organize-pdf', title: 'Organize Pages', category: 'organize', icon: LayoutGrid,
    description: 'Drag to reorder, rotate, duplicate, delete or insert pages from multiple PDFs.',
    keywords: 'reorder rearrange sort arrange', accept: PDF, multiple: true, workspace: 'organize', action: 'Save PDF',
    validate: (_o, _f, d) => (d?.pages?.length ? null : 'Keep at least one page.'),
    load: async () => (await import('../engines/pages')).organize,
  },
  {
    id: 'rotate-pdf', title: 'Rotate PDF', category: 'organize', icon: RotateCw,
    description: 'Permanently rotate all or selected pages, for one file or many.',
    keywords: 'turn orientation sideways', accept: PDF, batch: true, action: 'Rotate', preview: true,
    fields: [
      { key: 'angle', label: 'Rotation', type: 'segmented', default: 90, choices: opts([90, '90° right'], [180, '180°'], [270, '90° left']) },
      pagesField(),
    ],
    load: async () => (await import('../engines/pages')).rotate,
  },
  {
    id: 'remove-pages', title: 'Remove Pages', category: 'organize', icon: Trash2,
    description: 'Click the pages you do not want and delete them.',
    keywords: 'delete drop', accept: PDF, workspace: 'select-pages', pagesKey: 'pages', action: 'Remove pages',
    fields: [pagesField('Pages to remove', '')], validate: needsPages,
    load: async () => (await import('../engines/pages')).removePages,
  },
  {
    id: 'extract-pages', title: 'Extract Pages', category: 'organize', icon: FileOutput,
    description: 'Pull selected pages into a new PDF, or one PDF per page.',
    keywords: 'copy pull select', accept: PDF, workspace: 'select-pages', pagesKey: 'pages', action: 'Extract pages',
    fields: [pagesField('Pages to extract', ''), { key: 'separate', label: 'One file per page', type: 'toggle', default: false }],
    validate: needsPages,
    load: async () => (await import('../engines/pages')).extractPages,
  },
  {
    id: 'alternate-mix', title: 'Alternate & Mix', category: 'organize', icon: Shuffle, badge: 'New',
    description: 'Interleave pages from two or more PDFs, perfect for front and back scans.',
    keywords: 'interleave zip duplex scan', accept: PDF, multiple: true, minFiles: 2, action: 'Mix pages',
    fields: [
      { key: 'step', label: 'Pages taken per turn', type: 'number', default: 1, min: 1 },
      { key: 'reverseSecond', label: 'Reverse the second file', type: 'toggle', default: false, help: 'Use when back sides were scanned last page first.' },
    ],
    load: async () => (await import('../engines/pages')).interleave,
  },
  {
    id: 'reverse-pages', title: 'Reverse Pages', category: 'organize', icon: ArrowDownUp,
    description: 'Flip the page order of a document in one click.',
    keywords: 'backwards order', accept: PDF, batch: true, action: 'Reverse order',
    load: async () => (await import('../engines/pages')).reverse,
  },
  {
    id: 'crop-pdf', title: 'Crop PDF', category: 'organize', icon: Crop,
    description: 'Trim margins with a live preview.',
    keywords: 'margins trim cut', accept: PDF, batch: true, preview: true, action: 'Crop pages',
    fields: [
      { key: 'unit', label: 'Unit', type: 'segmented', default: 'percent', choices: opts(['percent', 'Percent'], ['pt', 'Points']) },
      { key: 'top', label: 'Top', type: 'slider', default: 5, min: 0, max: 45 },
      { key: 'bottom', label: 'Bottom', type: 'slider', default: 5, min: 0, max: 45 },
      { key: 'left', label: 'Left', type: 'slider', default: 5, min: 0, max: 45 },
      { key: 'right', label: 'Right', type: 'slider', default: 5, min: 0, max: 45 },
      pagesField(),
    ],
    load: async () => (await import('../engines/pages')).crop,
  },
  {
    id: 'resize-pdf', title: 'Resize Pages', category: 'organize', icon: Scaling, badge: 'New',
    description: 'Fit every page onto A4, Letter, Legal and more.',
    keywords: 'a4 letter scale page size', accept: PDF, batch: true, preview: true, action: 'Resize pages',
    fields: [paperField(), orientationField('auto', true), { key: 'margin', label: 'Margin', type: 'slider', default: 0, min: 0, max: 72, suffix: 'pt' }],
    load: async () => (await import('../engines/pages')).resize,
  },
  {
    id: 'nup-pdf', title: 'N-Up Pages', category: 'organize', icon: Grid2x2,
    description: 'Print 2 to 16 pages on one sheet for handouts.',
    keywords: 'multiple per sheet handout', accept: PDF, batch: true, preview: true, action: 'Create sheets',
    fields: [
      { key: 'perSheet', label: 'Pages per sheet', type: 'segmented', default: 4, choices: opts([2, '2'], [4, '4'], [6, '6'], [9, '9'], [16, '16']) },
      paperField(), orientationField('auto', true),
      { key: 'gap', label: 'Spacing', type: 'slider', default: 18, min: 0, max: 40, suffix: 'pt' },
      { key: 'borders', label: 'Draw borders', type: 'toggle', default: true },
    ],
    load: async () => (await import('../engines/pages')).nup,
  },

  /* ───────────── Optimize ───────────── */
  {
    id: 'compress-pdf', title: 'Compress PDF', category: 'optimize', icon: FileArchive, badge: 'Popular',
    description: 'Shrink file size by re-encoding images while keeping text sharp.',
    keywords: 'reduce size smaller kb mb', accept: PDF, batch: true, action: 'Compress',
    fields: [
      {
        key: 'level', label: 'Compression level', type: 'cards', default: 'recommended',
        choices: opts(
          ['light', 'Light', 'Lossless clean-up only'],
          ['recommended', 'Recommended', 'Great quality, smaller images'],
          ['strong', 'Strong', 'Much smaller, softer images'],
          ['extreme', 'Extreme', 'Pages become images; text not selectable'],
          ['target', 'Target size', 'Pick a size, e.g. under 200 KB for a form upload']
        ),
      },
      { key: 'targetKb', label: 'Make it smaller than', type: 'number', default: 200, min: 10, step: 10, suffix: 'KB', showIf: (o) => o.level === 'target' },
      {
        key: 'allowImages', label: 'Turn pages into images if needed', type: 'toggle', default: false,
        help: 'Reaches much smaller sizes, but text can no longer be selected.', showIf: (o) => o.level === 'target',
      },
      { key: 'removeMetadata', label: 'Remove metadata', type: 'toggle', default: true, showIf: (o) => o.level !== 'extreme' },
    ],
    validate: (o) => (o.level === 'target' && !(Number(o.targetKb) >= 10) ? 'Type a target size of at least 10 KB.' : null),
    load: async () => (await import('../engines/optimize')).compress,
  },
  {
    id: 'ocr-pdf', title: 'OCR PDF', category: 'optimize', icon: ScanText, badge: 'New',
    description: 'Make scans searchable and copy their text. Works with English and Hindi.',
    keywords: 'scan text recognition searchable hindi image to text', accept: `${PDF},${IMAGES}`, batch: true, action: 'Recognise text',
    fields: [
      { key: 'language', label: 'Document language', type: 'segmented', default: 'eng', choices: opts(['eng', 'English'], ['hin', 'हिन्दी'], ['eng+hin', 'Both']) },
      { key: 'output', label: 'Output', type: 'segmented', default: 'pdf', choices: opts(['pdf', 'PDF'], ['text', 'Text'], ['both', 'Both']) },
      { key: 'skipText', label: 'Skip pages that already have text', type: 'toggle', default: true },
    ],
    load: async () => (await import('../engines/ocr')).ocr,
  },
  {
    id: 'repair-pdf', title: 'Repair PDF', category: 'optimize', icon: Wrench,
    description: 'Recover damaged files that refuse to open.',
    keywords: 'fix corrupt broken recover', accept: PDF, batch: true, action: 'Repair',
    load: async () => (await import('../engines/optimize')).repair,
  },
  {
    id: 'grayscale-pdf', title: 'Grayscale PDF', category: 'optimize', icon: Contrast,
    description: 'Convert to grayscale or pure black and white for cheaper printing.',
    keywords: 'black white mono print ink', accept: PDF, batch: true, preview: true, action: 'Convert',
    fields: [
      { key: 'mode', label: 'Style', type: 'segmented', default: 'gray', choices: opts(['gray', 'Grayscale'], ['contrast', 'High contrast'], ['bw', 'Black & white']) },
      { key: 'threshold', label: 'Black threshold', type: 'slider', default: 160, min: 60, max: 230, showIf: (o) => o.mode === 'bw' },
      { key: 'dpi', label: 'Quality', type: 'segmented', default: 150, choices: opts([100, 'Small'], [150, 'Good'], [220, 'Sharp']) },
    ],
    load: async () => (await import('../engines/optimize')).grayscale,
  },
  {
    id: 'flatten-pdf', title: 'Flatten PDF', category: 'optimize', icon: Layers,
    description: 'Lock form fields and annotations so they cannot be edited.',
    keywords: 'lock forms static', accept: PDF, batch: true, action: 'Flatten',
    fields: [
      {
        key: 'mode', label: 'Method', type: 'cards', default: 'forms',
        choices: opts(['forms', 'Flatten form fields', 'Text stays selectable'], ['image', 'Flatten as images', 'Locks every layer']),
      },
    ],
    load: async () => (await import('../engines/optimize')).flatten,
  },
  {
    id: 'remove-blank-pages', title: 'Remove Blank Pages', category: 'optimize', icon: SquareDashed, badge: 'New',
    description: 'Detect and delete empty pages from scans automatically.',
    keywords: 'empty clean scan', accept: PDF, batch: true, action: 'Remove blanks',
    fields: [
      { key: 'sensitivity', label: 'Sensitivity', type: 'segmented', default: 'normal', choices: opts(['strict', 'Strict'], ['normal', 'Normal'], ['loose', 'Loose']), help: 'Loose also removes pages with small specks.' },
    ],
    load: async () => (await import('../engines/optimize')).removeBlank,
  },

  /* ───────────── Convert to PDF ───────────── */
  {
    id: 'jpg-to-pdf', title: 'Images to PDF', category: 'convert-to-pdf', icon: ImagePlus, badge: 'Popular',
    description: 'Turn JPG, PNG, WebP and other images into a tidy PDF.',
    keywords: 'jpg jpeg png photo picture', accept: IMAGES, multiple: true, camera: true, action: 'Create PDF',
    fields: [
      { key: 'pageSize', label: 'Page size', type: 'select', default: 'a4', choices: opts(['a4', 'A4'], ['letter', 'US Letter'], ['legal', 'US Legal'], ['a3', 'A3'], ['fit', 'Same as image']) },
      { ...orientationField('auto', true), showIf: (o) => o.pageSize !== 'fit' },
      { key: 'margin', label: 'Margin', type: 'segmented', default: 'none', choices: opts(['none', 'None'], ['small', 'Small'], ['large', 'Large']) },
      { key: 'quality', label: 'Image quality', type: 'segmented', default: 'balanced', choices: opts(['original', 'Original'], ['balanced', 'Balanced'], ['small', 'Small file']) },
    ],
    load: async () => (await import('../engines/toPdf')).imagesToPdf,
  },
  {
    id: 'scan-to-pdf', title: 'Scan to PDF', category: 'convert-to-pdf', icon: ScanLine,
    description: 'Photograph paper documents and get one clean PDF, straightened and trimmed.',
    keywords: 'camera webcam scanner photo document', accept: IMAGES, multiple: true, camera: true, action: 'Create PDF',
    fields: [
      { key: 'straighten', label: 'Straighten tilted pages', type: 'toggle', default: true },
      { key: 'autoCrop', label: 'Trim the background around the paper', type: 'toggle', default: true, help: 'Works best with the page on a darker surface.' },
      { key: 'look', label: 'Look', type: 'segmented', default: 'clean', choices: opts(['color', 'Original colour'], ['clean', 'Clean gray'], ['bw', 'Black & white']) },
      paperField(), orientationField('auto', true),
      { key: 'margin', label: 'Margin', type: 'segmented', default: 'none', choices: opts(['none', 'None'], ['small', 'Small'], ['large', 'Large']) },
      { key: 'quality', label: 'Image quality', type: 'segmented', default: 'balanced', choices: opts(['original', 'Original'], ['balanced', 'Balanced'], ['small', 'Small file']) },
    ],
    load: async () => {
      const { scanToPdf } = await import('../engines/toPdf');
      return (ctx) => scanToPdf({ ...ctx, options: { pageSize: ctx.options.paper, ...ctx.options } });
    },
  },
  {
    id: 'word-to-pdf', title: 'Word to PDF', category: 'convert-to-pdf', icon: FileText, badge: 'Popular',
    description: 'Convert .docx documents with headings, lists, tables and images.',
    keywords: 'docx doc microsoft', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', batch: true, action: 'Convert to PDF',
    fields: layoutFields(),
    load: async () => (await import('../engines/toPdf')).wordToPdf,
  },
  {
    id: 'excel-to-pdf', title: 'Excel to PDF', category: 'convert-to-pdf', icon: FileSpreadsheet,
    description: 'Every row and column of your sheets as clean, paginated tables.',
    keywords: 'xlsx xls csv spreadsheet ods', accept: '.xlsx,.xls,.csv,.ods', batch: true, action: 'Convert to PDF',
    fields: [{ key: 'header', label: 'First row is a header', type: 'toggle', default: true }, ...layoutFields({ size: 10, orientation: 'landscape', numbers: true })],
    load: async () => (await import('../engines/toPdf')).excelToPdf,
  },
  {
    id: 'powerpoint-to-pdf', title: 'PowerPoint to PDF', category: 'convert-to-pdf', icon: Presentation,
    description: 'Turn .pptx slides into PDF with text, pictures and tables in place.',
    keywords: 'pptx ppt slides presentation', accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', batch: true, action: 'Convert to PDF',
    load: async () => (await import('../engines/toPdf')).powerpointToPdf,
  },
  {
    id: 'html-to-pdf', title: 'HTML to PDF', category: 'convert-to-pdf', icon: FileCode,
    description: 'Convert an HTML file or pasted markup into a formatted PDF.',
    keywords: 'web page markup', accept: '.html,.htm,text/html', batch: true, action: 'Convert to PDF',
    fields: layoutFields(),
    load: async () => (await import('../engines/toPdf')).htmlToPdf,
  },
  {
    id: 'markdown-to-pdf', title: 'Markdown to PDF', category: 'convert-to-pdf', icon: FileType, badge: 'New',
    description: 'Render Markdown notes and READMEs as polished documents.',
    keywords: 'md readme notes', accept: '.md,.markdown,text/markdown', batch: true, action: 'Convert to PDF',
    fields: layoutFields(),
    load: async () => (await import('../engines/toPdf')).markdownToPdf,
  },
  {
    id: 'text-to-pdf', title: 'Text to PDF', category: 'convert-to-pdf', icon: FilePlus2, badge: 'New',
    description: 'Convert plain text or code to PDF in any language.',
    keywords: 'txt notes code log', accept: '.txt,.log,.json,.js,.ts,.py,.java,.c,.cpp,.css,text/plain', batch: true, action: 'Convert to PDF',
    fields: layoutFields(),
    load: async () => (await import('../engines/toPdf')).textToPdf,
  },

  /* ───────────── Convert from PDF ───────────── */
  {
    id: 'pdf-to-jpg', title: 'PDF to Images', category: 'convert-from-pdf', icon: FileImage, badge: 'Popular',
    description: 'Export pages as JPG, PNG or WebP at up to 300 DPI.',
    keywords: 'jpg png webp picture', accept: PDF, batch: true, action: 'Export images',
    fields: [
      { key: 'format', label: 'Format', type: 'segmented', default: 'jpeg', choices: opts(['jpeg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']) },
      { key: 'dpi', label: 'Resolution', type: 'segmented', default: 150, choices: opts([72, '72 DPI'], [150, '150 DPI'], [300, '300 DPI']) },
      { key: 'quality', label: 'Quality', type: 'slider', default: 90, min: 40, max: 100, suffix: '%', showIf: (o) => o.format !== 'png' },
      pagesField(),
    ],
    load: async () => (await import('../engines/fromPdf')).pdfToImages,
  },
  {
    id: 'pdf-to-word', title: 'PDF to Word', category: 'convert-from-pdf', icon: FileDown, badge: 'Popular',
    description: 'Get an editable .docx with paragraphs, headings and lists.',
    keywords: 'docx editable', accept: PDF, batch: true, action: 'Convert to Word',
    fields: [
      { key: 'mode', label: 'Conversion', type: 'cards', default: 'text', choices: opts(['text', 'Editable text', 'Paragraphs, headings, lists'], ['layout', 'Exact look', 'Pages as pictures']) },
    ],
    load: async () => (await import('../engines/fromPdf')).pdfToWord,
  },
  {
    id: 'pdf-to-excel', title: 'PDF to Excel', category: 'convert-from-pdf', icon: FileSpreadsheet,
    description: 'Extract tables into .xlsx or CSV with column detection.',
    keywords: 'xlsx csv table data', accept: PDF, batch: true, action: 'Convert to Excel',
    fields: [
      { key: 'format', label: 'Format', type: 'segmented', default: 'xlsx', choices: opts(['xlsx', 'Excel'], ['csv', 'CSV']) },
      { key: 'sheets', label: 'Sheets', type: 'segmented', default: 'pages', choices: opts(['pages', 'One per page'], ['single', 'Single sheet']) },
      { key: 'numbers', label: 'Store numbers as numbers', type: 'toggle', default: true },
    ],
    load: async () => (await import('../engines/fromPdf')).pdfToExcel,
  },
  {
    id: 'pdf-to-powerpoint', title: 'PDF to PowerPoint', category: 'convert-from-pdf', icon: Presentation,
    description: 'Create a real .pptx deck from your PDF pages.',
    keywords: 'pptx slides presentation', accept: PDF, batch: true, action: 'Convert to PowerPoint',
    fields: [
      { key: 'mode', label: 'Slides', type: 'cards', default: 'image', choices: opts(['image', 'Exact look', 'Page pictures, text in notes'], ['text', 'Editable text', 'Text boxes, no graphics']) },
    ],
    load: async () => (await import('../engines/fromPdf')).pdfToPowerPoint,
  },
  {
    id: 'pdf-to-text', title: 'PDF to Text', category: 'convert-from-pdf', icon: FileText, badge: 'New',
    description: 'Pull all the text out of a PDF into a .txt file.',
    keywords: 'extract txt copy', accept: PDF, batch: true, action: 'Extract text',
    fields: [{ key: 'markers', label: 'Mark page breaks', type: 'toggle', default: true }],
    load: async () => (await import('../engines/fromPdf')).pdfToText,
  },
  {
    id: 'pdf-to-markdown', title: 'PDF to Markdown', category: 'convert-from-pdf', icon: FileType, badge: 'New',
    description: 'Structured Markdown for notes, docs and AI tools.',
    keywords: 'md llm ai notes', accept: PDF, batch: true, action: 'Convert to Markdown',
    load: async () => (await import('../engines/fromPdf')).pdfToMarkdown,
  },
  {
    id: 'extract-images', title: 'Extract Images', category: 'convert-from-pdf', icon: Images, badge: 'New',
    description: 'Save the pictures embedded inside a PDF.',
    keywords: 'photos pictures png', accept: PDF, batch: true, action: 'Extract images',
    fields: [{ key: 'minSize', label: 'Ignore images smaller than', type: 'slider', default: 48, min: 1, max: 400, suffix: 'px' }],
    load: async () => (await import('../engines/fromPdf')).extractImages,
  },
  {
    id: 'pdf-to-pdfa', title: 'Archive PDF', category: 'convert-from-pdf', icon: Archive,
    description: 'Prepare a file for long-term storage: no scripts, flat forms, XMP metadata.',
    keywords: 'pdfa pdf/a long term preservation', accept: PDF, batch: true, action: 'Prepare archive',
    load: async () => (await import('../engines/security')).archive,
  },

  /* ───────────── Edit & Sign ───────────── */
  {
    id: 'edit-pdf', title: 'Edit PDF', category: 'edit', icon: PencilRuler, badge: 'Popular',
    description: 'Add text, images, drawings, highlights, boxes and whiteout anywhere.',
    keywords: 'annotate write text highlight draw', accept: PDF, workspace: 'editor', action: 'Save changes',
    validate: (_o, _f, d) => (d?.annotations?.length ? null : 'Add something to a page first.'),
    load: async () => (await import('../engines/interactive')).edit,
  },
  {
    id: 'sign-pdf', title: 'Sign PDF', category: 'edit', icon: Signature, badge: 'Popular',
    description: 'Draw, type or upload your signature and place it exactly where you need it.',
    keywords: 'signature esign autograph', accept: PDF, workspace: 'editor', action: 'Sign & save',
    validate: (_o, _f, d) => (d?.annotations?.length ? null : 'Create a signature and place it on a page.'),
    load: async () => (await import('../engines/interactive')).sign,
  },
  {
    id: 'fill-forms', title: 'Fill PDF Forms', category: 'edit', icon: FormInput, badge: 'New',
    description: 'Fill interactive form fields and optionally lock the answers.',
    keywords: 'form acroform application', accept: PDF, workspace: 'forms', action: 'Save filled PDF',
    fields: [{ key: 'flatten', label: 'Lock answers (flatten)', type: 'toggle', default: false }],
    validate: (_o, _f, d) => (d?.count ? null : 'This PDF has no fillable fields. Add some with Create PDF Form, or type on it with Edit PDF.'),
    load: async () => (await import('../engines/interactive')).fillForm,
  },
  {
    id: 'create-form', title: 'Create PDF Form', category: 'edit', icon: TextCursorInput, badge: 'New',
    description: 'Turn any PDF into a fillable form with text boxes, checkboxes and dropdowns.',
    keywords: 'fillable form builder field acroform interactive', accept: PDF, workspace: 'editor', action: 'Create form',
    validate: (_o, _f, d) => (d?.annotations?.some((a: any) => a.type === 'field') ? null : 'Place at least one field on a page.'),
    load: async () => (await import('../engines/interactive')).createForm,
  },
  {
    id: 'watermark-pdf', title: 'Watermark', category: 'edit', icon: Stamp,
    description: 'Stamp text or a logo, single or tiled, with live preview.',
    keywords: 'stamp logo confidential brand', accept: PDF, batch: true, preview: true, action: 'Add watermark',
    fields: [
      { key: 'type', label: 'Type', type: 'segmented', default: 'text', choices: opts(['text', 'Text'], ['image', 'Image']) },
      { key: 'text', label: 'Text', type: 'text', default: 'CONFIDENTIAL', showIf: (o) => o.type === 'text' },
      { key: 'size', label: 'Text size', type: 'slider', default: 48, min: 10, max: 120, suffix: 'pt', showIf: (o) => o.type === 'text' },
      { key: 'color', label: 'Colour', type: 'color', default: '#d92d20', showIf: (o) => o.type === 'text' },
      { key: 'scale', label: 'Image width', type: 'slider', default: 40, min: 5, max: 100, suffix: '%', showIf: (o) => o.type === 'image' },
      { key: 'opacity', label: 'Opacity', type: 'slider', default: 25, min: 5, max: 100, suffix: '%' },
      { key: 'rotation', label: 'Angle', type: 'slider', default: 45, min: -90, max: 90, suffix: '°' },
      { key: 'tile', label: 'Repeat across the page', type: 'toggle', default: false },
      { ...position('center'), showIf: (o) => !o.tile },
      pagesField(),
    ],
    validate: (o, _f, d) => (o.type === 'text' ? (String(o.text).trim() ? null : 'Enter the watermark text.') : d?.image ? null : 'Choose an image.'),
    load: async () => (await import('../engines/stamp')).watermark,
  },
  {
    id: 'page-numbers', title: 'Page Numbers', category: 'edit', icon: Hash,
    description: 'Number pages in several styles, with book-style mirroring.',
    keywords: 'numbering pagination', accept: PDF, batch: true, preview: true, action: 'Add numbers',
    fields: [
      { key: 'format', label: 'Style', type: 'select', default: 'of', choices: opts(['n', '1'], ['page', 'Page 1'], ['of', 'Page 1 of 10'], ['slash', '1 / 10'], ['dash', '- 1 -'], ['roman', 'i, ii, iii']) },
      position('bottom-center'),
      { key: 'start', label: 'Start at', type: 'number', default: 1, min: 0 },
      pagesField(),
      { key: 'size', label: 'Text size', type: 'slider', default: 10, min: 6, max: 32, suffix: 'pt' },
      { key: 'margin', label: 'Margin', type: 'slider', default: 24, min: 8, max: 72, suffix: 'pt' },
      { key: 'color', label: 'Colour', type: 'color', default: '#1f2937' },
      { key: 'mirror', label: 'Mirror on even pages', type: 'toggle', default: false },
    ],
    load: async () => (await import('../engines/stamp')).pageNumbers,
  },
  {
    id: 'header-footer', title: 'Header & Footer', category: 'edit', icon: PanelTop,
    description: 'Add headers and footers with page, total, date and file name tokens.',
    keywords: 'title date running', accept: PDF, batch: true, preview: true, action: 'Apply',
    fields: [
      { key: 'headerLeft', label: 'Header left', type: 'text', default: '' },
      { key: 'headerCenter', label: 'Header centre', type: 'text', default: '' },
      { key: 'headerRight', label: 'Header right', type: 'text', default: '{date}', help: 'Tokens: {page} {total} {date} {file}' },
      { key: 'footerLeft', label: 'Footer left', type: 'text', default: '' },
      { key: 'footerCenter', label: 'Footer centre', type: 'text', default: 'Page {page} of {total}' },
      { key: 'footerRight', label: 'Footer right', type: 'text', default: '' },
      { key: 'size', label: 'Text size', type: 'slider', default: 10, min: 6, max: 24, suffix: 'pt' },
      { key: 'margin', label: 'Margin', type: 'slider', default: 24, min: 8, max: 72, suffix: 'pt' },
      { key: 'color', label: 'Colour', type: 'color', default: '#374151' },
      pagesField(),
    ],
    load: async () => (await import('../engines/stamp')).headerFooter,
  },
  {
    id: 'bates-numbering', title: 'Bates Numbering', category: 'edit', icon: ListOrdered, badge: 'New',
    description: 'Sequential legal numbering that continues across many files.',
    keywords: 'legal exhibit discovery', accept: PDF, multiple: true, preview: true, action: 'Apply numbering',
    fields: [
      { key: 'prefix', label: 'Prefix', type: 'text', default: 'DOC-' },
      { key: 'suffix', label: 'Suffix', type: 'text', default: '' },
      { key: 'start', label: 'Start number', type: 'number', default: 1, min: 0 },
      { key: 'digits', label: 'Digits', type: 'slider', default: 6, min: 1, max: 10 },
      position('bottom-right'),
      { key: 'size', label: 'Text size', type: 'slider', default: 10, min: 6, max: 20, suffix: 'pt' },
    ],
    load: async () => (await import('../engines/stamp')).bates,
  },
  {
    id: 'letterhead-pdf', title: 'Add Letterhead', category: 'edit', icon: ScrollText, badge: 'New',
    description: 'Put your letterhead behind every page of a letter, invoice or report.',
    keywords: 'letter head background stationery overlay template company',
    accept: PDF, preview: true, action: 'Add letterhead',
    fields: [
      {
        key: 'layer', label: 'Place it', type: 'segmented', default: 'behind',
        choices: opts(['behind', 'Behind the content'], ['front', 'On top of the content']),
      },
      {
        key: 'fit', label: 'Size', type: 'segmented', default: 'stretch',
        choices: opts(['stretch', 'Fill the page'], ['width', 'Fit the width']),
      },
      { key: 'secondPage', label: 'Use letterhead page 2 after the first page', type: 'toggle', default: false, help: 'For letterheads with a simpler continuation sheet.' },
      pagesField(),
    ],
    validate: (_o, _f, d) => (d?.letterhead ? null : 'Choose your letterhead PDF.'),
    load: async () => (await import('../engines/stamp')).letterhead,
  },
  {
    id: 'qr-stamp', title: 'Add QR Code', category: 'edit', icon: QrCode, badge: 'New',
    description: 'Place a QR code with a link or any text on your pages.',
    keywords: 'qrcode link upi url', accept: PDF, batch: true, preview: true, action: 'Add QR code',
    fields: [
      { key: 'content', label: 'Link or text', type: 'textarea', default: '', placeholder: 'https://example.com' },
      { key: 'caption', label: 'Caption (optional)', type: 'text', default: '' },
      { key: 'size', label: 'Size', type: 'slider', default: 90, min: 40, max: 240, suffix: 'pt' },
      { key: 'color', label: 'Colour', type: 'color', default: '#000000' },
      position('bottom-right'),
      pagesField('Pages', '1'),
    ],
    validate: (o) => (String(o.content).trim() ? null : 'Enter a link or some text.'),
    load: async () => (await import('../engines/stamp')).qrStamp,
  },
  {
    id: 'invert-pdf', title: 'Dark Mode PDF', category: 'edit', icon: Moon,
    description: 'Comfortable night reading with dark, sepia or green themes. Text stays selectable.',
    keywords: 'invert night colors', accept: PDF, batch: true, preview: true, action: 'Apply theme',
    fields: [{ key: 'theme', label: 'Theme', type: 'segmented', default: 'dark', choices: opts(['dark', 'Dark'], ['sepia', 'Sepia'], ['green', 'Green']) }],
    load: async () => (await import('../engines/optimize')).invert,
  },
  {
    id: 'handwriting', title: 'Handwriting Studio', category: 'edit', icon: NotebookPen,
    description: 'Turn typed text or .docx into realistic handwritten notebook pages.',
    keywords: 'assignment notes handwritten student', accept: '.txt,.md,.docx', workspace: 'studio', action: 'Generate',
  },

  /* ───────────── Security ───────────── */
  {
    id: 'protect-pdf', title: 'Protect PDF', category: 'security', icon: Lock,
    description: 'Encrypt with AES-256 and control printing, copying and editing.',
    keywords: 'password encrypt lock secure', accept: PDF, batch: true, action: 'Protect PDF',
    fields: [
      { key: 'password', label: 'Password', type: 'password', default: '' },
      { key: 'confirm', label: 'Confirm password', type: 'password', default: '' },
      { key: 'allowPrinting', label: 'Allow printing', type: 'toggle', default: true },
      { key: 'allowCopying', label: 'Allow copying text', type: 'toggle', default: false },
      { key: 'allowEditing', label: 'Allow editing', type: 'toggle', default: false },
    ],
    validate: (o) => (!o.password ? 'Enter a password.' : o.password !== o.confirm ? 'Passwords do not match.' : null),
    load: async () => (await import('../engines/security')).protect,
  },
  {
    id: 'unlock-pdf', title: 'Unlock PDF', category: 'security', icon: Unlock,
    description: 'Remove the password from a PDF you are allowed to open.',
    keywords: 'decrypt remove password', accept: PDF, batch: true, action: 'Unlock PDF',
    fields: [{ key: 'password', label: 'Current password', type: 'password', default: '' }],
    load: async () => (await import('../engines/security')).unlock,
  },
  {
    id: 'redact-pdf', title: 'Redact PDF', category: 'security', icon: EyeOff, badge: 'New',
    description: 'Permanently black out sensitive text and areas. The content is truly deleted.',
    keywords: 'blackout censor hide remove sensitive aadhaar pan', accept: PDF, workspace: 'editor', action: 'Redact permanently',
    fields: [
      { key: 'color', label: 'Box colour', type: 'segmented', default: '#000000', choices: opts(['#000000', 'Black'], ['#ffffff', 'White']) },
      { key: 'dpi', label: 'Output quality', type: 'segmented', default: 170, choices: opts([130, 'Small'], [170, 'Good'], [240, 'Sharp']) },
    ],
    validate: (_o, _f, d) => (d?.annotations?.length ? null : 'Mark at least one area.'),
    load: async () => (await import('../engines/interactive')).redact,
  },
  {
    id: 'sanitize-pdf', title: 'Sanitize PDF', category: 'security', icon: ShieldCheck,
    description: 'Strip metadata, scripts, attachments and comments before sharing.',
    keywords: 'clean metadata privacy hidden', accept: PDF, batch: true, action: 'Sanitize',
    fields: [
      { key: 'metadata', label: 'Remove metadata', type: 'toggle', default: true },
      { key: 'scripts', label: 'Remove scripts and attachments', type: 'toggle', default: true },
      { key: 'comments', label: 'Remove comments and annotations', type: 'toggle', default: false },
    ],
    validate: (o) => (o.metadata || o.scripts || o.comments ? null : 'Choose something to remove.'),
    load: async () => (await import('../engines/security')).sanitize,
  },
  {
    id: 'edit-metadata', title: 'Edit Metadata', category: 'security', icon: Tags, badge: 'New',
    description: 'View and change title, author, subject and keywords.',
    keywords: 'properties title author', accept: PDF, workspace: 'metadata', action: 'Save metadata',
    validate: (_o, _f, d) => (d?.metadata ? null : 'Reading document…'),
    load: async () => (await import('../engines/security')).editMetadata,
  },
  {
    id: 'compare-pdf', title: 'Compare PDFs', category: 'security', icon: GitCompare,
    description: 'See visual and text differences between two versions side by side.',
    keywords: 'diff difference versions', accept: PDF, multiple: true, minFiles: 2, workspace: 'compare', action: 'Download report',
    load: async () => (await import('../engines/interactive')).compare,
  },
];

export const toolById = (id: string) => TOOLS.find((t) => t.id === id);

export function defaultOptions(tool: Tool): Record<string, any> {
  return Object.fromEntries((tool.fields ?? []).map((f) => [f.key, f.default]));
}

export function searchTools(query: string): Tool[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w && w !== 'to' && w !== 'pdf');
  if (!query.trim()) return TOOLS;
  const q = query.toLowerCase().trim();
  return TOOLS.map((tool) => {
    const title = tool.title.toLowerCase();
    const hay = `${title} ${tool.id.replace(/-/g, ' ')} ${tool.keywords} ${tool.description.toLowerCase()}`;
    let score = title.includes(q) ? 100 : tool.id.replace(/-/g, ' ').includes(q) ? 90 : 0;
    if (words.length && words.every((w) => hay.includes(w))) {
      score += 10 + words.filter((w) => title.includes(w)).length * 10 + words.filter((w) => tool.keywords.includes(w)).length * 4;
    }
    return { tool, score };
  })
    .filter((r) => r.score > 0 || q === 'pdf')
    .sort((a, b) => b.score - a.score)
    .map((r) => r.tool);
}

/** Tools that can take the given files, most relevant first. */
export function toolsForFiles(files: File[], matches: (f: File, accept: string) => boolean): Tool[] {
  return TOOLS.filter(
    (t) =>
      t.workspace !== 'studio' &&
      files.every((f) => matches(f, t.accept)) &&
      (files.length === 1 ? (t.minFiles ?? 1) <= 1 : t.multiple || t.batch) &&
      (t.minFiles ?? 1) <= files.length
  ).sort((a, b) => {
    const rank = (t: Tool) => (files.length > 1 && t.id === 'merge-pdf' ? 2 : t.badge === 'Popular' ? 1 : 0);
    return rank(b) - rank(a);
  });
}
