# JustPDFCraft v2 — Redesign Plan

## Goal
The most trustworthy browser PDF suite: every tool does what its name says, files never
leave the device, and the whole thing works offline.

## Problems in v1
| Area | Problem |
|---|---|
| PDF to PowerPoint | Wrote HTML with a `.ppt` name |
| Word / Excel to PDF | Silently truncated long lines, rows and columns |
| Compress | All levels did the same thing |
| OCR | Only read existing text; scans gave nothing |
| Compare | Reported page counts only |
| Edit / Sign | Stamped at a fixed position |
| Redact | Only cleared metadata |
| Privacy / offline | PDF worker and fonts came from CDNs; service worker was unregistered |
| Code | One 900-line options sidebar, one giant switch, 2 MB single bundle |

## Architecture
- **Tool registry**: one entry per tool (metadata, option schema, lazy engine). The generic
  workspace renders options from the schema, so adding a tool touches one place.
- **Engines** are lazy-loaded modules with one signature: `(context) => outputs`.
- **All runtime assets self-hosted** (pdf.js worker, cmaps, OCR core and language data, fonts).

## Design
- Light and dark themes from CSS variables.
- Home: universal dropzone (drop any file, get matching tools), search, favourites, recents.
- Command palette (Ctrl/Cmd + K), toasts, keyboard and touch support.
- Tool page: dropzone, workspace with sticky options, result with preview and "continue with".

## Phases
1. Foundation: dependencies, PDF utilities, registry.
2. Engines: fix broken tools, add new ones.
3. UI: design system, home, workspace, visual editor, organizer, compare, forms, camera.
4. PWA, docs, SEO: one prerendered page per tool.
5. Verification: automated run of every tool with output validation, visual check.

## Later (not in v2)
- True PDF/A validation, certificate-based digital signatures.
- Full-fidelity Office layout (needs a server or a large WASM office engine).
