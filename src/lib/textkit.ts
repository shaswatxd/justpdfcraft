/**
 * Text drawing that works for every script. Latin text uses the built-in PDF fonts and
 * stays selectable. Anything those fonts cannot encode (Hindi, emoji, CJK ...) is shaped
 * by the browser and placed as a high resolution image.
 */
import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, degrees } from 'pdf-lib';
import { canvasToBytes } from './canvas';
import { color } from './pdf';

export interface TextStyle {
  size: number;
  bold?: boolean;
  italic?: boolean;
  family?: 'sans' | 'serif' | 'mono';
  color?: string;
}

export interface DrawOptions extends TextStyle {
  x: number;
  /** Baseline. */
  y: number;
  opacity?: number;
  rotate?: number;
}

const FONT_NAMES = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
};

const CSS_FAMILY = { sans: 'Helvetica, Arial, sans-serif', serif: '"Times New Roman", serif', mono: '"Courier New", monospace' };
const SCALE = 4;
const ASCENT = 1.05;
const DESCENT = 0.4;

export async function createTextKit(doc: PDFDocument) {
  const fonts = new Map<string, PDFFont>();
  const images = new Map<string, PDFImage>();
  const encodable = new Map<string, boolean>();
  const measure = document.createElement('canvas').getContext('2d')!;

  async function font(style: TextStyle): Promise<PDFFont> {
    const name = FONT_NAMES[style.family ?? 'sans'][(style.bold ? 1 : 0) + (style.italic ? 2 : 0)];
    let f = fonts.get(name);
    if (!f) {
      f = await doc.embedFont(name);
      fonts.set(name, f);
    }
    return f;
  }

  function canEncode(f: PDFFont, text: string): boolean {
    const key = `${f.name}|${text}`;
    let ok = encodable.get(key);
    if (ok === undefined) {
      try {
        f.encodeText(text);
        ok = true;
      } catch {
        ok = false;
      }
      encodable.set(key, ok);
    }
    return ok;
  }

  const cssFont = (s: TextStyle, px: number) =>
    `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${px}px ${CSS_FAMILY[s.family ?? 'sans']}`;

  const clean = (t: string) => t.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u007f​﻿]/g, '');

  async function width(raw: string, style: TextStyle): Promise<number> {
    const text = clean(raw);
    const f = await font(style);
    if (canEncode(f, text)) return f.widthOfTextAtSize(text, style.size);
    measure.font = cssFont(style, 100);
    return (measure.measureText(text).width * style.size) / 100;
  }

  async function draw(page: PDFPage, raw: string, o: DrawOptions): Promise<void> {
    const text = clean(raw);
    if (!text.trim()) return;
    const f = await font(o);
    if (canEncode(f, text)) {
      page.drawText(text, {
        x: o.x,
        y: o.y,
        size: o.size,
        font: f,
        color: color(o.color ?? '#111111'),
        opacity: o.opacity,
        rotate: degrees(o.rotate ?? 0),
      });
      return;
    }
    const w = await width(text, o);
    const key = JSON.stringify([text, o.size, o.bold, o.italic, o.family, o.color]);
    let img = images.get(key);
    if (!img) {
      const px = o.size * SCALE;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(w * SCALE));
      canvas.height = Math.ceil(px * (ASCENT + DESCENT));
      const ctx = canvas.getContext('2d')!;
      ctx.font = cssFont(o, px);
      ctx.fillStyle = o.color ?? '#111111';
      ctx.fillText(text, 0, px * ASCENT);
      img = await doc.embedPng(await canvasToBytes(canvas, 'image/png'));
      images.set(key, img);
    }
    const rad = ((o.rotate ?? 0) * Math.PI) / 180;
    const drop = o.size * DESCENT;
    page.drawImage(img, {
      x: o.x + Math.sin(rad) * drop,
      y: o.y - Math.cos(rad) * drop,
      width: img.width / SCALE,
      height: o.size * (ASCENT + DESCENT),
      opacity: o.opacity,
      rotate: degrees(o.rotate ?? 0),
    });
  }

  /** Greedy wrap that also breaks words longer than the line. */
  async function wrap(text: string, style: TextStyle, maxWidth: number): Promise<string[]> {
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/(\s+)/)) {
        if (!word) continue;
        if ((await width(line + word, style)) <= maxWidth) {
          line += word;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = '';
        if (!word.trim()) continue;
        if ((await width(word, style)) <= maxWidth) {
          line = word;
          continue;
        }
        for (const ch of Array.from(word)) {
          if (line && (await width(line + ch, style)) > maxWidth) {
            lines.push(line);
            line = '';
          }
          line += ch;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  return { draw, width, wrap };
}

export type TextKit = Awaited<ReturnType<typeof createTextKit>>;
