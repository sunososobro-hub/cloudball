/* #1670 part 4: the cheap regulation mound of the lower tiers (render/mound_lite.js, pure). It samples mound_shape.js regMoundY, so the mesh
 * the figures stand on (stand.js) is the one drawn: crown 10 in over the rubber, the ruled 1 in / ft front, nothing outside the 18 ft circle,
 * triangles face up, indices in range. game.js builds the mesh as `old:mound`, props/mound.js hides it on max, stand.js reads regMoundY on every tier. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { liteMound, LITE_MOUND } from '../render/mound_lite.js';
import { MOUND_REG as M, regMoundY } from '../render/mound_shape.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), bad = [], fail = m => bad.push(m);
const D = liteMound(), P = D.pos, at = (x, z) => {                  /* the mesh height under (x, z): bilinear over its grid */
  const fx = (x - D.x0) / LITE_MOUND.STEP, fz = (z - D.z0) / LITE_MOUND.STEP, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j,
    y = (a, b) => P[3 * (b * D.nx + a) + 1] - LITE_MOUND.LIFT;
  return y(i, j) * (1 - u) * (1 - v) + y(i + 1, j) * u * (1 - v) + y(i, j + 1) * (1 - u) * v + y(i + 1, j + 1) * u * v;
};
const rz = (M.RUBBER[2] + M.RUBBER[3]) / 2;
if (Math.abs(at(0, rz) - 10 * .0254) > .004) fail(`crown over the rubber ${at(0, rz)} m, want 10 in (.254)`);
const s0 = at(0, M.SLOPE_Z + .5), s1 = at(0, M.SLOPE_Z + 2.5);
if (Math.abs((s0 - s1) / 2 - .0254 / .3048) > .004) fail(`front slope ${(s0 - s1) / 2}, want 1 in per ft (${.0254 / .3048})`);
for (let k = 0; k < P.length; k += 3) {
  const x = P[k], y = P[k + 1] - LITE_MOUND.LIFT, z = P[k + 2];
  if (Math.abs(y - regMoundY(x, z)) > 1e-6) { fail(`vertex ${k / 3} is not regMoundY`); break; }
}
let up = 0, down = 0, out = 0;
for (let t = 0; t < D.idx.length; t += 3) {
  const [a, b, c] = [D.idx[t], D.idx[t + 1], D.idx[t + 2]];
  if (Math.max(a, b, c) * 3 >= P.length) out++;
  const e1 = [0, 1, 2].map(k => P[3 * b + k] - P[3 * a + k]), e2 = [0, 1, 2].map(k => P[3 * c + k] - P[3 * a + k]);
  (e1[2] * e2[0] - e1[0] * e2[2] > 0 ? up++ : down++);              /* y of e1 x e2 */
}
if (out) fail(`${out} triangles point outside the vertex buffer`);
if (down || !up) fail(`${down} triangles face down, ${up} up (want all up)`);
if (D.idx.length / 3 > 5000) fail(`${D.idx.length / 3} triangles: not cheap`);
const game = readFileSync(path.join(ROOT, 'render/game.js'), 'utf8'), prop = readFileSync(path.join(ROOT, 'render/props/mound.js'), 'utf8');
if (!/name='old:mound'/.test(game)) fail("game.js does not build the 'old:mound' mesh");
if (!/old:c=>c\.old\('mound'\)/.test(prop)) fail('props/mound.js does not hide old:mound on max');
if (!/standReg\(x,z\)/.test(game)) fail('game.js stand surface does not use regMoundY on the lower tiers');
/* The last 25 cm of the 3.048 m front blend into the grass. Sampling at
 * +3.5 m was outside the grid, yielding NaN and silently passing. */
if (!Number.isFinite(s0-s1)) fail('slope samples outside the grid');
if (D.uv.length !== 2*P.length/3) fail('missing UVs');
let rim = 0;
for (const i of new Set(D.idx)) {
  const x = P[i*3], z = P[i*3+2], r = Math.hypot(x-M.C[0],z-M.C[1]);
  if (!Number.isFinite(r+D.uv[2*i]+D.uv[2*i+1]) || r>M.R+2e-6) fail('clay outside mound');
  if (Math.abs(r-M.R)<2e-6) rim++;
  if (Math.abs(D.uv[2*i]-(x-D.x0)/(2*M.R))>1e-6 ||
      Math.abs(1-D.uv[2*i+1]-(z-D.z0)/(2*M.R))>1e-6) fail('misaligned mound paint');
}
if (rim<64) fail('coarse rim');
if (bad.length) { console.error('mound_lite.check FAILED\n' + bad.join('\n')); process.exit(1); }
console.log(`mound_lite.check ok (${D.idx.length / 3} triangles)`);
