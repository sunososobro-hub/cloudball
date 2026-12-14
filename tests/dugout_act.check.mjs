/* #1676 part 10: the studio act 休息室 (dugclap) in render/game.js picks only pitches with a run scoring, and the seed bank holds enough of them
 * (plain Node: the act's filter is the same test rail.js scoreTimes runs). static.mjs-style usage: node tests/dugout_act.check.mjs */
import { readFileSync } from 'node:fs';
import { simGame } from '../engine/index.js';
import { scoreTimes } from '../render/rail.js';
const bad = [], B = m => { if (bad.length < 30) bad.push(m); };
const src = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
const row = src.match(/\['休息室','dugclap',[^\n]*\],\n/);
if (!row) B('game.js has no studio act dugclap');
else {
  const f = new Function('return e=>' + row[0].match(/,e=>(.*)\],\n$/)[1])();
  let n = 0;
  for (let sd = 1; sd <= 40; sd++) { const g = simGame(sd, {}); for (const e of g.ev) {
    const hit = !!f(e), want = scoreTimes(e).length > 0;
    if (hit !== want) B(`seed ${sd}: act filter ${hit} but scoreTimes ${want}`);
    if (hit) n++; } }
  if (n < 30) B(`seeds 1-40 hold only ${n} scoring pitches (the studio shows up to 30)`);
}
if (bad.length) { console.error('dugout_act check FAILED:\n' + bad.join('\n')); process.exit(1); }
console.log('dugout_act check OK');
