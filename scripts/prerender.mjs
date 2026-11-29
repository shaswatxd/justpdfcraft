// Writes one static HTML page per tool, plus 404.html and sitemap.xml, into dist/.
// The app replaces the static content as soon as it loads.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const vite = await createServer({ root, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const { SITE, TOOLS, CATEGORIES, categoryOf, pageMeta, toolGuide } = await vite.ssrLoadModule('/src/lib/seo.ts');
await vite.close();

const template = readFileSync(join(dist, 'index.html'), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Replaces exactly one match and fails the build if the template changed shape. */
function swap(html, pattern, value) {
  if (!pattern.test(html)) throw new Error(`prerender: ${pattern} not found in index.html`);
  return html.replace(pattern, () => value);
}

function render(meta, body, schema) {
  const url = SITE + meta.path;
  let html = template;
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(meta.title)}</title>`);
  html = swap(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(meta.description)}" />`);
  html = swap(html, /<link rel="canonical" href="[^"]*" \/>/, meta.missing ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${url}" />`);
  html = swap(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(meta.title)}" />`);
  html = swap(html, /<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${esc(meta.description)}" />`);
  html = swap(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`);
  if (schema) {
    const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': schema }).replace(/</g, '\\u003c');
    html = swap(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${json}</script>`);
  }
  return swap(html, /<div id="root"><\/div>/, `<div id="root"><main class="container-page py-10">${body}</main></div>`);
}

const link = (t) => `<li><a href="/${t.id}">${esc(t.title)}</a>: ${esc(t.description)}</li>`;

for (const tool of TOOLS) {
  const meta = pageMeta(tool.id);
  const { steps, faq } = toolGuide(tool);
  const category = categoryOf(tool.category);
  const related = TOOLS.filter((t) => t.category === tool.category && t.id !== tool.id);
  const body = `<p><a href="/">All tools</a> / ${esc(category.name)}</p>
<h1 class="text-3xl font-extrabold">${esc(tool.title)}</h1>
<p class="mt-2 text-muted">${esc(tool.description)}</p>
<h2 class="mt-10 text-xl font-bold">How to use ${esc(tool.title)}</h2>
<ol>${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
<h2 class="mt-10 text-xl font-bold">Questions</h2>
<dl>${faq.map(([q, a]) => `<dt class="mt-3 font-bold">${esc(q)}</dt><dd class="text-muted">${esc(a)}</dd>`).join('')}</dl>
<h2 class="mt-10 text-xl font-bold">Related tools</h2>
<ul>${related.map(link).join('')}</ul>`;
  const schema = [
    {
      '@type': 'WebApplication',
      name: `${tool.title} | JustPDFCraft`,
      url: SITE + meta.path,
      description: tool.description,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'All tools', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: tool.title, item: SITE + meta.path },
      ],
    },
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  writeFileSync(join(dist, `${tool.id}.html`), render(meta, body, schema));
}

const directory = CATEGORIES.map(
  (c) => `<h2 class="mt-10 text-xl font-bold">${esc(c.name)}</h2><ul>${TOOLS.filter((t) => t.category === c.id).map(link).join('')}</ul>`
).join('');

const privacy = pageMeta('privacy');
writeFileSync(
  join(dist, 'privacy.html'),
  render(privacy, `<h1 class="text-3xl font-extrabold">Privacy</h1><p class="mt-2 text-muted">${esc(privacy.description)}</p><p><a href="/">All tools</a></p>`)
);
writeFileSync(
  join(dist, '404.html'),
  render(pageMeta('not-found'), `<h1 class="text-3xl font-extrabold">Page not found</h1><p><a href="/">See all tools</a></p>`)
);
const home = pageMeta('');
writeFileSync(
  join(dist, 'index.html'),
  render(home, `<h1 class="text-3xl font-extrabold">Every PDF tool you need. Your files never leave.</h1><p class="mt-2 text-muted">${esc(home.description)}</p>${directory}`)
);

const today = new Date().toISOString().slice(0, 10);
const paths = ['/', ...TOOLS.map((t) => `/${t.id}`), '/privacy'];
writeFileSync(
  join(dist, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${SITE}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}
</urlset>
`
);
console.log(`Prerendered ${TOOLS.length} tool pages and a sitemap with ${paths.length} URLs`);
