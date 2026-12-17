/**
 * Page titles and help text. Used by the running app and by scripts/prerender.mjs, so search
 * engines read the same content that visitors see.
 */
import { CATEGORIES, TOOLS, categoryOf, toolById } from '../tools/registry';
import type { Tool } from './types';

export { CATEGORIES, TOOLS, categoryOf };

export const SITE = 'https://justpdfcraft.xyz';

export interface PageMeta {
  title: string;
  description: string;
  /** Path starting with "/". */
  path: string;
  missing?: boolean;
}

export function pageMeta(route: string): PageMeta {
  const tool = toolById(route);
  if (tool) {
    return {
      path: `/${tool.id}`,
      title: `${tool.title}: Free and Private Online | JustPDFCraft`,
      description: `${tool.description} Free, no sign-up, and your files never leave your device.`,
    };
  }
  if (route === 'privacy') {
    return {
      path: '/privacy',
      title: 'Privacy | JustPDFCraft',
      description: 'How JustPDFCraft handles your files: they are processed in your browser and never uploaded.',
    };
  }
  if (route) {
    return { path: `/${route}`, title: 'Page not found | JustPDFCraft', description: 'This page does not exist.', missing: true };
  }
  return {
    path: '/',
    title: 'JustPDFCraft: Free private PDF tools in your browser',
    description:
      'Free PDF tools that run entirely in your browser: merge, compress, convert, OCR, edit, sign and redact. Files are never uploaded.',
  };
}

/** What a tool does not do. Shown as an answer so expectations are clear before converting. */
const LIMITS: Record<string, string> = {
  'compress-pdf': 'Savings depend on the file. PDFs made mostly of text are already small. The Extreme level turns pages into images, so text can no longer be selected.',
  'scan-to-pdf': 'Pages tilted by up to 10 degrees are straightened. Trimming works best when the page lies on a darker surface with the whole sheet in the photo.',
  'ocr-pdf': 'English and Hindi are supported. Accuracy depends on scan quality, and handwriting is usually not recognised well.',
  'word-to-pdf': 'Text, headings, lists, tables and images are converted, but the exact Word page layout may differ. Old .doc files must be saved as .docx first.',
  'excel-to-pdf': 'All rows and columns are converted as tables. Charts, colours and cell formatting are not reproduced.',
  'powerpoint-to-pdf': 'Text, pictures and tables are placed on each slide. Themes, charts and animations are not reproduced.',
  'html-to-pdf': 'Document structure is converted. Advanced CSS, scripts and remote images are ignored.',
  'pdf-to-word': 'Editable mode keeps text, headings and lists. Use "Exact look" if layout matters more than editing.',
  'pdf-to-excel': 'Columns are detected from text positions, so merged or multi-line cells may need checking. Scans need OCR first.',
  'pdf-to-powerpoint': 'Choose between slides that look identical to the pages, or slides with editable text boxes without graphics.',
  'pdf-to-pdfa': 'This prepares a file for long-term storage but does not produce a certified PDF/A file.',
  'sign-pdf': 'This adds a visual signature. It is not a certificate-based digital signature.',
  'redact-pdf': 'Pages with redactions are rebuilt as images, so the hidden content is permanently removed. Review every page before sharing.',
  'unlock-pdf': 'You need the password. This tool does not guess or crack passwords.',
  'protect-pdf': 'The password cannot be recovered, so keep it somewhere safe.',
  'letterhead-pdf': 'The letterhead must be a PDF. If you have it as a picture, turn it into a PDF with Images to PDF first.',
  'create-form': 'Text boxes, checkboxes and dropdowns can be added. Signature fields and calculations are not supported yet.',
  'crop-pdf': 'Cropping hides the margins but keeps that content inside the file. Use Redact PDF to delete content.',
  'edit-pdf': 'You can add content and cover existing content. Rewriting the original text of a PDF is not supported.',
};

function fileWords(tool: Tool, many: boolean): string {
  const s = many ? 's' : '';
  if (tool.accept.includes('.pdf') && tool.accept.includes('image/')) return `PDF${s} or image${s}`;
  if (tool.accept.includes('.pdf')) return `PDF${s}`;
  if (tool.accept.includes('image/')) return many ? 'images' : 'image';
  return `${tool.accept.split(',')[0].slice(1).toUpperCase()} file${s}`;
}

export function toolGuide(tool: Tool): { steps: string[]; faq: [string, string][] } {
  const many = Boolean(tool.multiple || tool.batch);
  const files = fileWords(tool, many);
  const choose = `Choose your ${files}, or drag ${many ? 'them' : 'it'} onto the page.`;
  const adjust: Record<string, string> = {
    'select-pages': 'Click the pages you want, or type page ranges.',
    organize: 'Drag pages into order, then rotate, duplicate or delete them.',
    editor: tool.id === 'redact-pdf' ? 'Draw boxes over sensitive areas, or search for text to mark it.' : 'Add and position your content on the page.',
    compare: 'Review the differences page by page.',
    forms: 'Type your answers into the form fields.',
    metadata: 'Edit the document properties.',
  };
  const steps =
    tool.workspace === 'studio'
      ? ['Type or paste your text, or upload a .docx file.', 'Pick a handwriting font, ink colour and paper style.', 'Generate the PDF and download it.']
      : [
          choose,
          adjust[tool.workspace ?? ''] ?? (tool.fields?.length ? 'Adjust the settings to suit your document.' : 'Check the file list.'),
          `Click "${tool.action}" and download the result.`,
        ];
  const faq: [string, string][] = [
    [`Is ${tool.title} free?`, 'Yes. There is no sign-up, daily limit or added watermark.'],
    ['Are my files uploaded?', 'No. The file is processed inside your browser and never sent to a server.'],
  ];
  if (LIMITS[tool.id]) faq.push(['What should I know before using it?', LIMITS[tool.id]]);
  faq.push(['Does it work on a phone?', 'Yes, in a modern mobile browser. Very large files need more memory than some phones have.']);
  return { steps, faq };
}
