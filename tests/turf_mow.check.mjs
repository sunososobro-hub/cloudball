/* #1669 (owner 2026-12-13: 「好像草不會長這麼高 ?」): the turf is mown (render/park_looks/turf.js MOW, tuftH, the layers' `h`, `width`, `foot`).
 * Plain Node. Runs the placement of every layer at its largest count and the tuft meshes, and checks:
 * - no layer's height range passes MOW.CAP or is wider than MOW.VAR; the near range holds the lip (LIP.H), the edge tufts are no taller
 *   than the step they stand on;
 * - every placed tuft ends at or under its layer's top (no multiplier on top of the range), away from an edge inside the range, so
 *   the top is even to MOW.VAR; no mesh vertex stands above the tuft height (the height is the real top);
 * - the far silhouette is kept sideways: the mean blade width in metres of every layer is what the tall grass had (within 15 %);
 * - not more to draw: same vertices and triangles per tuft, same counts, and less blade area per layer than the tall grass;
 * - `?off=mow` on the dev site is the tall grass, value for value (the numbers of dev 881f77d2), and only there. */
import { MOW, MOWN, LIP, NEAR, FAR, EDGE, EDGE_MAX, TUFT_COUNT, TUFT_FLOATS as F, FRINGE, placeLayer, placeEdge, tuftGeometry, tuftH, TALL_AMP, grassDist } from '../render/park_looks/turf.js';
const bad = [], b = m => bad.push(m), cm = v => (v * 100).toFixed(1);
/* the tall grass: the same module evaluated as the dev site with ?off=mow */
globalThis.window = { SITE: { dev: true } }; globalThis.location = { search: '?off=mow' };
const tall = await import('../render/park_looks/turf.js?off=mow');
globalThis.location = { search: '?off=mowing' }; const other = await import('../render/park_looks/turf.js?off=mowing');
globalThis.window = { SITE: { dev: false } }; globalThis.location = { search: '?off=mow' }; const prod = await import('../render/park_looks/turf.js?prod');
delete globalThis.window; delete globalThis.location;
if (!MOWN || tall.MOWN || !other.MOWN || !prod.MOWN) b(`switch: mown ${MOWN}, ?off=mow ${tall.MOWN}, another key ${other.MOWN}, production ${prod.MOWN}`);

/* 1. the ranges */
for (const L of [NEAR, FAR, EDGE]) {
  const [h0, h1] = L.h;
  if (!(h0 > 0 && h1 > h0)) b(`${L.name}: height range ${L.h}`);
  if (!(h1 <= MOW.CAP + 1e-9)) b(`${L.name}: top ${cm(h1)} cm passes the cap ${cm(MOW.CAP)} cm`);
  if (!(h1 - h0 <= MOW.VAR + 1e-9)) b(`${L.name}: range ${cm(h1 - h0)} cm is wider than ${cm(MOW.VAR)} cm`);
  if (L.tall) b(`${L.name}: tall without the switch`);
}
if (!(MOW.CAP <= .04 && MOW.VAR <= .01)) b(`MOW ${JSON.stringify(MOW)} is looser than the decision (4 cm, 1 cm)`);
if (!(NEAR.h[0] >= .02 && NEAR.h[0] <= LIP.H && LIP.H <= NEAR.h[1])) b(`near range ${NEAR.h} does not hold the lip ${LIP.H}`);
if (!(EDGE.h[1] <= LIP.H + 1e-9)) b(`edge tufts (${cm(EDGE.h[1])} cm) tower over the ${cm(LIP.H)} cm step`);
/* tuftH never leaves the range, whatever the draws */
for (const L of [NEAR, FAR, EDGE]) for (const q of [0, .5, 1]) for (const c of [-1, 0, .5, 1, 3]) for (const f of [0, 1]) {
  const h = tuftH(L, q, c, f, TALL_AMP.near); if (!(h >= L.h[0] / 2 - 1e-9 && h <= L.h[1] + 1e-9)) b(`${L.name}: tuftH(${q}, ${c}, ${f}) = ${h}`); }

/* 2. every placed tuft, at the largest counts (desktop), with and without the rim */
const sets = M => [[M.NEAR, M.placeLayer(M.NEAR, TUFT_COUNT.desktop.near[2])], [M.FAR, M.placeLayer(M.FAR, TUFT_COUNT.desktop.far[2])],
  [M.EDGE, M.placeEdge(EDGE_MAX.desktop)], [M.EDGE, M.placeEdge(EDGE_MAX.desktop, undefined, true)]];
const stat = (L, T) => { const n = T.length / F; let s = 0, s2 = 0, top = 0, lo = Infinity, hi = 0;
  for (let i = 0; i < n; i++) { const h = T[i * F + 3]; s += h; s2 += h * h; top = Math.max(top, h);
    if (grassDist(T[i * F], T[i * F + 1]) >= FRINGE) { lo = Math.min(lo, h); hi = Math.max(hi, h); } }
  return { n, mean: s / n, sq: s2, top, lo, hi }; };
/* blade area of one unit tuft (the shader scales x, y and z by the height: area in m2 = this x height^2) and its mean root width */
const unit = L => { const g = tuftGeometry(L), P = i => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]; let a = 0, top = 0;
  for (let i = 0; i < g.idx.length; i += 3) { const [A, B, C] = [P(g.idx[i]), P(g.idx[i + 1]), P(g.idx[i + 2])], u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]);
    a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }
  for (let i = 1; i < g.pos.length; i += 3) top = Math.max(top, g.pos[i]);
  return { a, top, nv: g.pos.length / 3, ni: g.idx.length }; };
const now = sets({ NEAR, FAR, EDGE, placeLayer, placeEdge }).map(([L, T]) => [L, stat(L, T), unit(L)]);
const was = sets(tall).map(([L, T]) => [L, stat(L, T), unit(L)]);
const TALL = { near: { h: [.035, .13], width: .13 }, far: { h: [.08, .24], width: .28 }, edge: { h: [.05, .15], width: .12 } };
const line = [];
now.forEach(([L, S, U], i) => {
  const [WL, WS, WU] = was[i], tag = L.name + (i === 3 ? ' (rim)' : '');
  if (S.n !== WS.n) b(`${tag}: ${S.n} tufts, the tall grass ${WS.n}`);
  if (!(S.top <= L.h[1] + 1e-6 && S.top <= MOW.CAP + 1e-6)) b(`${tag}: a tuft stands ${cm(S.top)} cm`);
  /* i 3 (rim) tapers by another distance than grassDist: its floor is the half height */
  if (!(S.lo >= (i === 3 ? L.h[0] / 2 : L.h[0]) - 1e-6 && S.hi - S.lo <= MOW.VAR + 1e-6)) b(`${tag}: inner tufts ${cm(S.lo)}-${cm(S.hi)} cm`);
  if (!(U.top <= 1 + 1e-9)) b(`${tag}: a blade vertex stands above the tuft height (${U.top})`);
  if (U.nv !== WU.nv || U.ni !== WU.ni) b(`${tag}: mesh ${U.nv} vertices / ${U.ni} indices, was ${WU.nv} / ${WU.ni}`);
  const w = L.width * S.mean, ww = WL.width * WS.mean;
  if (!(Math.abs(w / ww - 1) <= .15)) b(`${tag}: mean blade width ${(w * 1e3).toFixed(1)} mm, the tall grass ${(ww * 1e3).toFixed(1)} mm`);
  if (!(U.a * S.sq < WU.a * WS.sq)) b(`${tag}: blade area ${(U.a * S.sq).toFixed(1)} m2, the tall grass ${(WU.a * WS.sq).toFixed(1)} m2`);
  const T0 = TALL[L.name];
  if (!WL.tall || WL.h[0] !== T0.h[0] || WL.h[1] !== T0.h[1] || WL.width !== T0.width || (WL.foot || 1) !== 1) b(`${tag}: ?off=mow is not the old layer (${JSON.stringify(WL)})`);
  if (!(WS.top > .15)) b(`${tag}: ?off=mow tops at ${cm(WS.top)} cm (the tall grass passed 17 cm)`);
  if (i !== 3) line.push(`${L.name} ${cm(S.lo)}-${cm(S.top)} cm (was up to ${cm(WS.top)}), blade ${(w * 1e3).toFixed(0)} mm, area x${(U.a * S.sq / (WU.a * WS.sq)).toFixed(2)}`);
});

if (bad.length) { console.error('turf_mow.check FAILED\n' + bad.join('\n')); process.exit(1); }
console.log('turf_mow.check ok: ' + line.join('; '));
