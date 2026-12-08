/* Tight key-shadow frustum (#211, plain Node). render/keyfit.js:
 *   - no focus (or a bad one) gives the whole-park fit that game.js starts with
 *   - a focus moves the target onto the ground under it and keeps the light direction (position - target) unchanged
 *   - the tight box is smaller than the park box and still holds a 3 m radius around the focus along the light's sideways axes
 *   - #1457 part 5: the pitch-shot box keeps the light direction, is smaller than the park box, and holds the umpire, the plate group,
 *     the pitcher on the rubber (feet, head) and the tips of their cast shadows along the light's sideways axes
 *   - deterministic. static.mjs runs this file. Usage: node tests/keyfit.check.mjs */
import { keyFit, keyFitPitch, KEY_OFFSET, KEY_PARK_TARGET, KEY_PARK_HALF, KEY_TIGHT_HALF, KEY_PITCH_TARGET, KEY_PITCH_HALF } from '../render/keyfit.js';
const problems = [], bad = m => problems.push(m), eq = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
for (const f of [null, undefined, { x: NaN, y: 0, z: 0 }, { x: 1, y: 0 }]) { const r = keyFit(f); if (r.tight || r.half !== KEY_PARK_HALF || !eq(r.target, KEY_PARK_TARGET)) bad(`bad focus ${JSON.stringify(f)} did not give the park fit`); }
for (const f of [{ x: 0, y: 1.2, z: 0 }, { x: -0.8, y: 0, z: -0.4 }, { x: 3, y: 2, z: 30 }]) {
  const r = keyFit(f);
  if (!r.tight || r.half !== KEY_TIGHT_HALF) bad('focus did not give the tight fit');
  if (!eq(r.target, [f.x, 0, f.z])) bad('target is not on the ground under the focus');
  if (!eq(r.position.map((v, i) => v - r.target[i]), KEY_OFFSET)) bad('light direction changed');
  if (!eq(keyFit(f).position, r.position)) bad('not deterministic');
}
if (!(KEY_TIGHT_HALF < KEY_PARK_HALF && KEY_TIGHT_HALF >= 3)) bad('tight half-width out of range');
/* the focus' ground point projects to the box centre; a point 3 m away (any direction) stays inside half-width */
{ const d = KEY_OFFSET, L = Math.hypot(...d), up = [0, 1, 0], side = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(...side);
  const sx = side.map(v => v / sl), upv = [sx[1] * d[2] - sx[2] * d[1], sx[2] * d[0] - sx[0] * d[2], sx[0] * d[1] - sx[1] * d[0]].map(v => v / L);
  for (const p of [[3, 0, 0], [0, 0, 3], [0, 2.2, 0], [-3, 0, 0], [0, 0, -3]]) { const u = Math.abs(p[0] * sx[0] + p[1] * sx[1] + p[2] * sx[2]), v = Math.abs(p[0] * upv[0] + p[1] * upv[1] + p[2] * upv[2]); if (u > KEY_TIGHT_HALF || v > KEY_TIGHT_HALF) bad(`point ${p} falls outside the tight box`); } }
/* pitch shot: world points relative to the box centre, measured on the light's sideways (sx) and up (upv) axes */
{ const r = keyFitPitch(), d = KEY_OFFSET, L = Math.hypot(...d), up = [0, 1, 0], side = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(...side);
  const sx = side.map(v => v / sl), upv = [sx[1] * d[2] - sx[2] * d[1], sx[2] * d[0] - sx[0] * d[2], sx[0] * d[1] - sx[1] * d[0]].map(v => v / L);
  if (!r.tight || r.half !== KEY_PITCH_HALF || !(KEY_PITCH_HALF < KEY_PARK_HALF)) bad('pitch box not smaller than the park box');
  if (!eq(r.position.map((v, i) => v - r.target[i]), KEY_OFFSET)) bad('pitch box changed the light direction');
  if (!eq(r.target, KEY_PITCH_TARGET) || !eq(keyFitPitch().position, r.position)) bad('pitch box not deterministic');
  /* shadow tip of a point at height h: along -light direction down to the ground */
  const tip = p => { const k = p[1] / d[1]; return [p[0] - d[0] * k, 0, p[2] - d[2] * k]; };
  const people = [[0, 0, 1.5], [0, 0, .9], [-.8, 0, 0], [.8, 0, 0], [0, 0, -18.44], [-1, 0, -19.5], [1, 0, -17.5]];
  for (const [x, , z] of people) for (const p of [[x, 0, z], [x, 2.2, z], tip([x, 2.2, z]), [x - 1, 0, z], [x + 1, 0, z]]) {
    const q = p.map((v, i) => v - r.target[i]), u = Math.abs(q[0] * sx[0] + q[1] * sx[1] + q[2] * sx[2]), v = Math.abs(q[0] * upv[0] + q[1] * upv[1] + q[2] * upv[2]);
    if (u > KEY_PITCH_HALF || v > KEY_PITCH_HALF) bad(`pitch box misses ${p.map(n => n.toFixed(2))}`); } }
console.log(`keyfit: pitch ±${KEY_PITCH_HALF} m (${(2 * KEY_PITCH_HALF / 1024 * 100).toFixed(1)} cm/texel at 1024, park ${(2 * KEY_PARK_HALF / 1024 * 100).toFixed(1)})`);
console.log(`keyfit: park ±${KEY_PARK_HALF} m, tight ±${KEY_TIGHT_HALF} m`);
if (problems.length) { console.error('keyfit.check FAILED:\n' + problems.join('\n')); process.exit(1); }
console.log('keyfit.check OK');
