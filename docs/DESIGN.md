# Design: "Desk"

The promise is that a file never leaves the user's desk. The interface is built from desk
objects: sheets of paper, folders, a ballpoint and a highlighter.

## Colour

| Token | Light | Use |
|---|---|---|
| Desk | `#E9ECF2` | page background |
| Paper | `#FFFFFF` | sheets, panels |
| Ink | `#14213D` | text |
| Ballpoint | `#2438C9` | actions and links |
| Marker | `#FFE14D` | drag target, hover highlight, "New" |

Each tool category has a folder colour, used only on its tab and its page icons.
Dark theme values live in `src/index.css`.

## Type

- Archivo, widened, for headings.
- Atkinson Hyperlegible Next for everything else: it keeps similar characters distinct.
- Sentence case throughout.

## Shape

Paper is nearly square (4px). Controls are rounder (8px). Only sheets cast shadows.

## Signature

The dog-eared sheet: the home dropzone, each tool's dropzone and every tool icon.
One motion only: the home sheet settles onto its stack when the page loads.
