/* #1149 (part 4 of #1143), #1450 part 4: night.html and guide.html link ui/panels.css after ui/guide.css, and the sheet is on the A1 look:
 * cards = var(--panel) with var(--r) corners and a var(--rule) edge, 44 px controls, no colour literal (every colour from ui/site-look.css tokens),
 * no navy shadow; night.html's retry button is the site primary (.btn) and still hides when [hidden].
 * Usage: node tests/panels.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), problems = [];
const css = readFileSync(path.join(ROOT, 'ui/panels.css'), 'utf8');
for (const f of ['night', 'guide']) {
  const s = readFileSync(path.join(ROOT, f + '.html'), 'utf8'), a = s.indexOf('ui/guide.css'), b = s.indexOf('ui/panels.css');
  if (b < 0) problems.push(`${f}.html does not link ui/panels.css`); else if (a < 0 || b < a) problems.push(`${f}.html: ui/panels.css must come after ui/guide.css`);
}
if (!/border-radius:var\(--r\)/.test(css) || !/background:var\(--panel\)/.test(css)) problems.push('ui/panels.css lost the white card (var(--panel), var(--r) corners)');
const literal = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b(?![\w-]*\s*[{,])|rgba?\(|hsla?\(/gi);
if (literal) problems.push('ui/panels.css has colour literals (use site-look tokens): ' + literal.join(' '));
if (/box-shadow/.test(css)) problems.push('ui/panels.css draws a shadow (A1 cards are flat with a rule edge)');
if (!/#again\[hidden\]\s*\{\s*display:none/.test(css)) problems.push('ui/panels.css: #again must stay hidden when [hidden] (.btn sets display)');
{ const n = readFileSync(path.join(ROOT, 'night.html'), 'utf8'); if (!/<button id="again" class="btn"/.test(n)) problems.push('night.html: 再試一次 is not the site primary button (.btn)'); }
if (!/min-height:44px/.test(css)) problems.push('ui/panels.css lost the 44 px controls');
if (/:root\s*\{|color-scheme/.test(css)) problems.push('ui/panels.css declares its own palette');
if (problems.length) { console.error('panels.check FAIL\n' + problems.map(p => ' - ' + p).join('\n')); process.exit(1); }
console.log('panels.check ok');
