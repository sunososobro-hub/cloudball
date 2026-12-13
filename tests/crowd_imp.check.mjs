/* #1421 D: the impostor crowd plan (render/park_looks/crowd_imp.js, plain Node). Atlas cells tile [0,1] without overlap; a camera straight
 * in front of a fan sees view 0, behind it view IMP_VIEWS/2, and views step evenly around; variants are fixed per fan; the crowd mostly
 * never changes pose at rest (part 14, owner 12-08: sway, no jumping), stands ~IMP_STAND_HOT when excited, eased over ~IMP_EASE s, waves
 * are part of standing, more excitement never sits anyone down, the view is held near a boundary, and the render-target v runs down. static.mjs runs this file. Usage: node tests/crowd_imp.check.mjs */
import { IMP_VIEWS, IMP_FIGS, IMP_POSES, IMP_CELL, IMP_CELL_PHONE, IMP_STAND_EX, IMP_STAND_HOT, IMP_EASE, IMP_SWAY, IMP_VIEW_HOLD, atlasSize, atlasCell, viewIndex, viewHold, fanVariant, fanPose, isStanding, IMP_SEATED, IMP_LEAN_SHARE, IMP_CROSS_SHARE, IMP_MOUTH_SHARE, IMP_DRINK_SHARE, IMP_PHONE_SHARE, IMP_POSE_COLS, atlasSlot, easeExcite, fanSway, rtV, IMP_CARD, figureParts, fanCell, gameFans, cardGain, CARD_LIGHT_MIN, BODY, bodyPose, bodyTop, IMP_BUILDS, IMP_FOOT, IMP_BLEED_MIN_PX, cardSpan, bleedPx, fanWeight, crowdOrder, FAN_NEAR, FAN_FAR, FAN_FAR_W, CARD_CUT, crowdCastsShadow } from '../render/park_looks/crowd_imp.js';
import { seatCrowd } from '../render/park_looks/crowd_seats.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
const near = (a, c, e = 1e-9) => Math.abs(a - c) < e;
/* atlas */
const A = atlasSize(), P = atlasSize(IMP_CELL_PHONE);
if (A.cols !== IMP_VIEWS * IMP_POSE_COLS || A.rows !== IMP_FIGS * Math.ceil(IMP_POSES.length / IMP_POSE_COLS)) b(`atlas grid ${A.cols}x${A.rows}`);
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
/* poses (part 14): from excitement only */
const share = ex => { let st = 0, wv = 0; for (const v of V) { const p = fanPose(v, ex); if (isStanding(p)) st++; if (p === 2) wv++; } return [st / V.length, wv / V.length]; };
const [q, qw] = share(0), [h, hw] = share(1), [lo] = share(IMP_STAND_EX);
if (q !== 0 || lo !== 0) b(`quiet stand share ${q} / at IMP_STAND_EX ${lo}, want 0`);
if (Math.abs(h - IMP_STAND_HOT) > .03) b(`excited stand share ${h.toFixed(3)} not ~${IMP_STAND_HOT}`);
if (!(hw > 0 && hw < h)) b(`waves ${hw.toFixed(3)} not a part of standing ${h.toFixed(3)}`);
for (let i = 0; i < 500; i++) { const v = V[i]; let prev = 0;
  for (let ex = 0; ex <= 1; ex += .05) { const p = isStanding(fanPose(v, ex)) ? fanPose(v, ex) : 0; if (p && prev && p !== prev) { b(`fan ${i} switches stand/wave at ex ${ex.toFixed(2)}`); break; } if ((p > 0) < (prev > 0)) { b(`fan ${i} sits down when ex rises to ${ex.toFixed(2)}`); break; } prev = p; } }
/* #1674 part 3: seated poses by hash. A stand section (the 4000 fans) shows >= POSE_MIN poses at rest and all four when excited; the lean share is
 * IMP_LEAN_SHARE; a seated fan keeps his own seated pose at every excitement (only standers change); the atlas stays inside the 2048 px cap. */
{ const POSE_MIN = 2, used = ex => new Set(V.map(v => fanPose(v, ex))), rest = used(0), hot = used(1), leanShare = V.filter(v => fanPose(v, 0) === 3).length / V.length;
  if (rest.size < POSE_MIN || !IMP_SEATED.every(p => rest.has(p))) b(`a quiet stand shows poses ${[...rest]}, needs ${POSE_MIN} seated ones`);
  if (hot.size < IMP_POSES.length) b(`an excited stand shows poses ${[...hot]}, needs all ${IMP_POSES.length}`);
  if (Math.abs(leanShare - IMP_LEAN_SHARE) > .03) b(`lean share ${leanShare.toFixed(3)} not ~${IMP_LEAN_SHARE}`);
  for (const [i, v] of V.slice(0, 800).entries()) for (let ex = 0; ex <= 1; ex += .1) { const p = fanPose(v, ex); if (!isStanding(p) && p !== fanPose(v, 0)) { b(`fan ${i} seated pose changes with excitement ${ex.toFixed(1)}`); break; } }
  /* part 4: arms crossed and hand to mouth, by hash, among the fans who do not lean; six poses in the two-column atlas (1024 x 1344 px, under the 2048 cap) */
  const rest0 = V.filter(v => fanPose(v, 0) !== 3).length, crossShare = V.filter(v => fanPose(v, 0) === 4).length / rest0, mouthShare = V.filter(v => fanPose(v, 0) === 5).length / rest0;
  if (IMP_POSES.length !== 8 || IMP_POSES[4] !== 'cross' || IMP_POSES[5] !== 'mouth' || IMP_POSES[6] !== 'drink' || IMP_POSES[7] !== 'phone') b(`poses ${IMP_POSES}`);
  if (Math.abs(crossShare - IMP_CROSS_SHARE) > .03 || Math.abs(mouthShare - IMP_MOUTH_SHARE) > .03) b(`cross ${crossShare.toFixed(3)} / mouth ${mouthShare.toFixed(3)} not ~${IMP_CROSS_SHARE} / ${IMP_MOUTH_SHARE}`);
  const shirtsAt = p => new Set(V.filter(v => fanPose(v, 0) === p).map(v => v.fig)).size; if ([4, 5, 6, 7].some(p => shirtsAt(p) < IMP_FIGS)) b('a pose is missing for some figure');
  for (const f of [0, 3]) for (const p of [4, 5, 6, 7]) { const t = bodyTop(f, p); if (!(t > 1 && t < bodyTop(f, 0) + .2)) b(`body figure ${f} pose ${p} top ${t.toFixed(3)} not a seated height`); }
  if (JSON.stringify(figureParts(0, 4)) === JSON.stringify(figureParts(0, 0)) || JSON.stringify(figureParts(0, 5)) === JSON.stringify(figureParts(0, 0))) b('cross / mouth look like plain sit');
  { const a = atlasSlot(0, 4), c = atlasSlot(0, 5), d = atlasSlot(1, 5), e = atlasSlot(1, 7); if (a.row !== 2 || a.col0 !== 0 || c.row !== 2 || c.col0 !== IMP_VIEWS || d.row !== 6 || e.row !== 7 || e.col0 !== IMP_VIEWS) b(`atlasSlot ${JSON.stringify([a, c, d])}`); }
  if (IMP_SEATED.some(isStanding) || !isStanding(1) || !isStanding(2)) b('isStanding wrong');
  const seatedLow = bodyTop(0, 3) < bodyTop(0, 0) && bodyTop(0, 3) > 1; if (!seatedLow) b(`lean top ${bodyTop(0, 3)} vs sit ${bodyTop(0, 0)}: leaning must sit lower than upright`);
  if (!(bodyPose(0, 3).lean > 0 && bodyPose(0, 0).lean === 0 && bodyPose(0, 1).lean === 0)) b('only pose 3 pitches the trunk');
  /* part 6: drink (cup at the mouth) and phone (head bowed over a phone) come only from the plain sitters, so parts 3-4 keep every fan's pose */
  const drinkShare = V.filter(v => fanPose(v, 0) === 6).length / rest0, phoneShare = V.filter(v => fanPose(v, 0) === 7).length / rest0;
  if (Math.abs(drinkShare - IMP_DRINK_SHARE) > .03 || Math.abs(phoneShare - IMP_PHONE_SHARE) > .03) b(`drink ${drinkShare.toFixed(3)} / phone ${phoneShare.toFixed(3)} not ~${IMP_DRINK_SHARE} / ${IMP_PHONE_SHARE}`);
  for (const [p, m] of [[6, 'cup'], [7, 'phone']]) { if (bodyPose(0, p).prop !== m || !figureParts(0, p).some(q => q.m === m)) b(`pose ${p} holds no ${m}`); }
  if ([0, 1, 2, 3, 4, 5].some(p => bodyPose(0, p).prop)) b('a pose without a prop names one');
  const headZ = p => figureParts(0, p).find(q => q.m === 'skin' && q.k === 'ball').c[2]; if (!(headZ(7) > headZ(0) && bodyPose(0, 7).lean > 0)) b('the phone fan does not bow his head'); }
/* a game at rest: cards updated 4x a second for 60 s with look_b1's ambient excitement and play.html's quiet 0: no cell ever changes */
{ let flips = 0; const cam = t => [Math.sin(t / 7) * .4, 3 + Math.cos(t / 5) * .3];   /* a drifting, slightly shaking camera */
  for (const exf of [() => 0, t => .15 + .15 * Math.sin(t / 23)]) for (let i = 0; i < 300; i++) {
    const x = (i % 30) * 1.1 - 16, z = -38 - Math.floor(i / 30) * .9, yaw = Math.PI + (i % 7 - 3) * .05;
    let e = 0, prev = -1, pc = null;
    for (let t = 0; t < 60; t += .25) { e = easeExcite(e, exf(t), .25); const [cx, cz] = cam(t), c = fanCell(V[i], x, z, yaw, cx, cz, e, prev); prev = c[2]; const k = c[0] + ',' + c[1]; if (pc && k !== pc) flips++; pc = k; } }
  if (flips) b(`${flips} card changes at rest (fans must not jump)`); }
/* a roar (ex 1, decaying .12/s as game.js): standers rise over ~IMP_EASE s, not in one update, and are all seated again once it fades */
{ let e = 0; const up = []; for (let t = 0; t <= 12; t += .25) { const ex = Math.max(0, 1 - .12 * t); e = easeExcite(e, ex, .25); up.push(V.filter(v => isStanding(fanPose(v, e))).length / V.length); }
  const first = up.findIndex(x => x > 0), peak = up.indexOf(Math.max(...up));
  if (!(first >= 0 && (peak - first + 1) * .25 >= IMP_EASE * .5)) b(`standing jumps up in ${(peak - first + 1) * .25} s, want ~${IMP_EASE} s`);
  if (up[up.length - 1] !== 0) b(`still ${up[up.length - 1]} standing 12 s after a roar`); }
/* view hold: near a boundary the view does not flip back and forth; far past it, it changes */
{ const step = 2 * Math.PI / 8, at = a => [Math.sin(a) * 30, Math.cos(a) * 30];
  const v0 = viewHold(-1, 0, 0, 0, ...at(step * .45)), v1 = viewHold(v0, 0, 0, 0, ...at(step * .55)), v2 = viewHold(v0, 0, 0, 0, ...at(step * (.5 + IMP_VIEW_HOLD + .05)));
  if (v0 !== 0 || v1 !== 0 || v2 !== 1) b(`viewHold ${v0} ${v1} ${v2}, want 0 0 1`); }
/* sway: small, fan-specific, continuous */
{ let mx = 0, jump = 0; for (const v of V.slice(0, 50)) for (let t = 0; t < 10; t += 1 / 60) { mx = Math.max(mx, Math.abs(fanSway(v, t))); jump = Math.max(jump, Math.abs(fanSway(v, t + 1 / 60) - fanSway(v, t))); }
  if (!(mx > IMP_SWAY * .9 && mx <= IMP_SWAY + 1e-12 && IMP_SWAY <= .06 && jump < .005)) b(`sway max ${mx} m, step ${jump} m per frame`);
  if (fanSway(V[0], 3) === fanSway(V[1], 3)) b('fans sway in phase'); }
/* render-target v (owner 12-08: upside down): the top row's cell maps to the top of the rendered image (rt v near 0) */
{ const [, v0, , v1] = atlasCell(0, 0, 0); if (!(rtV(v1) < 1e-9 && near(rtV(v0), 1 / atlasSize().rows, 1e-9))) b(`rtV top row ${rtV(v1)}..${rtV(v0)}`); }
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
{ const v = fanVariant(7), c = fanCell(v, 3, -40, 0, 3, 0, .7), e = atlasCell(v.fig, fanPose(v, .7), viewIndex(3, -40, 0, 3, 0)); if (c[0] !== e[0] || c[1] !== e[1]) b('fanCell disagrees with atlasCell'); }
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
/* #1465 B item 4: crowdOrder is a permutation whose prefix (tier / frame-guard density) keeps near fans and thins the far stands */
let farKeep = 0;
{ if (fanWeight(0, 30) !== 1 || fanWeight(0, -FAN_NEAR) !== 1 || !near(fanWeight(FAN_FAR, 0), FAN_FAR_W) || !near(fanWeight(0, 200), FAN_FAR_W)) b('fanWeight ends');
  if (!(fanWeight(0, 80) < 1 && fanWeight(0, 80) > fanWeight(0, 100))) b('fanWeight not falling with distance');
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const N = 2000, xz = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const far = i % 2, a = i * .37; xz.set([Math.sin(a) * (far ? 120 : 40), -Math.cos(a) * (far ? 120 : 40)], i * 2); }
  const o = crowdOrder(xz, rnd);
  if (o.length !== N || new Set(o).size !== N || o.some(i => !(i >= 0 && i < N))) b('crowdOrder not a permutation');
  for (const k of [.6, .35]) { const pre = o.slice(0, Math.round(N * k)), f = pre.filter(i => i % 2).length / (N / 2), nr = pre.filter(i => !(i % 2)).length / (N / 2);
    if (!(nr > f * 1.5)) b(`density ${k}: near kept ${nr.toFixed(2)}, far ${f.toFixed(2)}`); if (k === .35) farKeep = f; }
  const all = new Float32Array(N * 2).fill(10), u = crowdOrder(all, rnd); if (new Set(u).size !== N) b('crowdOrder near-only not a permutation');
}
/* #1565 part 2: crowd cards cast the key shadow on desktop tier 0 only, never when the shadow pass is off; the cut is a real alpha cut */
if (!crowdCastsShadow(0, true)) b('tier 0 crowd casts no shadow');
for (const t of [1, 2, 3]) if (crowdCastsShadow(t, true)) b(`tier ${t} crowd casts a shadow`);
for (const t of [0, 1, 2, 3]) if (crowdCastsShadow(t, false)) b(`tier ${t} crowd casts with the shadow pass off`);
if (!(CARD_CUT > 0 && CARD_CUT < 1)) b(`CARD_CUT ${CARD_CUT}`);
if (bad.length) { console.error('crowd_imp.check FAILED:\n' + bad.join('\n')); process.exit(1); }
console.log(`crowd_imp.check ok: atlas ${A.w}x${A.h}, phone gutter ${bleedPx(IMP_CELL_PHONE).toFixed(1)} px, stand ${(100 * q).toFixed(1)}% quiet / ${(100 * h).toFixed(1)}% excited, no change at rest, ${(100 * front / N).toFixed(0)}% fronts at home, far stands keep ${(100 * farKeep).toFixed(0)}% at density .35`);
