/* #1056: the pure part of the park look preview (render/park_looks/tour.js, plain Node). Look B1 flies the same wide shot as
 * look A (the entry-card drift of render/intro_cam.js); the low shot stays on the foul grass at eye height; the field layout test
 * agrees with the field map's shapes; every grass tuft is on grass, the scatter is the same every load; the wall u is monotone over the arc; the blade budget cuts on
 * slow frames, grows on fast ones and stays in its bounds. static.mjs runs this file. Usage: node tests/park_looks.check.mjs */
import { tourShot, shotParam, CF_SWAY, groundAt, placeTufts, nextBudget, wallU, WALL_R, LOW_FROM, BLADE_REACH, TUFT_H, FT_SLOW, FT_FAST } from '../render/park_looks/tour.js';
import { introShot } from '../render/intro_cam.js';
import { lodDist, NEAR } from '../render/park_looks/turf.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
for (let t = 0; t <= 120; t += .5) {
  if (JSON.stringify(tourShot('wide', t)) !== JSON.stringify(introShot(t))) b(`t=${t} wide shot is not look A's drift`);
  const c = tourShot('low', t);
  if (c.y !== LOW_FROM[1] || groundAt(c.x, c.z) !== 'grass') b(`t=${t} low shot off the grass (${c.x.toFixed(1)}, ${c.z.toFixed(1)})`);
  if (!(c.tz - c.z < -40)) b(`t=${t} low shot not aimed down-field`);
}
/* #1420 hero: the centre-field pitch camera sees plate and mound, sits behind the wall, drifts within CF_SWAY, and its zoom makes the
 * mound-to-plate grass near grass for the turf (lodDist under the NEAR layer's fade-out) */
for (let t = 0; t <= 80; t += .5) {
  const c = tourShot('cf', t), f = [c.tx - c.x, c.ty - c.y, c.tz - c.z], fl = Math.hypot(...f);
  if (!(Math.hypot(c.x, c.z) > WALL_R) || Math.abs(c.x - tourShot('cf', 0).x) > CF_SWAY + 1e-9) b(`t=${t} cf shot off its post`);
  for (const [px, pz] of [[0, 0], [0, -18.4], [0, -9]]) {
    const v = [px - c.x, -c.y, pz - c.z], cos = (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / (fl * Math.hypot(...v));
    if (Math.acos(Math.min(1, cos)) * 180 / Math.PI > c.fov / 2) b(`t=${t} cf shot does not show (${px}, ${pz})`);
  }
  if (!(lodDist(Math.hypot(c.x, c.y, c.z + 9), c.fov) < NEAR.fade[0])) b(`t=${t} cf shot: mound-to-plate grass is not near grass`);
}
if (shotParam('cf') !== 'cf' || shotParam('low') !== 'low' || shotParam(null) !== 'wide' || shotParam('x') !== 'wide') b('shotParam');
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
/* the wall's ad-board u (the baked GLB has field-frame UVs): runs 0..1 over the 135..225 deg arc, mirrored, monotone, never outside */
const wu = a => { const t = (180 + a) * Math.PI / 180; return wallU(Math.sin(t) * WALL_R, Math.cos(t) * WALL_R); };
if (Math.abs(wu(-45) - 1) > 1e-9 || Math.abs(wu(45)) > 1e-9 || Math.abs(wu(0) - .5) > 1e-9) b(`wallU ends/middle: ${wu(-45)}, ${wu(0)}, ${wu(45)}`);
for (let a = -45; a < 45; a += 1) if (!(wu(a) > wu(a + 1))) b(`wallU not monotone at ${a} deg`);
if (wallU(0, WALL_R) < 0 || wallU(WALL_R, 0) > 1) b('wallU leaves 0..1');
if (bad.length) { console.error('park_looks check FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`park_looks check OK: shots, layout, wall u, ${N} tufts, budget`);
