import React, { useState, useEffect } from 'react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { Hero } from './components/home/Hero';
import { ToolGrid } from './components/home/ToolGrid';
// No FeatureBanners
import { ToolWorkspace } from './components/workspace/ToolWorkspace';
import { TOOLS } from './config/tools';
import { ToolId } from './types/pdf';

export function App() {
  const [currentToolId, setCurrentToolId] = useState<ToolId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [chainedFile, setChainedFile] = useState<File | null>(null);

  // Sync with URL Hash for seamless linking
  useEffect(() => {
    const handleUrlChange = () => {
      const hash = window.location.hash.replace('#', '') as ToolId;
      if (TOOLS.some(t => t.id === hash)) {
        setCurrentToolId(hash);
      } else {
        setCurrentToolId(null);
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    handleUrlChange();
    window.addEventListener('hashchange', handleUrlChange);
    window.addEventListener('popstate', handleUrlChange);
    return () => {
      window.removeEventListener('hashchange', handleUrlChange);
      window.removeEventListener('popstate', handleUrlChange);
    };
  }, []);

  // Always reset scroll to top whenever tool changes
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [currentToolId]);

  const handleSelectTool = (id: ToolId | null) => {
    setCurrentToolId(id);
    if (id) {
      if (window.location.hash !== `#${id}`) {
        window.history.pushState(null, '', `#${id}`);
      }
    } else {
      if (window.location.hash) {
        window.history.pushState(null, '', window.location.pathname);
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };

  const activeTool = TOOLS.find(t => t.id === currentToolId);

  return (
    <div className="min-h-screen flex flex-col bg-[#f8fafc] text-slate-800">
      <Navbar currentToolId={currentToolId} onSelectTool={handleSelectTool} />

      <main className="flex-1">
        {activeTool ? (
          <ToolWorkspace
            key={activeTool.id}
            tool={activeTool}
            onBack={() => {
              setChainedFile(null);
              handleSelectTool(null);
            }}
            onSelectTool={handleSelectTool}
            initialFile={chainedFile}
            onClearInitialFile={() => setChainedFile(null)}
            onContinueWithFile={(file, nextToolId) => {
              setChainedFile(file);
              handleSelectTool(nextToolId);
            }}
          />
        ) : (
          <div className="space-y-3 pb-12">
            <h1 className="sr-only">JustPDFCraft - Fast, Private In-Browser PDF Tools</h1>
            <Hero searchQuery={searchQuery} onSearchChange={setSearchQuery} />
            <ToolGrid
              tools={TOOLS}
              searchQuery={searchQuery}
              onSelectTool={handleSelectTool}
            />

          </div>
        )}
      </main>

      <Footer onSelectTool={handleSelectTool} />
    </div>
  );
}

export default App;
