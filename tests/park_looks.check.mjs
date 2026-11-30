/* #1056: the pure part of the park look preview (render/park_looks/tour.js, plain Node). Look B1 flies the same wide shot as
 * look A (the entry-card drift of render/intro_cam.js); the low shot stays on the foul grass at eye height; the field layout test
 * agrees with the field map's shapes; every grass tuft is on grass, the scatter is the same every load; the blade budget cuts on
 * slow frames, grows on fast ones and stays in its bounds. static.mjs runs this file. Usage: node tests/park_looks.check.mjs */
import { tourShot, groundAt, placeTufts, nextBudget, LOW_FROM, BLADE_REACH, TUFT_H, FT_SLOW, FT_FAST } from '../render/park_looks/tour.js';
import { parkLayout, STANDS, TOWERS } from '../render/park_looks/layout.js';
import { readFileSync, statSync } from 'node:fs';
import { introShot } from '../render/intro_cam.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
for (let t = 0; t <= 120; t += .5) {
  if (JSON.stringify(tourShot('wide', t)) !== JSON.stringify(introShot(t))) b(`t=${t} wide shot is not look A's drift`);
  const c = tourShot('low', t);
  if (c.y !== LOW_FROM[1] || groundAt(c.x, c.z) !== 'grass') b(`t=${t} low shot off the grass (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`);
  if (!(c.tz - c.z < -40)) b(`t=${t} low shot not aimed down-field`);
}
for (const [x, z, want] of [[0, 0, 'dirt'], [0, -18.4, 'dirt'], [0, -60, 'grass'], [0, -108, 'dirt'], [0, -115, 'out'], [0, -30, 'grass'], [-14, -32, 'dirt'], [-40, -30, 'grass'], [-60, 10, 'out'], [0, 25, 'out']])
  if (groundAt(x, z) !== want) b(`groundAt(${x}, ${z}) = ${groundAt(x, z)}, want ${want}`);
const N = 5000, T = placeTufts(N), T2 = placeTufts(N);
if (T.length !== N * 5 || T.some((v, i) => v !== T2[i])) b('tuft scatter not deterministic or short');
let near = 0;
for (let i = 0; i < N; i++) {
  const [x, z, , h] = T.subarray(i * 5, i * 5 + 4), d = Math.hypot(x, z);
  if (groundAt(x, z) !== 'grass') b(`tuft ${i} on ${groundAt(x, z)} at (${x.toFixed(1)}, ${z.toFixed(1)})`);
  if (d > BLADE_REACH || h < TUFT_H[0] || h > TUFT_H[1]) b(`tuft ${i} out of range (d ${d.toFixed(1)}, h ${h.toFixed(3)})`);
  if (d < BLADE_REACH / 2) near++;
}
if (near < N * .35) b(`only ${near} of ${N} tufts in the near half: the cameras look from the plate`);
if (!(nextBudget(1000, FT_SLOW + 5, 100, 5000) < 1000)) b('slow frames do not cut the blades');
if (!(nextBudget(1000, FT_FAST - 5, 100, 5000) > 1000)) b('fast frames do not grow the blades');
if (nextBudget(1000, (FT_SLOW + FT_FAST) / 2, 100, 5000) !== 1000) b('steady frames change the blades');
if (nextBudget(110, 99, 100, 5000) !== 100 || nextBudget(4900, 1, 100, 5000) !== 5000) b('budget leaves its bounds');
/* part 2: the bake's layout dump is plain JSON of the park park.js builds; the baked files exist, the lightmap stays small */
const lay = JSON.parse(JSON.stringify(parkLayout()));
if (lay.stands.length !== 12 || lay.towers.length !== 6 || JSON.stringify(lay.stands) !== JSON.stringify(STANDS) || JSON.stringify(lay.towers) !== JSON.stringify(TOWERS)) b('layout dump does not match park.js stands / towers');
if (lay.stands.some(s => s.length !== 7 || s.some(v => typeof v === 'boolean' ? false : !Number.isFinite(v)))) b('a stand row has a missing or non-finite number');
const bake = JSON.parse(readFileSync(new URL('../assets/park/park_b1_bake.json', import.meta.url)));
if (!(bake.lightScale > 0) || bake.uv.join() !== 'uv0,lightmap' || !(bake.meanLit > .2 && bake.meanLit < .9)) b('bake meta out of range: ' + JSON.stringify(bake));
if (statSync(new URL('../assets/park/park_b1_lightmap.webp', import.meta.url)).size > 300e3) b('lightmap WebP over 300 KB');
if (readFileSync(new URL('../assets/park/park_b1.glb', import.meta.url)).subarray(0, 4).toString() !== 'glTF') b('park_b1.glb is not a GLB');
if (bad.length) { console.error('park_looks check FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`park_looks check OK: shots, layout, ${N} tufts, budget, layout dump, bake files`);
