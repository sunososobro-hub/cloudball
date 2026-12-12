/* #1567: per-seat crowd variety (render/crowd_look.js, plain Node). Over a grid of seats: >= 4 skin tones, 3 shirt patterns, 3 accessories
 * (incl. none) all appear with roughly the stated shares; a look depends only on the seat position (same call = same look, and a shuffled
 * visit order changes nothing); the module has no Math.random / Date. static.mjs runs this file. Usage: node tests/crowd_look.check.mjs */
import { readFileSync } from 'node:fs';
import { fanLook, CROWD_SKIN, CROWD_PAT, CROWD_ACC, CROWD_PAT_W, CROWD_ACC_W } from '../render/crowd_look.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
const seats = []; for (let r = 0; r < 40; r++) for (let c = 0; c < 100; c++) seats.push([c * .55 - 27, 60 + r * .8]);
const cnt = (n, f) => { const a = Array(n).fill(0); for (const [x, z] of seats) a[f(fanLook(x, z))]++; return a; };
const skin = cnt(CROWD_SKIN.length, l => CROWD_SKIN.indexOf(l.skin)), pat = cnt(CROWD_PAT.length, l => l.pat), acc = cnt(CROWD_ACC.length, l => l.acc);
if (skin.filter(n => n > 0).length < 4) b(`skin tones used ${skin}`);
if (pat.filter(n => n > 0).length < 3) b(`patterns used ${pat}`);
if (acc.filter(n => n > 0).length < 3) b(`accessories used ${acc}`);
CROWD_PAT_W.forEach((w, i) => { if (Math.abs(pat[i] / seats.length - w) > .05) b(`pattern ${i} share ${pat[i] / seats.length} vs ${w}`); });
CROWD_ACC_W.forEach((w, i) => { if (Math.abs(acc[i] / seats.length - w) > .05) b(`accessory ${i} share ${acc[i] / seats.length} vs ${w}`); });
const first = seats.map(([x, z]) => JSON.stringify(fanLook(x, z))), rev = seats.slice().reverse().map(([x, z]) => JSON.stringify(fanLook(x, z))).reverse();
if (first.join() !== rev.join()) b('look depends on visit order');
if (new Set(first).size < 20) b('crowd reads as one model: ' + new Set(first).size + ' distinct looks');
const src = readFileSync(new URL('../render/crowd_look.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
if (/Math\.random|Date/.test(src)) b('crowd_look.js uses Math.random / Date');
if (bad.length) { console.error('FAIL crowd_look:\n' + bad.join('\n')); process.exit(1); }
console.log(`ok crowd_look: skin ${skin}, pat ${pat}, acc ${acc}, ${new Set(first).size} distinct looks`);
