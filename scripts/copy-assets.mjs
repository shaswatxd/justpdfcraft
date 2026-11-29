// Copies runtime assets from node_modules into public/vendor so nothing loads from a CDN.
import { cpSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = (...p) => join(root, 'node_modules', ...p);
const out = (...p) => join(root, 'public', 'vendor', ...p);

rmSync(out(), { recursive: true, force: true });

function copy(from, to) {
  if (!existsSync(from)) throw new Error(`Missing asset: ${from}. Run "npm install".`);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}

for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  copy(nm('pdfjs-dist', dir), out('pdfjs', dir));
}
copy(nm('tesseract.js', 'dist', 'worker.min.js'), out('tesseract', 'worker.min.js'));
for (const f of ['tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js']) {
  copy(nm('tesseract.js-core', f), out('tesseract', f));
}
for (const lang of ['eng', 'hin']) {
  const file = `${lang}.traineddata.gz`;
  copy(nm('@tesseract.js-data', lang, '4.0.0_best_int', file), out('tessdata', file));
}
console.log('Vendor assets copied to public/vendor');
