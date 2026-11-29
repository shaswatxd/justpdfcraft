import { Suspense, lazy, useEffect, useState } from 'react';
import { Header } from './components/layout/Header';
import { Footer } from './components/layout/Footer';
import { CommandPalette } from './components/layout/CommandPalette';
import { ErrorBoundary, ToastProvider } from './components/ui';
import { Home } from './pages/Home';
import { Privacy } from './pages/Privacy';
import { toolById } from './tools/registry';
import { SITE, pageMeta } from './lib/seo';
import { useRoute } from './lib/router';
import { actions } from './lib/store';

const ToolPage = lazy(() => import('./pages/ToolPage'));


function NotFound() {
  return (
    <div className="container-page py-32">
      <h1 className="text-3xl">That page does not exist</h1>
      <p className="mt-2 text-muted">Check the address, or pick a tool from the full list.</p>
      <a href="/" className="btn-primary mt-6">
        See all tools
      </a>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const [searching, setSearching] = useState(false);
  const tool = toolById(route);

  useEffect(() => {
    window.scrollTo(0, 0);
    const meta = pageMeta(route);
    document.title = meta.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description);
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', SITE + meta.path);
    if (tool) actions.visit(tool.id);
  }, [route]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col">
        <Header route={route} onSearch={() => setSearching(true)} />
        <main className="flex-1">
          <ErrorBoundary resetKey={route}>
            <Suspense fallback={<p className="py-32 text-center text-sm text-muted">Loading tool…</p>}>
              {tool ? <ToolPage key={tool.id} tool={tool} /> : route === 'privacy' ? <Privacy /> : route ? <NotFound /> : <Home />}
            </Suspense>
          </ErrorBoundary>
        </main>
        <Footer />
        {searching && <CommandPalette onClose={() => setSearching(false)} />}
      </div>
    </ToastProvider>
  );
}
