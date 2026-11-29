import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFString } from 'pdf-lib';
import { encryptPDF } from '@pdfsmaller/pdf-encrypt';
import { decryptPDF, isEncrypted } from '@pdfsmaller/pdf-decrypt';
import type { Engine } from '../lib/types';
import { baseName, pdfOutput } from '../lib/files';
import { loadPdf } from '../lib/pdf';

const key = (n: string) => PDFName.of(n);

export const protect: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const bytes = new Uint8Array(await item.file.arrayBuffer());
  if ((await isEncrypted(bytes)).encrypted) {
    throw new Error('This PDF is already protected. Unlock it first, then set a new password.');
  }
  progress(40, 'Encrypting with AES-256');
  const encrypted = await encryptPDF(bytes, options.password, {
    algorithm: 'AES-256',
    // A separate random owner password keeps the permission settings meaningful.
    ownerPassword: crypto.randomUUID(),
    allowPrinting: options.allowPrinting,
    allowCopying: options.allowCopying,
    allowHighQualityPrint: options.allowPrinting,
    allowModifying: options.allowEditing,
    allowAnnotating: options.allowEditing,
    allowAssembly: options.allowEditing,
  });
  return {
    outputs: [pdfOutput(encrypted, `${baseName(item.name)}_protected.pdf`)],
    note: 'Keep the password safe. It cannot be recovered.',
  };
};

export const unlock: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  const bytes = new Uint8Array(await item.file.arrayBuffer());
  const name = `${baseName(item.name)}_unlocked.pdf`;
  if (!(await isEncrypted(bytes)).encrypted) {
    return { outputs: [pdfOutput(bytes, name)], note: 'This file was not password protected.' };
  }
  progress(50, 'Decrypting');
  try {
    return { outputs: [pdfOutput(await decryptPDF(bytes, options.password || ''), name)] };
  } catch {
    throw new Error(
      options.password
        ? 'Incorrect password, or this encryption type is not supported.'
        : 'This file needs its password. Type it in the options panel.'
    );
  }
};

/** Deletes the object behind a dictionary entry, not only the reference to it. */
function drop(doc: PDFDocument, dict: PDFDict, name: string): boolean {
  const value = dict.get(key(name));
  if (value === undefined) return false;
  if (value instanceof PDFRef) doc.context.delete(value);
  dict.delete(key(name));
  return true;
}

export function removeMetadata(doc: PDFDocument): string[] {
  const removed: string[] = [];
  const info = doc.context.trailerInfo.Info;
  if (info) {
    if (info instanceof PDFRef) doc.context.delete(info);
    doc.context.trailerInfo.Info = undefined;
    removed.push('Document properties');
  }
  if (drop(doc, doc.catalog, 'Metadata')) removed.push('XMP metadata');
  drop(doc, doc.catalog, 'PieceInfo');
  for (const page of doc.getPages()) {
    drop(doc, page.node, 'Metadata');
    drop(doc, page.node, 'PieceInfo');
    drop(doc, page.node, 'Thumb');
  }
  return removed;
}

export function removeActiveContent(doc: PDFDocument): string[] {
  const removed = new Set<string>();
  if (drop(doc, doc.catalog, 'OpenAction')) removed.add('Auto-run actions');
  if (drop(doc, doc.catalog, 'AA')) removed.add('Auto-run actions');
  const names = doc.catalog.lookupMaybe(key('Names'), PDFDict);
  if (names) {
    if (drop(doc, names, 'JavaScript')) removed.add('JavaScript');
    if (drop(doc, names, 'EmbeddedFiles')) removed.add('Attachments');
  }
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue;
    if (obj.get(key('S')) === key('JavaScript')) {
      obj.delete(key('JS'));
      removed.add('JavaScript');
    }
    if (obj.get(key('Type')) === key('Annot') || obj.has(key('Subtype'))) {
      if (drop(doc, obj, 'AA')) removed.add('Auto-run actions');
    }
  }
  return [...removed];
}

function removeComments(doc: PDFDocument): number {
  let count = 0;
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(key('Annots'), PDFArray);
    if (!annots) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const annot = annots.lookup(i);
      const type = annot instanceof PDFDict ? annot.get(key('Subtype')) : undefined;
      if (type === key('Link') || type === key('Widget')) continue;
      const ref = annots.get(i);
      annots.remove(i);
      if (ref instanceof PDFRef) doc.context.delete(ref);
      count++;
    }
  }
  return count;
}

export const sanitize: Engine = async ({ files, options, progress }) => {
  const [item] = files;
  progress(30, 'Scanning document');
  const doc = await loadPdf(item.file);
  const removed: string[] = [];
  if (options.metadata) removed.push(...removeMetadata(doc));
  if (options.scripts) removed.push(...removeActiveContent(doc));
  if (options.comments) {
    const n = removeComments(doc);
    if (n) removed.push(`${n} comment(s)`);
  }
  return {
    outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_clean.pdf`)],
    note: removed.length ? `Removed: ${removed.join(', ')}.` : 'Nothing hidden was found.',
  };
};

export interface Metadata {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
}

export const editMetadata: Engine = async ({ files, data }) => {
  const [item] = files;
  const meta = data?.metadata as Metadata;
  const doc = await loadPdf(item.file);
  doc.setTitle(meta.title);
  doc.setAuthor(meta.author);
  doc.setSubject(meta.subject);
  doc.setKeywords(meta.keywords ? [meta.keywords] : []);
  doc.setCreator(meta.creator);
  doc.setProducer(meta.producer);
  doc.setModificationDate(new Date());
  // A stale XMP packet would override the new values in many viewers.
  drop(doc, doc.catalog, 'Metadata');
  return { outputs: [pdfOutput(await doc.save(), `${baseName(item.name)}_metadata.pdf`)] };
};

export const archive: Engine = async ({ files, progress }) => {
  const [item] = files;
  const doc = await loadPdf(item.file);
  progress(30, 'Removing active content');
  const removed = removeActiveContent(doc);
  try {
    doc.getForm().flatten();
  } catch {
    /* no flattenable form */
  }
  progress(60, 'Writing archive metadata');
  const title = doc.getTitle() || baseName(item.name);
  const now = new Date();
  doc.setTitle(title);
  doc.setProducer('JustPDFCraft');
  doc.setModificationDate(now);
  const esc = (s: string) => s.replace(/[<>&]/g, (c) => `&#${c.charCodeAt(0)};`);
  const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(title)}</rdf:li></rdf:Alt></dc:title>
<xmp:ModifyDate>${now.toISOString()}</xmp:ModifyDate>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
  const stream = doc.context.stream(new TextEncoder().encode(xmp), { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(key('Metadata'), doc.context.register(stream));
  doc.catalog.set(key('Lang'), PDFString.of('en'));
  return {
    outputs: [pdfOutput(await doc.save({ useObjectStreams: false }), `${baseName(item.name)}_archive.pdf`)],
    note: `Prepared for long-term storage${removed.length ? ` (removed ${removed.join(', ')})` : ''}. This is not a certified PDF/A file; validate it if your institution requires PDF/A.`,
  };
};
