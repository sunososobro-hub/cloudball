/* One look (#1144): every root page except the two 3D views links ui/guide.css (light base, #1025), and no other
 * stylesheet or inline <style> on those pages declares color-scheme or its own :root colour palette.
 * Dark surfaces are a short named list below; a page that needs another one adds it here with the owner's issue.
 * Usage: node tests/sitelook.check.mjs */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DARK_PAGES = ['play.html', 'park.html'];                       // the 3D views stay dark
/* ui/site-look.css is the single token file (#1450): the only stylesheet allowed to declare the palette */
const TOKEN_FILE = 'ui/site-look.css';
const DARK_SURFACES = {};
/* pending, not yet on the look: page -> stylesheets skipped (none left: baseball9.html moved onto the look in #1142) */
const PENDING = {};

const problems = [];
const pages = readdirSync(ROOT).filter(f => f.endsWith('.html') && !DARK_PAGES.includes(f));
const paletteOf = css => {
  const out = [];
  if (/color-scheme\s*:/.test(css)) out.push('color-scheme');
  for (const m of css.matchAll(/:root\s*\{([^}]*)\}/g))
    for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) if (/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(d[2])) out.push(d[1]);
  return out;
};
for (const page of pages) {
  const src = readFileSync(path.join(ROOT, page), 'utf8');
  const links = [...src.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(m => m[1]).filter(h => !/^https?:/.test(h)).map(h => h.split(/[?#]/)[0]);
  const pending = PENDING[page] || [];
  if (!links.includes('ui/guide.css') && !pending.length) problems.push(`${page} does not link ui/guide.css`);
  if (!links.includes(TOKEN_FILE) && !pending.length) problems.push(`${page} does not link ${TOKEN_FILE}`);
  if (links.includes(TOKEN_FILE) && links.indexOf(TOKEN_FILE) < links.indexOf('ui/guide.css')) problems.push(`${page} links ${TOKEN_FILE} before ui/guide.css`);
  for (const m of src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) for (const v of paletteOf(m[1])) problems.push(`${page}: inline <style> declares ${v}`);
  for (const css of links) {
    if (css === 'ui/guide.css' || css === TOKEN_FILE || pending.includes(css)) continue;
    if (!existsSync(path.join(ROOT, css))) continue;
    const allow = DARK_SURFACES[css];
    for (const v of paletteOf(readFileSync(path.join(ROOT, css), 'utf8'))) if (!(allow && allow.test(v))) problems.push(`${page}: ${css} declares ${v}`);
  }
}
{ const g = readFileSync(path.join(ROOT, 'ui/guide.css'), 'utf8'); if (/color-scheme\s*:\s*dark/.test(g)) problems.push('ui/guide.css base is dark'); if (paletteOf(g).length) problems.push('ui/guide.css declares a palette (tokens live in ' + TOKEN_FILE + ')'); }
{ const t = readFileSync(path.join(ROOT, TOKEN_FILE), 'utf8'); if (/color-scheme\s*:\s*dark/.test(t)) problems.push(TOKEN_FILE + ' base is dark'); for (const need of ['--paper:#f2eee3', '--ink:#26231e', '--field:#2c5a43', '--stub:#e0ab35', '--rule:#d6cfbe', '--soft-ink:#6d675c']) if (!t.includes(need)) problems.push(TOKEN_FILE + ' lacks ' + need); }
/* #1450 part 6: ui/agent.css (the maker wizard) has no colour of its own: only token vars, #fff on the field-green stage buttons and the stage-cap shadow */
{ const a = readFileSync(path.join(ROOT, 'ui/agent.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const hex = [...a.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(m => m[0].toLowerCase()).filter(h => !['#fff', '#000a'].includes(h)); if (hex.length) problems.push('ui/agent.css has its own colours: ' + [...new Set(hex)].join(' ')); }
/* #1450 part 8: ui/site/teams.css (球團 team cards) has no colour literal: tokens only, flat cards (no shadow), type from the scale vars */
{ const t = readFileSync(path.join(ROOT, 'ui/site/teams.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const lit = [...t.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)].map(m => m[0]); if (lit.length) problems.push('ui/site/teams.css has its own colours: ' + [...new Set(lit)].join(' ')); if (/box-shadow/.test(t)) problems.push('ui/site/teams.css draws a shadow'); if (/font-size:\s*\d/.test(t)) problems.push('ui/site/teams.css sets a px font-size off the token scale'); }
/* #1450 part 10: ui/guide.css (the shared base) has no colour literal: tokens from ui/site-look.css only */
{ const t = readFileSync(path.join(ROOT, 'ui/guide.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); const lit = [...t.matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)].map(m => m[0]); if (lit.length) problems.push('ui/guide.css has its own colours: ' + [...new Set(lit)].join(' ')); }
/* #1450 part 11: ui/site/home.css (首頁) has no colour literal: tokens from ui/site-look.css only; the ticket notch mask stops (alpha, not colour) are skipped */
const litOf = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?:-webkit-)?mask\s*:[^;}]*/g, '').matchAll(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi)].map(m => m[0]);
{ const lit = litOf(readFileSync(path.join(ROOT, 'ui/site/home.css'), 'utf8')); if (lit.length) problems.push('ui/site/home.css has its own colours: ' + [...new Set(lit)].join(' ')); }
if (litOf('.a{mask:radial-gradient(#0000,#000)}').length || litOf('.a{color:#b3261e}').join() !== '#b3261e') problems.push('self-test: home.css literal scan is wrong');
/* the guard itself: it must see a planted dark palette and a missing link */
if (!paletteOf(':root{color-scheme:dark;--bg:#000}').includes('color-scheme') || !paletteOf(':root{--bg:#000}').includes('--bg')) problems.push('self-test: palette scan missed a planted palette');
if (problems.length) { console.error('sitelook: FAIL\n' + problems.map(p => '  ' + p).join('\n')); process.exit(1); }
console.log(`sitelook: ok (${pages.length} pages, pending: ${Object.keys(PENDING).join(', ') || 'none'})`);
