/* #1450 part 9: ui/site-data.css, ui/site/minors.css and ui/site/me.css carry no colour literal; every colour is a ui/site-look.css token.
 * Usage: node tests/sitelit.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), problems = [];
const read = f => readFileSync(path.join(ROOT, f), 'utf8');
for (const f of ['ui/site-data.css', 'ui/site/minors.css', 'ui/site/me.css']) {
  const hit = read(f).replace(/\/\*[\s\S]*?\*\//g, '').match(/#[0-9a-f]{3,8}\b(?![\w-]*\s*[{,])|rgba?\(|hsla?\(/gi);
  if (hit) problems.push(`${f} has colour literals (use ui/site-look.css tokens): ${hit.join(' ')}`);
}
const look = read('ui/site-look.css');
for (const t of ['--track', '--track2', '--scrim', '--lift', '--field-wash', '--on-team']) if (!new RegExp(t + ':').test(look)) problems.push(`ui/site-look.css lost ${t}`);
if (problems.length) { console.error('sitelit.check FAIL\n' + problems.map(p => ' - ' + p).join('\n')); process.exit(1); }
console.log('sitelit.check ok');
