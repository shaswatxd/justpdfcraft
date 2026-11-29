import { useRef, useState } from 'react';
import { ChevronDown, Lock, Search, Upload, X } from 'lucide-react';
import { CATEGORIES, TOOLS, searchTools, toolById, toolsForFiles } from '../tools/registry';
import type { Tool } from '../lib/types';
import { actions, useStore } from '../lib/store';
import { formatBytes, handoff, matchesAccept } from '../lib/files';
import { navigate } from '../lib/router';
import { Folder } from '../components/home/Folder';
import { Modal, ToolTile } from '../components/ui';
import { useFileDrop } from '../components/workspace/Dropzone';

const OFTEN = ['merge-pdf', 'compress-pdf', 'jpg-to-pdf', 'sign-pdf', 'pdf-to-word', 'ocr-pdf'];

/** The sheet on the desk: drop anything on it and pick what to do. */
function DeskSheet() {
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const dragging = useFileDrop(setFiles);
  const matches = files.length ? toolsForFiles(files, matchesAccept) : [];

  const use = (tool: Tool) => {
    handoff.set(files);
    navigate(tool.id);
  };

  return (
    <div className="relative mx-auto w-full max-w-sm">
      {/* The rest of the stack. */}
      <div className="absolute inset-0 rotate-[4deg] rounded-2xl bg-surface opacity-60 shadow-lift" aria-hidden />
      <div className="absolute inset-0 -rotate-[2deg] rounded-2xl bg-surface opacity-80 shadow-lift" aria-hidden />
      <div className="settle relative">
        <div className="sheet" data-dragging={dragging}>
          <div className="sheet-face flex min-h-[25rem] flex-col items-center justify-center px-8 py-10 text-center">
            <Upload size={38} strokeWidth={1.5} className="text-brand-text" />
            <p className="mt-5 font-display text-2xl font-bold [font-stretch:116%]">{dragging ? 'Let go to see options' : 'Drop a file here'}</p>
            <p className="mt-2 max-w-[17rem] text-sm text-muted">PDF, Word, Excel, PowerPoint, images, HTML or Markdown. You choose what happens next.</p>
            <button className="btn-primary mt-6 px-7 py-3 text-base" onClick={() => input.current?.click()}>
              Choose files
            </button>
            <p className="mt-8 flex items-center gap-1.5 border-t border-line pt-4 text-xs text-muted">
              <Lock size={13} className="text-success" /> Opened on this device, never uploaded
            </p>
          </div>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        data-testid="smart-input"
        onChange={(e) => {
          setFiles(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      {files.length > 0 && (
        <Modal title={files.length === 1 ? files[0].name : `${files.length} files`} onClose={() => setFiles([])} wide>
          <p className="mb-4 text-sm text-muted">What would you like to do? Total size {formatBytes(files.reduce((s, f) => s + f.size, 0))}.</p>
          {matches.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {matches.map((t) => (
                <button key={t.id} onClick={() => use(t)} className="card flex items-center gap-3 p-3 text-left hover:border-brand hover:bg-surface-2">
                  <ToolTile tool={t} size={36} />
                  <span className="text-sm font-bold">{t.title}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm">No tool accepts these files together. Add files of one type.</p>
          )}
        </Modal>
      )}
    </div>
  );
}

const FACTS = [
  ['Your browser does the work', 'There is no upload server. Documents are read and written on your own device.'],
  ['Nothing to sign up for', 'No account, no email address, no trial period.'],
  ['No quotas or stamps', 'Use any tool as often as you like. Outputs carry no added watermark.'],
  ['Installable', 'Add it from your browser menu and open it like any other app.'],
];

const PROOF = ['Open a tool and let it finish loading.', 'Turn off Wi-Fi or mobile data.', 'Run the tool. It still works, so your file had nowhere to go.'];

const FAQ = [
  ['Are my files really private?', 'Yes. Processing happens in your browser with JavaScript and WebAssembly. You can watch the Network tab in developer tools while a tool runs, or run it offline.'],
  ['Is it free?', 'Yes. Every tool is free, without accounts, quotas or watermarks.'],
  ['How large can a file be?', 'There is no fixed limit. Very large files depend on your device’s memory, so a laptop handles more than a phone.'],
  ['Will converted Office files look identical?', 'Not always. Text, tables and images are carried over, but a browser cannot reproduce every Word, Excel or PowerPoint layout feature. Each tool page says what it keeps.'],
  ['Can I use it on my phone?', 'Yes, in any modern mobile browser.'],
];

export function Home() {
  const [query, setQuery] = useState('');
  const { favorites, recent } = useStore();
  const pick = (ids: string[]) => ids.map(toolById).filter(Boolean) as Tool[];
  const results = query.trim() ? searchTools(query) : null;
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  return (
    <div className="container-page">
      <section className="grid items-center gap-12 py-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:py-16">
        <div>
          <h1 className="max-w-[13ch] text-[2.5rem] font-extrabold leading-[1.04] [font-stretch:122%] sm:text-6xl">
            PDF work that stays on your desk
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            {TOOLS.length} free tools to merge, compress, convert, scan and sign. Your browser does the work, so nothing gets uploaded.
          </p>
          <div className="relative mt-8 max-w-xl">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className="input py-3.5 pl-11 pr-11 text-base shadow-lift"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && results?.[0] && navigate(results[0].id)}
              placeholder="What do you need to do?"
              aria-label="Search tools"
            />
            {query && (
              <button className="icon-btn absolute right-1.5 top-1/2 -translate-y-1/2" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </div>
          <ul className="mt-5 flex max-w-xl flex-wrap gap-x-5 gap-y-2 text-sm">
            {pick(OFTEN).map((t) => (
              <li key={t.id}>
                <a href={`/${t.id}`} className="font-bold text-brand-text underline decoration-line decoration-2 underline-offset-4 hover:decoration-marker">
                  {t.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
        <DeskSheet />
      </section>

      {results ? (
        <div aria-live="polite">
          {results.length ? (
            <Folder name={`${results.length} ${results.length === 1 ? 'match' : 'matches'}`} color="rgb(var(--brand))" tools={results} />
          ) : (
            <p className="card py-12 text-center text-sm text-muted">No tool matches “{query}”. Try merge, compress, word or sign.</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[11rem_minmax(0,1fr)]">
          <nav aria-label="Jump to a category" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
            <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1 lg:overflow-visible">
              {CATEGORIES.map((c) => (
                <li key={c.id}>
                  <button onClick={() => jump(c.id)} className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-left text-sm font-bold text-muted hover:bg-surface hover:text-fg">
                    <span className="h-3.5 w-3 shrink-0 page-icon" style={{ background: c.color }} aria-hidden />
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="min-w-0 space-y-9">
            {recent.length > 0 && (
              <section className="flex flex-wrap items-center gap-2">
                <h2 className="mr-1 text-sm">Recently used</h2>
                {pick(recent).map((t) => (
                  <a key={t.id} href={`/${t.id}`} className="card flex items-center gap-2 py-1.5 pl-2 pr-3 text-sm font-bold hover:border-brand">
                    <ToolTile tool={t} size={24} />
                    {t.title}
                  </a>
                ))}
                <button className="btn-ghost px-2 py-1 text-xs" onClick={actions.clearRecent}>
                  Clear
                </button>
              </section>
            )}
            {favorites.length > 0 && <Folder name="Favourites" color="rgb(var(--marker))" ink="rgb(var(--marker-ink))" tools={pick(favorites)} />}
            {CATEGORIES.map((c) => (
              <Folder key={c.id} id={c.id} name={c.name} note={c.blurb} color={c.color} tools={TOOLS.filter((t) => t.category === c.id)} />
            ))}
          </div>
        </div>
      )}

      <section className="mt-24 grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl">Don’t take our word for it</h2>
          <p className="mt-3 max-w-md text-muted">Privacy claims are easy to make. This one you can test in a minute.</p>
          <ol className="mt-6 max-w-md space-y-4">
            {PROOF.map((step, i) => (
              <li key={step} className="flex gap-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-marker font-display font-bold text-marker-ink">{i + 1}</span>
                <span className="pt-1">{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <dl className="divide-y divide-line self-start border-y border-line">
          {FACTS.map(([term, text]) => (
            <div key={term} className="grid gap-1 py-4 sm:grid-cols-[12rem_1fr] sm:gap-5">
              <dt className="font-bold">{term}</dt>
              <dd className="text-sm leading-relaxed text-muted">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mx-auto mt-24 max-w-3xl">
        <h2 className="text-3xl">Common questions</h2>
        <div className="card mt-6 divide-y divide-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold">
                {q}
                <ChevronDown size={17} className="shrink-0 text-faint transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
