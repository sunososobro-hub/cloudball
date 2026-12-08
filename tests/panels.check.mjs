/* #1149 (part 4 of #1143): night.html and guide.html link ui/panels.css (white A2 panels, 44 px chips) after ui/guide.css (which holds the shared look since #1144 part 2),
 * and the sheet keeps its panel shape (radius 18, white, 44 px controls) and declares no palette of its own.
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
if (!/border-radius:18px/.test(css) || !/background:#fff/.test(css)) problems.push('ui/panels.css lost the white radius-18 panel');
if (!/min-height:44px/.test(css)) problems.push('ui/panels.css lost the 44 px controls');
if (/:root\s*\{|color-scheme/.test(css)) problems.push('ui/panels.css declares its own palette');
if (problems.length) { console.error('panels.check FAIL\n' + problems.map(p => ' - ' + p).join('\n')); process.exit(1); }
console.log('panels.check ok');
