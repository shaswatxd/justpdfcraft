import { useEffect, useRef, useState } from 'react';
import { Eraser, Upload } from 'lucide-react';
import '@fontsource/caveat/700.css';
import '@fontsource/homemade-apple';
import '@fontsource/reenie-beanie';
import { Modal, Segmented } from '../ui';
import { imageToCanvas } from '../../lib/canvas';

const INKS = ['#0b1f5c', '#111111', '#1d4ed8', '#b42318'];
const STYLES = ['Caveat', 'Homemade Apple', 'Reenie Beanie'];

/** Crops transparent borders so the signature sizes predictably. */
function trim(source: HTMLCanvasElement): { src: string; ratio: number } | null {
  const { width, height } = source;
  const data = source.getContext('2d')!.getImageData(0, 0, width, height).data;
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 20) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
  }
  if (x1 < 0) return null;
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 9;
  out.height = y1 - y0 + 9;
  out.getContext('2d')!.drawImage(source, x0 - 4, y0 - 4, out.width, out.height, 0, 0, out.width, out.height);
  return { src: out.toDataURL('image/png'), ratio: out.height / out.width };
}

export function SignaturePad({ onDone, onClose }: { onDone: (s: { src: string; ratio: number }) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [ink, setInk] = useState(INKS[0]);
  const [name, setName] = useState('');
  const [style, setStyle] = useState(STYLES[0]);
  const [removeBg, setRemoveBg] = useState(true);
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    canvas.current?.getContext('2d')?.clearRect(0, 0, 1000, 360);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'type') return;
    let alive = true;
    const size = style === 'Homemade Apple' ? 90 : 150;
    document.fonts.load(`${size}px '${style}'`).finally(() => {
      const c = canvas.current;
      if (!alive || !c) return;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.font = `${size}px '${style}'`;
      const fit = Math.min(size, (size * 940) / Math.max(1, ctx.measureText(name).width));
      ctx.font = `${fit}px '${style}'`;
      ctx.fillStyle = ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, c.width / 2, c.height / 2);
    });
    return () => {
      alive = false;
    };
  }, [mode, name, style, ink]);

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * 1000) / r.width, y: ((e.clientY - r.top) * 360) / r.height };
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const ctx = canvas.current!.getContext('2d')!;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  const upload = async (file: File) => {
    setError('');
    try {
      const image = await imageToCanvas(file);
      const c = canvas.current!;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, c.width, c.height);
      const k = Math.min(c.width / image.width, c.height / image.height);
      ctx.drawImage(image, (c.width - image.width * k) / 2, (c.height - image.height * k) / 2, image.width * k, image.height * k);
      if (removeBg) {
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const light = (d[i] + d[i + 1] + d[i + 2]) / 3;
          if (light > 160) d[i + 3] = Math.max(0, d[i + 3] - (light - 160) * 5);
        }
        ctx.putImageData(img, 0, 0);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <Modal title="Create signature" onClose={onClose} wide>
      <div className="space-y-4">
        <Segmented
          value={mode}
          onChange={setMode}
          choices={[{ value: 'draw', label: 'Draw' }, { value: 'type', label: 'Type' }, { value: 'upload', label: 'Upload' }]}
        />
        {mode === 'type' && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" />
            <select className="input sm:w-56" value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Signature style">
              {STYLES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        )}
        {mode === 'upload' && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="btn-secondary cursor-pointer">
              <Upload size={16} /> Choose image
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} /> Remove white background (choose image again to apply)
            </label>
          </div>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        <canvas
          ref={canvas}
          width={1000}
          height={360}
          aria-label="Signature area"
          className={`aspect-[1000/360] w-full rounded-xl border border-line bg-white ${mode === 'draw' ? 'cursor-crosshair touch-none' : ''}`}
          onPointerDown={(e) => {
            if (mode !== 'draw') return;
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = point(e);
            stroke(last.current, last.current);
          }}
          onPointerMove={(e) => {
            if (mode !== 'draw' || !last.current) return;
            const p = point(e);
            stroke(last.current, p);
            last.current = p;
          }}
          onPointerUp={() => (last.current = null)}
          onPointerCancel={() => (last.current = null)}
        />
        <div className="flex flex-wrap items-center gap-2">
          {mode !== 'upload' &&
            INKS.map((c) => (
              <button key={c} onClick={() => setInk(c)} aria-label={`Ink ${c}`} aria-pressed={ink === c} className={`h-7 w-7 rounded-full ${ink === c ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface' : ''}`} style={{ background: c }} />
            ))}
          <button className="btn-ghost ml-auto" onClick={() => { canvas.current!.getContext('2d')!.clearRect(0, 0, 1000, 360); setName(''); }}>
            <Eraser size={16} /> Clear
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              const signature = trim(canvas.current!);
              if (signature) onDone(signature);
              else setError('The signature is empty.');
            }}
          >
            Use signature
          </button>
        </div>
      </div>
    </Modal>
  );
}
