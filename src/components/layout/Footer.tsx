import { Github, ShieldCheck } from 'lucide-react';
import { CATEGORIES, TOOLS } from '../../tools/registry';
import { Logo } from '../ui';
import { REPO_URL } from './Header';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line bg-surface">
      <div className="container-page py-10">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-3 lg:grid-cols-6">
          {CATEGORIES.map((c) => (
            <div key={c.id}>
              <h2 className="mb-3 border-b-[3px] pb-1.5 text-sm text-fg" style={{ borderColor: c.color }}>{c.name}</h2>
              <ul className="space-y-1.5">
                {TOOLS.filter((t) => t.category === c.id).map((t) => (
                  <li key={t.id}>
                    <a href={`/${t.id}`} className="text-[13px] text-muted hover:text-brand-text">
                      {t.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-start gap-4 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <Logo />
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <ShieldCheck size={14} className="text-success" /> Your files stay on your device.
          </p>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
            <a href="/privacy" className="hover:text-fg">Privacy</a>
            <span>
              &copy; {new Date().getFullYear()} JustPDFCraft. Crafted by{' '}
              <a href="https://shaswatcrafts.vercel.app" target="_blank" rel="noopener noreferrer" className="font-bold text-fg hover:underline">
                ShaswatCrafts
              </a>
            </span>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-fg">
              <Github size={14} /> GitHub
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
