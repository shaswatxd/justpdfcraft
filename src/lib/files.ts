import type { InputFile, Output } from './types';

export const PDF_MIME = 'application/pdf';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'document';
}

export function extension(name: string): string {
  const m = name.toLowerCase().match(/\.([^.]+)$/);
  return m ? m[1] : '';
}

export function isPdf(file: File): boolean {
  return file.type === PDF_MIME || extension(file.name) === 'pdf';
}

export function isImage(file: File): boolean {
  return file.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'].includes(extension(file.name));
}

/** Matches a file against an input "accept" string. */
export function matchesAccept(file: File, accept: string): boolean {
  const ext = '.' + extension(file.name);
  return accept.split(',').some((raw) => {
    const rule = raw.trim().toLowerCase();
    if (rule.startsWith('.')) return ext === rule;
    if (rule.endsWith('/*')) return file.type.startsWith(rule.slice(0, -1));
    return file.type === rule;
  });
}

export function toInputFile(file: File): InputFile {
  return {
    id: Math.random().toString(36).slice(2, 10),
    file,
    name: file.name,
    size: file.size,
    rotation: 0,
  };
}

export function pdfOutput(bytes: Uint8Array | ArrayBuffer, name: string): Output {
  return { name, blob: new Blob([bytes as BlobPart], { type: PDF_MIME }) };
}

export function textOutput(text: string, name: string, type = 'text/plain'): Output {
  return { name, blob: new Blob([text], { type: `${type};charset=utf-8` }) };
}

export async function zipOutputs(outputs: Output[], zipName: string): Promise<Output> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const used = new Set<string>();
  for (const o of outputs) {
    let name = o.name;
    for (let n = 2; used.has(name); n++) {
      name = o.name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    }
    used.add(name);
    zip.file(name, await o.blob.arrayBuffer());
  }
  return { name: zipName, blob: await zip.generateAsync({ type: 'blob' }) };
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Hands files from one screen to the next tool. */
let pending: File[] = [];
export const handoff = {
  set(files: File[]) {
    pending = files;
  },
  take(): File[] {
    const files = pending;
    pending = [];
    return files;
  },
};
