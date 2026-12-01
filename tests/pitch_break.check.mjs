/* #1100 part 9: the pitch factor `pf` the engine puts on a pitch event reaches the picture: render/game.js pitchBreak scales a pitch's break by it.
 * Fails when a factor above 1 does not break more than 1, below 1 does not break less, or no factor / 1 changes the old break.
 * static.mjs runs this file. Usage: node tests/pitch_break.check.mjs */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'render/game.js'), 'utf8');
const a = src.indexOf('const PITCH_BRK_IN='), b = src.indexOf('\n', src.indexOf('const pitchBreak=', a));
const { pitchBreak } = new Function(src.slice(a, b) + ';return{pitchBreak}')();
const R = [1, 0, 0], mag = v => Math.hypot(v[0], v[1]), problems = [];
for (const pt of ['滑球', '曲球', '變速球', '指叉球']) {
  const base = pitchBreak(pt, R), none = pitchBreak(pt, R, undefined), one = pitchBreak(pt, R, 1), hi = pitchBreak(pt, R, 1.4), lo = pitchBreak(pt, R, 0.6);
  if (JSON.stringify(base) !== JSON.stringify(none) || JSON.stringify(base) !== JSON.stringify(one)) problems.push(`${pt}: pf absent or 1 changes the break`);
  if (!(mag(hi) > mag(base))) problems.push(`${pt}: pf 1.4 does not break more`);
  if (!(mag(lo) < mag(base))) problems.push(`${pt}: pf 0.6 does not break less`);
}
if (problems.length) { console.log('FAIL pitch_break'); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log('ok pitch_break: pf scales the break of every pitch type, 1 / absent unchanged');
