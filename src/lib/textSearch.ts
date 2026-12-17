/**
 * Common personal details that people redact before sharing, matched in the page text.
 * Patterns with two groups use the first as a boundary (lookbehind is avoided for older Safari)
 * and the second as the match itself.
 */
export const PATTERNS: { label: string; regex: RegExp }[] = [
  { label: 'Emails', regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g },
  { label: 'Phone numbers', regex: /(^|[^\dA-Za-z+])((?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5})(?!\d)/g },
  { label: 'Aadhaar', regex: /(^|\D)([2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4})(?!\d)/g },
  { label: 'PAN', regex: /(^|[^A-Za-z0-9])([A-Z]{5}\d{4}[A-Z])(?![A-Za-z0-9])/g },
];

/** Start and end offsets of every match of a phrase (any case) or a pattern. */
export function matchRanges(text: string, query: string | RegExp): [number, number][] {
  const out: [number, number][] = [];
  if (typeof query !== 'string') {
    const flags = query.flags.includes('g') ? query.flags : `${query.flags}g`;
    for (const m of text.matchAll(new RegExp(query.source, flags))) {
      const value = m[2] ?? m[0];
      if (!value) continue;
      const start = m.index! + (m[2] === undefined ? 0 : (m[1] ?? '').length);
      out.push([start, start + value.length]);
    }
    return out;
  }
  const lower = text.toLowerCase();
  const needle = query.toLowerCase();
  if (!needle) return out;
  for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) out.push([at, at + needle.length]);
  return out;
}
