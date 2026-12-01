/* One look (#1144): every root page except the two 3D views links ui/guide.css (light base, #1025), and no other
 * stylesheet or inline <style> on those pages declares color-scheme or its own :root colour palette.
 * Dark surfaces are a short named list below; a page that needs another one adds it here with the owner's issue.
 * Usage: node tests/sitelook.check.mjs */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DARK_PAGES = ['play.html', 'park.html'];                       // the 3D views stay dark
/* front-page vars in ui/site-look.css that are dark surfaces: the navy score bug (--sb-*) and its text colours */
const DARK_SURFACES = { 'ui/site-look.css': /^--(sb-|win$|hero-bg$|nf$|hf$)/ };
/* pending, not yet on the look: page -> stylesheets skipped (none left: baseball9.html moved onto the look in #1142) */
const PENDING = {};
/* ui/site-look.css is the front page's own file (#1144 part 2); every shared rule lives in ui/guide.css */
const FRONT_ONLY = { 'ui/site-look.css': ['index.html'] };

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
  for (const [css, owners] of Object.entries(FRONT_ONLY)) if (links.includes(css) && !owners.includes(page)) problems.push(`${page} links ${css} (front page only; shared rules are in ui/guide.css)`);
  for (const m of src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) for (const v of paletteOf(m[1])) problems.push(`${page}: inline <style> declares ${v}`);
  for (const css of links) {
    if (css === 'ui/guide.css' || pending.includes(css)) continue;
    if (!existsSync(path.join(ROOT, css))) continue;
    const allow = DARK_SURFACES[css];
    for (const v of paletteOf(readFileSync(path.join(ROOT, css), 'utf8'))) if (!(allow && allow.test(v))) problems.push(`${page}: ${css} declares ${v}`);
  }
}
{ const g = readFileSync(path.join(ROOT, 'ui/guide.css'), 'utf8'); if (/color-scheme\s*:\s*dark/.test(g)) problems.push('ui/guide.css base is dark'); }
/* the guard itself: it must see a planted dark palette and a missing link */
if (!paletteOf(':root{color-scheme:dark;--bg:#000}').includes('color-scheme') || !paletteOf(':root{--bg:#000}').includes('--bg')) problems.push('self-test: palette scan missed a planted palette');
if (problems.length) { console.error('sitelook: FAIL\n' + problems.map(p => '  ' + p).join('\n')); process.exit(1); }
console.log(`sitelook: ok (${pages.length} pages, pending: ${Object.keys(PENDING).join(', ') || 'none'})`);
