import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Field, Options, Tool } from '../../lib/types';
import { Segmented, Toggle } from '../ui';

const SWATCHES = ['#000000', '#374151', '#d92d20', '#ea580c', '#067647', '#1d4ed8', '#7c3aed', '#ffffff'];
const POSITIONS = ['top-left', 'top-center', 'top-right', 'middle-left', 'center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];

function strength(p: string): [string, number] {
  const score = [p.length >= 8, p.length >= 12, /[a-z]/.test(p) && /[A-Z]/.test(p), /\d/.test(p), /[^A-Za-z0-9]/.test(p)].filter(Boolean).length;
  return score >= 4 ? ['Strong', 100] : score >= 2 ? ['Fair', 60] : ['Weak', 25];
}

function Control({ field, value, set, unit }: { field: Field; value: any; set: (v: any) => void; unit?: string }) {
  const [reveal, setReveal] = useState(false);
  const id = `opt-${field.key}`;
  if (field.type === 'toggle') return <Toggle checked={!!value} onChange={set} label={field.label} />;

  const suffix = field.suffix ?? unit;
  return (
    <div>
      <label className="label flex justify-between gap-2" htmlFor={id}>
        <span>{field.label}</span>
        {field.type === 'slider' && (
          <span className="tabular-nums text-fg">
            {value}
            {suffix}
          </span>
        )}
      </label>

      {field.type === 'segmented' && <Segmented label={field.label} value={value} choices={field.choices!} onChange={set} />}

      {field.type === 'cards' && (
        <div role="radiogroup" aria-label={field.label} className="space-y-2">
          {field.choices!.map((c) => (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={value === c.value}
              onClick={() => set(c.value)}
              className={`block w-full rounded-xl border p-3 text-left transition-colors ${
                value === c.value ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand/50'
              }`}
            >
              <span className="block text-sm font-bold">{c.label}</span>
              <span className="block text-xs text-muted">{c.hint}</span>
            </button>
          ))}
        </div>
      )}

      {field.type === 'select' && (
        <select
          id={id}
          className="input"
          value={value}
          onChange={(e) => set(field.choices!.find((c) => String(c.value) === e.target.value)!.value)}
        >
          {field.choices!.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      )}

      {field.type === 'text' && (
        <input id={id} className="input" value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
      )}
      {field.type === 'textarea' && (
        <textarea id={id} rows={3} className="input" value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />
      )}
      {field.type === 'number' && (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            className="input"
            value={value}
            min={field.min}
            step={field.step ?? 1}
            onChange={(e) => set(e.target.value === '' ? '' : Number(e.target.value))}
          />
          {suffix && <span className="text-sm text-muted">{suffix}</span>}
        </div>
      )}
      {field.type === 'slider' && (
        <input id={id} type="range" className="w-full" value={value} min={field.min} max={field.max} step={field.step ?? 1} onChange={(e) => set(Number(e.target.value))} />
      )}
      {field.type === 'password' && (
        <>
          <div className="relative">
            <input
              id={id}
              className="input pr-11"
              type={reveal ? 'text' : 'password'}
              autoComplete="new-password"
              value={value}
              onChange={(e) => set(e.target.value)}
            />
            <button type="button" className="icon-btn absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setReveal(!reveal)} aria-label={reveal ? 'Hide password' : 'Show password'}>
              {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {field.key === 'password' && value && field.label === 'Password' && (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-muted">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${strength(value)[1]}%` }} />
              </span>
              {strength(value)[0]}
            </div>
          )}
        </>
      )}
      {field.type === 'color' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => set(c)}
              aria-label={`Colour ${c}`}
              aria-pressed={value === c}
              className={`h-7 w-7 rounded-full border border-line ${value === c ? 'ring-2 ring-brand ring-offset-2 ring-offset-surface' : ''}`}
              style={{ background: c }}
            />
          ))}
          <input id={id} type="color" value={value} onChange={(e) => set(e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent" aria-label="Custom colour" />
        </div>
      )}
      {field.type === 'position' && (
        <div className="grid w-32 grid-cols-3 gap-1" role="radiogroup" aria-label={field.label}>
          {POSITIONS.map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={value === p}
              aria-label={p.replace('-', ' ')}
              onClick={() => set(p)}
              className={`h-9 rounded-lg border ${value === p ? 'border-brand bg-brand' : 'border-line bg-surface-2 hover:border-brand/60'}`}
            />
          ))}
        </div>
      )}
      {field.help && <p className="mt-1.5 text-xs text-faint">{field.help}</p>}
    </div>
  );
}

export function OptionsPanel({ tool, options, setOptions }: { tool: Tool; options: Options; setOptions: (u: (o: Options) => Options) => void }) {
  return (
    <div className="space-y-4">
      {(tool.fields ?? [])
        .filter((f) => !f.showIf || f.showIf(options))
        .map((field) => (
          <Control
            key={field.key}
            field={field}
            value={options[field.key]}
            unit={tool.id === 'crop-pdf' && field.type === 'slider' ? (options.unit === 'pt' ? ' pt' : '%') : undefined}
            set={(v) => setOptions((o) => ({ ...o, [field.key]: v }))}
          />
        ))}
    </div>
  );
}
