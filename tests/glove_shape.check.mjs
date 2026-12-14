/* #1678 part 6: render/glove_shape.js, the fielding glove as real shapes (pocket, finger stalls, thumb, web).
 * Fails when
 *   - any part is not a closed surface (an edge not shared by exactly two triangles) or is wound inward (signed volume <= 0: dark);
 *   - the catching face is not a bowl: the palm's +x surface at the centre must sit 12..30 mm behind the rim's (pocket depth);
 *   - the pocket would punch through the back (palm centre thickness < 20 mm);
 *   - there are not four finger stalls past the palm's end, tips not 20..32 cm from the wrist (a mitten or a giant), or two
 *     neighbouring stall tips closer than one stall width (they melt into one lump and stop reading as fingers);
 *   - the stall tips do not curl toward the pocket (+x) or the thumb tip is not on the thumb side past the first finger;
 *   - the web is not between the thumb tip and the first finger;
 *   - the glove's triangle count exceeds 1200 (it is drawn on nine fielders; budget stated in the PR).
 * Deterministic. Usage: node tests/glove_shape.check.mjs */
import {GLOVE, gloveParts, pocketDepth, webCentre} from '../render/glove_shape.js';
const bad = [], P = gloveParts(), parts = [...P.leather, P.web];
let tris = 0;
parts.forEach(({pos, idx}, pi) => {
  tris += idx.length / 3;
  const edges = new Map(), n = pos.length / 3, c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += pos[i * 3 + k] / n;
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    for (let e = 0; e < 3; e++) { const a = idx[t + e], b = idx[t + (e + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; edges.set(key, (edges.get(key) || 0) + 1) }
    const v = k => [0, 1, 2].map(j => pos[idx[t + k] * 3 + j] - c[j]), A = v(0), B = v(1), C = v(2);
    vol += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
  }
  if (!(vol > 0)) bad.push(`part ${pi}: signed volume ${vol} <= 0 (triangles wound inward)`);
  for (const [k, cnt] of edges) if (cnt !== 2) { bad.push(`part ${pi}: edge ${k} used ${cnt} times (not closed)`); break }
});
/* Pocket: the palm's catching-face vertices near the centre vs. its rim (the ring where the face meets the sides) */
const palm = P.leather[0], pc = GLOVE.palm.c, pr = GLOVE.palm.r;
let centreX = -1, rimX = -1, backX = 1;
for (let i = 0; i < palm.pos.length; i += 3) {
  const [x, y, z] = [palm.pos[i], palm.pos[i + 1], palm.pos[i + 2]], dy = (y - pc[1]) / pr[1], dz = (z - pc[2]) / pr[2], r = Math.hypot(dy, dz);
  if (r < .25) { centreX = Math.max(centreX, x); backX = Math.min(backX, x) }   /* front = the bowl floor, back = the back of the hand */
  if (r > .85 && r < .97 && x > pc[0]) rimX = Math.max(rimX, x);
}
const depth = (rimX - centreX) * 1000, thick = (centreX - backX) * 1000;
if (!(depth >= 12 && depth <= 30)) bad.push(`pocket depth ${depth.toFixed(1)} mm (rim minus centre on the catching face), want 12..30`);
if (!(thick >= 20)) bad.push(`palm centre only ${thick.toFixed(1)} mm thick: the pocket punches through`);
if (pocketDepth(pc[1] + pr[1], pc[2]) !== 0) bad.push('the pocket dish does not end at the palm rim');
/* Fingers */
const F = GLOVE.fingers, palmEnd = pc[1] - pr[1];
if (F.length !== 4) bad.push(`${F.length} finger stalls, want 4`);
F.forEach((s, i) => {
  const reach = -(s.t[1] - s.r[0]);
  if (!(s.t[1] < palmEnd)) bad.push(`finger ${i}: tip ${s.t[1]} not past the palm end ${palmEnd.toFixed(3)}`);
  if (!(reach >= .2 && reach <= .32)) bad.push(`finger ${i}: reaches ${(reach * 100).toFixed(1)} cm from the wrist, want 20..32`);
  if (!(s.t[0] > s.b[0])) bad.push(`finger ${i}: tip does not curl toward the pocket (+x)`);
  if (i) { const d = Math.hypot(...s.t.map((x, j) => x - F[i - 1].t[j])); if (d < Math.min(s.r[1], F[i - 1].r[1]) * 2) bad.push(`fingers ${i - 1}/${i}: tips ${(d * 1000).toFixed(0)} mm apart, less than one stall width`) }
});
const T = GLOVE.thumb, idxF = F[F.length - 1];
if (!(T.t[2] > idxF.t[2] && T.t[2] > idxF.b[2])) bad.push('the thumb tip is not on the thumb side (+z) of the first finger');
const W = webCentre();
if (!(W.c[2] > idxF.b[2] && W.c[2] < T.t[2])) bad.push(`web centre z ${W.c[2].toFixed(3)} not between the first finger and the thumb`);
const webPos = P.web.pos; let wz0 = 1, wz1 = -1;
for (let i = 2; i < webPos.length; i += 3) { wz0 = Math.min(wz0, webPos[i]); wz1 = Math.max(wz1, webPos[i]) }
if (!(wz0 < W.fingerPoint[2] + idxF.r[1] && wz1 > T.t[2] - T.r[1])) bad.push('the web does not reach from the first finger to the thumb');
if (tris > 1200) bad.push(`${tris} triangles, budget 1200`);
if (bad.length) { console.error('glove_shape FAIL\n' + bad.slice(0, 20).join('\n')); process.exit(1) }
console.log(`glove_shape ok: ${P.leather.length} leather parts + web, ${tris} triangles, pocket ${depth.toFixed(1)} mm deep, palm ${thick.toFixed(1)} mm at the centre`);
