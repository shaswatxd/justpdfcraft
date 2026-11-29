import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Github, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { CATEGORIES, TOOLS, categoryOf } from '../../tools/registry';
import type { CategoryId } from '../../lib/types';
import { actions, useStore } from '../../lib/store';
import { Logo } from '../ui';

export const REPO_URL = 'https://github.com/shaswatxd';

const GROUPS: { label: string; categories: CategoryId[] }[] = [
  { label: 'Organize', categories: ['organize', 'optimize'] },
  { label: 'Convert', categories: ['convert-to-pdf', 'convert-from-pdf'] },
  { label: 'Edit & Secure', categories: ['edit', 'security'] },
];

function MenuColumns({ categories, route }: { categories: CategoryId[]; route: string }) {
  return (
    <>
      {categories.map((id) => (
        <div key={id}>
          <p className="mx-2 mb-1.5 border-b-[3px] pb-1 text-sm font-bold text-fg" style={{ borderColor: categoryOf(id).color }}>
            {categoryOf(id).name}
          </p>
          <ul>
            {TOOLS.filter((t) => t.category === id).map((t) => (
              <li key={t.id}>
                <a
                  href={`/${t.id}`}
                  aria-current={route === t.id ? 'page' : undefined}
                  className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-muted hover:bg-surface-2 hover:text-fg aria-[current=page]:bg-brand-soft aria-[current=page]:text-brand-text"
                >
                  <t.icon size={15} className="shrink-0" />
                  <span className="whitespace-nowrap">{t.title}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

export function Header({ route, onSearch }: { route: string; onSearch: () => void }) {
  const { theme } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    setOpen(null);
    setDrawer(false);
  }, [route]);

  useEffect(() => {
    if (!open && !drawer) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) {
        setOpen(null);
        setDrawer(false);
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open, drawer]);

  return (
    <header ref={ref} className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="container-page flex h-16 items-center gap-3">
        <Logo />
        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Tools">
          {GROUPS.map((g) => (
            <div key={g.label} className="relative">
              <button
                className="btn-ghost px-3 py-2"
                aria-expanded={open === g.label}
                onClick={() => setOpen(open === g.label ? null : g.label)}
              >
                {g.label}
                <ChevronDown size={14} className={open === g.label ? 'rotate-180' : ''} />
              </button>
              {open === g.label && (
                <div
                  className="card animate-rise absolute left-0 top-full mt-2 grid max-h-[75vh] w-max grid-cols-2 gap-6 overflow-y-auto p-4 shadow-lift"
                  onClick={(e) => (e.target as HTMLElement).closest('a') && setOpen(null)}
                >
                  <MenuColumns categories={g.categories} route={route} />
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={onSearch}
            className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-sm text-faint hover:text-fg"
            aria-label="Search tools"
          >
            <Search size={15} />
            <span className="hidden sm:inline">Search tools</span>
            <kbd className="hidden rounded-lg border border-line bg-surface px-1.5 font-sans text-[11px] sm:inline">Ctrl K</kbd>
          </button>
          <button className="icon-btn" onClick={actions.toggleTheme} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <a className="icon-btn hidden sm:inline-flex" href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="ShaswatCrafts on GitHub">
            <Github size={18} />
          </a>
          <button className="icon-btn lg:hidden" onClick={() => setDrawer(!drawer)} aria-expanded={drawer} aria-label="Menu">
            {drawer ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {drawer && (
        <nav
          className="grid max-h-[calc(100dvh-4rem)] gap-5 overflow-y-auto border-t border-line bg-surface p-4 sm:grid-cols-2 md:grid-cols-3 lg:hidden"
          onClick={(e) => (e.target as HTMLElement).closest('a') && setDrawer(false)}
        >
          <MenuColumns categories={CATEGORIES.map((c) => c.id)} route={route} />
        </nav>
      )}
    </header>
  );
}
