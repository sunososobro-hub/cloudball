/* #1188: a selected chip / segment button must never lose to a stronger unselected rule (a friendly page stylesheet once set
 * `#friendlyMain .chip{background:#fff}`, which beat `.chip[aria-pressed="true"]{background:navy;color:#fff}`: white on white).
 * Static check, plain Node: in every CSS file, a rule that sets a background on `.chip` / `.seg button` and does not name
 * aria-pressed must be weaker (ids, then classes / attributes / pseudo-classes) than `.chip[aria-pressed="true"]`
 * (0,2,0) for the page's selected rule to win. A selector that names aria-pressed (`:not([aria-pressed="true"])`) is exempt
 * when it is only for the unselected state. Also: the file that restyles `.chip` by id must have a selected rule of its own. */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), bad = [];
const spec = sel => {
  const s = sel.replace(/"[^"]*"|'[^']*'/g, '""');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const cls = (s.match(/\.[\w-]+|\[[^\]]*\]|(?<!:):(?!:)[\w-]+/g) || []).filter(x => !/^:not$/.test(x)).length;
  return [ids, cls];
};
const weaker = ([ai, ac], [bi, bc]) => ai < bi || (ai === bi && ac < bc);
const SELECTED = [0, 2];
const files = ['ui', 'ui/site'].flatMap(d => readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.css')).map(f => `${d}/${f}`));
const dirs = ['.'].flatMap(d => readdirSync(path.join(ROOT, d)).filter(f => f.endsWith('.css')));
const rules = [];
for (const f of [...files, ...dirs]) {
  const css = readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) if (/background(-color)?\s*:/.test(m[2])) for (const sel of m[1].split(',')) rules.push([f, sel.trim().replace(/\s+/g, ' ')]);
}
const pressed = rules.map(r => r[1]).filter(x => /\[aria-pressed="true"\]/.test(x) && !/:not\(/.test(x));
for (const [f, sel] of rules) {
  if (!/\.chip\b|\.seg\s+button/.test(sel) || /aria-pressed/.test(sel) || /:disabled|:hover|:active|:focus/.test(sel)) continue;
  const mine = spec(sel);
  if (weaker(mine, SELECTED) || mine.join() === '0,1') continue;
  /* a selected rule on the same element (this selector + [aria-pressed="true"]) that is at least as strong keeps the selected state */
  const own = pressed.some(x => x.replace(/\[aria-pressed="true"\]/, '') === sel && !weaker(spec(x), mine));
  if (!own) bad.push(`${f}: "${sel}" sets a background with specificity ${mine} and no selected rule of its own; add :not([aria-pressed="true"]) or "${sel}[aria-pressed=\\"true\\"]"`);
}
if (bad.length) { console.error('chip_selected FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`chip_selected ok (${files.length + dirs.length} css files)`);
