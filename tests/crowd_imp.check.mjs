/* #1421 D: the impostor crowd plan (render/park_looks/crowd_imp.js, plain Node). Atlas cells tile [0,1] without overlap; a camera straight
 * in front of a fan sees view 0, behind it view IMP_VIEWS/2, and views step evenly around; variants are fixed per fan; the crowd mostly
 * sits when quiet (stand share near IMP_STAND_BASE), stands far more when excited, waves are part of standing, and more excitement never
 * sits anyone down. static.mjs runs this file. Usage: node tests/crowd_imp.check.mjs */
import { IMP_VIEWS, IMP_FIGS, IMP_POSES, IMP_CELL, IMP_CELL_PHONE, IMP_STAND_BASE, IMP_STAND_HOT, atlasSize, atlasCell, viewIndex, fanVariant, fanPose, IMP_CARD, figureParts, fanCell, gameFans, cardGain, CARD_LIGHT_MIN, BODY, bodyPose, bodyTop, IMP_BUILDS, IMP_FOOT, IMP_BLEED_MIN_PX, cardSpan, bleedPx } from '../render/park_looks/crowd_imp.js';
import { seatCrowd } from '../render/park_looks/crowd_seats.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
const near = (a, c, e = 1e-9) => Math.abs(a - c) < e;
/* atlas */
const A = atlasSize(), P = atlasSize(IMP_CELL_PHONE);
if (A.cols !== IMP_VIEWS || A.rows !== IMP_FIGS * IMP_POSES.length) b(`atlas grid ${A.cols}x${A.rows}`);
if (A.w > 2048 || A.h > 2048 || P.w * 2 !== A.w || P.h * 2 !== A.h) b(`atlas ${A.w}x${A.h}, phone ${P.w}x${P.h}`);
let area = 0; const seen = new Set();
for (let f = 0; f < IMP_FIGS; f++) for (let p = 0; p < IMP_POSES.length; p++) for (let v = 0; v < IMP_VIEWS; v++) {
  const [u0, v0, u1, v1] = atlasCell(f, p, v), k = `${Math.round(u0 * 1e6)},${Math.round(v0 * 1e6)}`;
  if (u0 < 0 || v0 < -1e-12 || u1 > 1 + 1e-12 || v1 > 1 + 1e-12 || u1 <= u0 || v1 <= v0) b(`cell ${f},${p},${v} out of range`);
  if (seen.has(k)) b(`cell ${f},${p},${v} overlaps another`); seen.add(k); area += (u1 - u0) * (v1 - v0);
}
if (!near(area, 1, 1e-9)) b(`cells cover ${area} of the atlas`);
/* views: fan at (3, -40) facing yaw; camera placed at angle a around it (in the fan's yaw convention) */
for (const yaw of [0, 1, Math.PI, -2.5, 5]) for (let k = 0; k < IMP_VIEWS; k++) {
  const a = yaw + k * 2 * Math.PI / IMP_VIEWS + .1, cx = 3 + Math.sin(a) * 30, cz = -40 + Math.cos(a) * 30;
  const vi = viewIndex(3, -40, yaw, cx, cz);
  if (vi !== k) b(`yaw ${yaw}: camera at step ${k} sees view ${vi}`);
}
/* a real fan from the seat list, camera at home plate: seats face the field, so home is in the front half of views */
const S = seatCrowd(1); let front = 0, N = S.length / 6;
for (let i = 0; i < N; i++) { const vi = viewIndex(S[i * 6], S[i * 6 + 2], S[i * 6 + 3], 0, 0); if (vi <= 2 || vi >= IMP_VIEWS - 2) front++; }
if (front / N < .98) b(`only ${(100 * front / N).toFixed(0)}% of fans show their front to home plate`);
/* variants */
const V = Array.from({ length: 4000 }, (_, i) => fanVariant(i));
if (V.some((v, i) => JSON.stringify(v) !== JSON.stringify(fanVariant(i)))) b('variants not fixed');
for (let f = 0; f < IMP_FIGS; f++) { const n = V.filter(v => v.fig === f).length; if (n < 4000 / IMP_FIGS * .8) b(`figure ${f} used ${n} times`); }
/* poses */
const share = ex => { let st = 0, wv = 0, n = 0; for (let t = 0; t < 40; t += .5) for (const v of V) { const p = fanPose(v, t, ex); n++; if (p) st++; if (p === 2) wv++; } return [st / n, wv / n]; };
const [q, qw] = share(0), [h, hw] = share(1);
if (Math.abs(q - IMP_STAND_BASE) > .01) b(`quiet stand share ${q.toFixed(3)} not ~${IMP_STAND_BASE}`);
if (Math.abs(h - IMP_STAND_HOT) > .03) b(`excited stand share ${h.toFixed(3)} not ~${IMP_STAND_HOT}`);
if (!(qw > 0 && qw < q && hw > 0 && hw < h)) b(`waves ${qw.toFixed(3)} / ${hw.toFixed(3)} not a part of standing`);
for (let i = 0; i < 500; i++) for (let t = 0; t < 40; t += 1.3) {
  const v = V[i]; let prev = 0;
  for (const ex of [0, .25, .5, .75, 1]) { const s = fanPose(v, t, ex) > 0 ? 1 : 0; if (s < prev) { b(`fan ${i} sits down at t ${t} when ex rises to ${ex}`); break; } prev = s; }
}
/* part 7: every figure fits its card in every view (turned about y), sits on the seat plane, has a shirt; sit < stand < wave in height */
const top = P => Math.max(...P.map(q => q.c[1] + (q.k === 'box' ? q.s[1] / 2 : q.s[0])));
if (Math.abs(cardSpan()[0] / cardSpan()[1] - IMP_CELL[0] / IMP_CELL[1]) > 1e-9) b(`card span ${cardSpan()} not the cell aspect`);
/* part 11: a gutter between rows (feet of the cell above vs this cell's top) wide enough on the phone atlas for mip 3 */
if (!(IMP_FOOT > 0) || !(bleedPx(IMP_CELL_PHONE) >= IMP_BLEED_MIN_PX) || !near(bleedPx(IMP_CELL), 2 * bleedPx(IMP_CELL_PHONE), 1e-9)) b(`row gutter ${bleedPx(IMP_CELL_PHONE).toFixed(1)} px on the phone atlas < ${IMP_BLEED_MIN_PX}`);
for (let f = 0; f < IMP_FIGS; f++) {
  const T = IMP_POSES.map((_, p) => figureParts(f, p));
  T.forEach((P, p) => {
    if (!P.some(q => q.m === 'shirt')) b(`figure ${f} pose ${p} has no shirt`);
    for (const q of P) {
      const h = q.k === 'box' ? q.s.map(v => v / 2) : [q.s[0], q.s[0], q.s[0]], r = Math.hypot(Math.abs(q.c[0]) + h[0], Math.abs(q.c[2]) + h[2]);
      if (r > IMP_CARD[0] / 2 || q.c[1] - h[1] < -1e-9 || q.c[1] + h[1] > IMP_CARD[1]) b(`figure ${f} pose ${p}: a ${q.m} part leaves the card`);
    }
  });
  if (!(top(T[0]) < top(T[1]) && top(T[1]) < top(T[2]))) b(`figure ${f} heights sit ${top(T[0])} stand ${top(T[1])} wave ${top(T[2])}`);
}
{ const v = fanVariant(7), c = fanCell(v, 3, -40, 0, 3, 0, 5, .3), e = atlasCell(v.fig, fanPose(v, 5, .3), viewIndex(3, -40, 0, 3, 0)); if (c[0] !== e[0] || c[1] !== e[1]) b('fanCell disagrees with atlasCell'); }
/* part 8: play.html's fan list -> card layout in the same order (a tier prefix of people = a prefix of cards); sky gain */
{ const ppl = [{ wx: 1, wy: 2, wz: -30, ry: .5, k: 1.04, shirt: 0xc8102e }, { wx: -4, wy: 6.5, wz: -41, ry: -2, k: .97, shirt: 0xffffff }], { A: GA, hex } = gameFans(ppl);
  if (GA.length !== 12 || hex.length !== 2) b(`gameFans sizes ${GA.length} / ${hex.length}`);
  ppl.forEach((f, i) => { const r = GA.subarray(i * 6, i * 6 + 6); if (!near(r[0], f.wx, 1e-6) || !near(r[1], f.wy, 1e-6) || !near(r[2], f.wz, 1e-6) || !near(r[3], f.ry, 1e-6) || !near(r[5], f.k, 1e-6) || hex[i] !== f.shirt) b(`gameFans fan ${i} ${[...r]} ${hex[i]}`); });
  if (viewIndex(GA[0], GA[2], GA[3], GA[0] + Math.sin(.5) * 20, GA[2] + Math.cos(.5) * 20) !== 0) b('gameFans yaw: a camera in front of the fan does not see view 0'); }
{ const day = cardGain({ key: 2.7, fill: .55 }), night = cardGain({ key: 1.1, fill: .25 }), dusk = cardGain({ key: 1.5, fill: .3 });
  if (!near(day, 1, 1e-9) || !(night < dusk && dusk < day) || night < CARD_LIGHT_MIN || cardGain({ key: 9, fill: 9 }) !== 1 || cardGain(null) !== CARD_LIGHT_MIN) b(`cardGain day ${day} dusk ${dusk} night ${night}`); }
/* part 9: the players' body in the atlas. Every figure/pose stays inside its card (top, and a seated knee or raised hand turned to any view),
 * sitting puts the hip at chair height with the soles on the floor, and sit < stand < wave in height (the wave hand clears the head). */
for (let f = 0; f < IMP_FIGS; f++) {
  const T = IMP_POSES.map((_, p) => bodyTop(f, p)), s = bodyPose(f, 0), w = bodyPose(f, 2);
  if (!IMP_BUILDS.includes(s.build)) b(`figure ${f} build ${s.build}`);
  T.forEach((t, p) => { if (!(t > 1 && t <= IMP_CARD[1])) b(`body figure ${f} pose ${p} top ${t.toFixed(3)} m outside the ${IMP_CARD[1]} m card`); });
  if (!(T[0] < T[1] && T[1] < T[2])) b(`body figure ${f} heights sit ${T[0]} stand ${T[1]} wave ${T[2]}`);
  const dist = BODY.LEG_LEN * s.leg[1] - BODY.FOOT_H, kx = Math.sin(-s.leg[0]) * dist, ky = BODY.HIP_Y - Math.cos(-s.leg[0]) * dist - s.drop;
  if (Math.abs(ky - BODY.FOOT_H) > 1e-9) b(`figure ${f} seated ankle at ${ky.toFixed(3)}, soles off the floor`);
  const hip = (BODY.HIP_Y - s.drop) * s.k; if (hip < .4 || hip > .5) b(`figure ${f} seated hip ${hip.toFixed(3)} m not chair height`);
  const knee = (BODY.THIGH + .1) * s.k, reach = Math.sin(-w.arms[1][0]) * BODY.ARM_LEN * w.arms[1][1] * w.k;
  if (Math.max(kx * s.k, knee, reach) > IMP_CARD[0] / 2) b(`figure ${f}: knee ${knee.toFixed(2)} / hand ${reach.toFixed(2)} m leave the half card`);
}
if (bad.length) { console.error('crowd_imp.check FAILED:\n' + bad.join('\n')); process.exit(1); }
console.log(`crowd_imp.check ok: atlas ${A.w}x${A.h}, phone gutter ${bleedPx(IMP_CELL_PHONE).toFixed(1)} px, stand ${(100 * q).toFixed(1)}% quiet / ${(100 * h).toFixed(1)}% excited, ${(100 * front / N).toFixed(0)}% fronts at home`);
