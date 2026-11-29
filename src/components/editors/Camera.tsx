import { useEffect, useRef, useState } from 'react';
import { Camera as CameraIcon, SwitchCamera, X } from 'lucide-react';
import { canvasToBlob } from '../../lib/canvas';
import { Modal, Segmented } from '../ui';

type Filter = 'color' | 'gray' | 'document';

function applyFilter(canvas: HTMLCanvasElement, filter: Filter) {
  if (filter === 'color') return;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    // "Document" whitens paper and darkens ink.
    if (filter === 'document') g = Math.max(0, Math.min(255, (g - 90) * 1.9));
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
}

export function CameraCapture({ onDone, onClose }: { onDone: (files: File[]) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [filter, setFilter] = useState<Filter>('document');
  const [shots, setShots] = useState<{ file: File; url: string }[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;
    setReady(false);
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot access a camera. Choose photos from your device instead.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 2560 }, height: { ideal: 1920 } } })
      .then((s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.current!.srcObject = s;
      })
      .catch(() => alive && setError('Camera access was blocked or no camera was found. Allow it in your browser settings.'));
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  const capture = async () => {
    const v = video.current!;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    applyFilter(canvas, filter);
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
    const file = new File([blob], `scan_${String(shots.length + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' });
    setShots((s) => [...s, { file, url: URL.createObjectURL(blob) }]);
  };

  return (
    <Modal title="Scan with camera" onClose={onClose} wide>
      <div className="space-y-3">
        {error ? (
          <p className="rounded-xl bg-surface-2 p-6 text-center text-sm">{error}</p>
        ) : (
          <video
            ref={video}
            autoPlay
            playsInline
            muted
            onLoadedData={() => setReady(true)}
            className="max-h-[48vh] w-full rounded-xl bg-black object-contain"
            style={{ filter: filter === 'gray' ? 'grayscale(1)' : filter === 'document' ? 'grayscale(1) contrast(1.7) brightness(1.1)' : 'none' }}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-64">
            <Segmented value={filter} onChange={setFilter} choices={[{ value: 'document', label: 'Document' }, { value: 'gray', label: 'Gray' }, { value: 'color', label: 'Colour' }]} />
          </div>
          <button className="icon-btn" onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')} aria-label="Switch camera">
            <SwitchCamera size={18} />
          </button>
          <button className="btn-primary ml-auto" onClick={capture} disabled={!ready}>
            <CameraIcon size={17} /> Capture
          </button>
        </div>
        {shots.length > 0 && (
          <>
            <ul className="flex gap-2 overflow-x-auto pb-1">
              {shots.map((s, i) => (
                <li key={s.url} className="relative shrink-0">
                  <img src={s.url} alt={`Scan ${i + 1}`} className="h-24 rounded-lg border border-line" />
                  <button className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white" aria-label={`Remove scan ${i + 1}`} onClick={() => setShots((list) => list.filter((x) => x !== s))}>
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn-primary w-full" onClick={() => onDone(shots.map((s) => s.file))}>
              Use {shots.length} {shots.length === 1 ? 'scan' : 'scans'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
