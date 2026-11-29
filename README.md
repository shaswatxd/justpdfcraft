# JustPDFCraft

Free, private PDF tools that run entirely in the browser. Files are never uploaded.
Built with React, TypeScript, Vite, Tailwind CSS, pdf-lib, pdf.js and Tesseract.

Live: <https://justpdfcraft.xyz>

## Tools (49)

| Category | Tools |
|---|---|
| Organize | Merge, Split (ranges / every N / max size), Organize Pages, Rotate, Remove, Extract, Alternate & Mix, Reverse, Crop, Resize, N-Up |
| Optimize | Compress, OCR (English, Hindi), Repair, Grayscale, Flatten, Remove Blank Pages |
| Convert to PDF | Images, Scan (camera), Word, Excel, PowerPoint, HTML, Markdown, Text |
| Convert from PDF | Images, Word, Excel/CSV, PowerPoint, Text, Markdown, Extract Images, Archive |
| Edit & Sign | Edit, Sign, Fill Forms, Watermark, Page Numbers, Header & Footer, Bates, QR Code, Dark Mode, Handwriting Studio |
| Security | Protect (AES-256), Unlock, Redact, Sanitize, Edit Metadata, Compare |

## Features

- Universal drop: drop any file on the home page and pick from matching tools
- Tool search, favourites, recent tools
- Visual editor, page organizer, side-by-side compare, live preview
- Batch processing, ZIP download, rename, share, "continue with" chaining
- Mobile layout, installable, works offline
- Fonts, pdf.js assets and OCR models are self-hosted. The live site also carries the Cloudflare
  Web Analytics script, which Cloudflare injects (it is not part of this repository)

## Known limits

- Office conversions keep content (text, tables, images) but not exact layout.
- Scripts outside Latin-1 are drawn as images in generated PDFs, so that text is not selectable.
- "Archive PDF" prepares a file for storage; it is not a certified PDF/A converter.
- Signatures are visual, not certificate-based.
- OCR ships with English and Hindi. To add a language, install its `@tesseract.js-data/*`
  package, list it in `scripts/copy-assets.mjs` and add the choice in `src/tools/registry.ts`.

## URLs and SEO

Each tool lives at its own path, such as `/merge-pdf`. `scripts/prerender.mjs` writes a static
HTML page (title, description, canonical, structured data, how-to text) for every tool and
generates `sitemap.xml` and `404.html`. Old `#merge-pdf` links redirect. Page text lives in
`src/lib/seo.ts`.

## Development

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type check, build and prerender one page per tool into dist/
npm run test:e2e   # after build: runs every tool in Microsoft Edge and validates outputs
```

Set `BROWSER_CHANNEL=chrome` to run the tests in Chrome.

## Layout

```
src/tools/registry.ts   every tool: metadata, options, lazy-loaded engine
src/engines/            processing code, one module per family
src/lib/                PDF, text, layout and storage utilities
src/pages/              home, tool page, privacy
src/components/         UI, workspace and editors
```

To add a tool, write an engine `(context) => { outputs }` and add one registry entry.

## License

See [LICENSE](LICENSE).
