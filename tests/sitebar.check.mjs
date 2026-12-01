/* #1143 part 1: the shared top bar. Every light page except index.html (own header with the same pills) and the dark 3D views
 * loads ui/sitebar.js first in <body> and has no per-page back link; the bar's pills are the front page's TABS; the script
 * writes the bar through a fake document. Usage: node tests/sitebar.check.mjs */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TABS } from '../ui/site-data.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), problems = [];
const req = createRequire(import.meta.url), { NAV, html } = req('../ui/sitebar.js');
if (JSON.stringify(NAV) !== JSON.stringify(TABS)) problems.push('ui/sitebar.js NAV differs from TABS in ui/site-data.js');
for (const f of ['guide', 'agent', 'guild', 'friendly', 'night']) {
  const s = readFileSync(path.join(ROOT, f + '.html'), 'utf8');
  if (!/<body class="wide">\s*<script src="ui\/sitebar\.js"><\/script>/.test(s)) problems.push(`${f}.html: ui/sitebar.js is not the first thing in <body>`);
  if (/class="back"/.test(s)) problems.push(`${f}.html: still has a per-page back link`);
  if (!/href="ui\/guide\.css"/.test(s)) problems.push(`${f}.html: does not link ui/guide.css (the bar's style)`);
}
if (!/\n\.sitebar\{/.test(readFileSync(path.join(ROOT, 'ui/guide.css'), 'utf8'))) problems.push('ui/guide.css has no .sitebar style (#1144 part 2 moved it there)');
const bar = html('teams');
if (!bar.includes('href="index.html#home"') || (bar.match(/<a /g) || []).length !== TABS.length + 1) problems.push('bar markup: mark + one pill per tab expected');
if (!/href="index\.html#teams" aria-current="page"/.test(bar)) problems.push('bar markup: current page is not marked');
let out = ''; const tag = { getAttribute: () => 'fa', insertAdjacentHTML: (w, h) => { out = w + h; } };
globalThis.document = { currentScript: tag }; delete req.cache[req.resolve('../ui/sitebar.js')]; req('../ui/sitebar.js');
if (!out.startsWith('beforebegin')) problems.push('script did not write the bar before its own tag');
if (problems.length) { console.error('sitebar.check FAIL\n' + problems.map(p => ' - ' + p).join('\n')); process.exit(1); }
console.log('sitebar.check ok');
