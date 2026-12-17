import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Writes the list of built files into the service worker so tools work offline. */
function precache(): Plugin {
  let outDir = 'dist';
  let root = '.';
  let files: string[] = [];
  return {
    name: 'precache-manifest',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = resolve(config.root, config.build.outDir);
    },
    generateBundle(_options, bundle) {
      files = Object.keys(bundle).filter((f) => /\.(js|mjs|css)$/.test(f) || /latin-(?!ext).*\.woff2$/.test(f));
    },
    closeBundle() {
      const path = join(outDir, 'sw.js');
      const list = ['/', '/manifest.json', '/favicon.svg', ...files.map((f) => `/${f}`)];
      const version = createHash('sha256').update(list.join()).digest('hex').slice(0, 10);
      // Vendor files change only when these libraries do, so their cache is named after their versions.
      const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
      const vendor = ['pdfjs-dist', 'tesseract.js', 'tesseract.js-core']
        .map((name) => `${name}@${lock.packages?.[`node_modules/${name}`]?.version}`)
        .join();
      const vendorVersion = createHash('sha256').update(vendor).digest('hex').slice(0, 10);
      const source = readFileSync(path, 'utf8')
        .replace("'__VERSION__'", JSON.stringify(version))
        .replace("'__VENDOR__'", JSON.stringify(vendorVersion))
        .replace('[/*__PRECACHE__*/]', JSON.stringify(list));
      writeFileSync(path, source);
    },
  };
}

export default defineConfig({
  plugins: [react(), precache()],
  build: { chunkSizeWarningLimit: 1200 },
});
