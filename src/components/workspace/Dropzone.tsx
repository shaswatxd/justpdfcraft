import { useEffect, useRef, useState } from 'react';
import { Camera, FileUp, ShieldCheck } from 'lucide-react';
import type { Tool } from '../../lib/types';

/** Window-wide drag and drop plus paste. Returns true while files are being dragged. */
export function useFileDrop(onFiles: (files: File[]) => void, enabled = true): boolean {
  const [dragging, setDragging] = useState(false);
  const handler = useRef(onFiles);
  handler.current = onFiles;

  useEffect(() => {
    if (!enabled) return;
    let depth = 0;
    const isFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!isFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!isFiles(e)) return;
      if (--depth <= 0) setDragging(false);
    };
    const over = (e: DragEvent) => isFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      depth = 0;
      setDragging(false);
      if (!isFiles(e)) return;
      e.preventDefault();
      const files = Array.from(e.dataTransfer!.files);
      if (files.length) handler.current(files);
    };
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        handler.current(files);
      }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [enabled]);

  return dragging;
}

function acceptLabel(accept: string): string {
  const exts = accept.split(',').filter((a) => a.startsWith('.')).map((a) => a.slice(1).toUpperCase());
  return exts.slice(0, 6).join(', ');
}

export function Dropzone({
  tool,
  dragging,
  onBrowse,
  onCamera,
}: {
  tool: Tool;
  dragging: boolean;
  onBrowse: () => void;
  onCamera?: () => void;
}) {
  const many = tool.multiple || tool.batch;
  return (
    <div className="mx-auto max-w-3xl">
      <div onClick={onBrowse} className="sheet cursor-pointer" data-dragging={dragging}>
        <div className="sheet-face px-6 py-14 text-center sm:py-20">
          <div className="flex flex-col items-center">
            <FileUp size={40} className="text-brand-text" strokeWidth={1.5} />
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <button
                className="btn-primary px-8 py-3.5 text-base"
                onClick={(e) => {
                  e.stopPropagation();
                  onBrowse();
                }}
              >
                Choose {many ? 'files' : 'a file'}
              </button>
              {onCamera && (
                <button
                  className="btn-secondary px-5 py-3.5"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCamera();
                  }}
                >
                  <Camera size={18} /> Use camera
                </button>
              )}
            </div>
            <p className="mt-4 text-sm text-muted">or drag and drop, or paste from the clipboard</p>
            <p className="mt-1 text-xs text-faint">
              Accepts {acceptLabel(tool.accept)}
              {tool.minFiles ? `. Add at least ${tool.minFiles} files.` : many ? '. Several files at once are fine.' : ''}
            </p>
          </div>
        </div>
      </div>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted">
        <ShieldCheck size={14} className="text-success" /> Processed on your device. Nothing is uploaded.
      </p>
    </div>
  );
}
