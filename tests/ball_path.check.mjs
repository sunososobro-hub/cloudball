/* #1621 part 1: one ball path and the acting fielder's run (render/ball_path.js), on the locked game (seed 704) and the studio seeds (1-40).
 * Runs the module on every ball in play that is fielded (no home run, no ground-rule double):
 *   - ballAt is the engine's land point at T and the engine's pickup spot at catchT (rule 12), finite and above the ground in between;
 *   - the fielder is at the engine's stand point at catchT: feet to ball under CH_REACH_M (game.js before: up to ~2.6 m away);
 *   - at the pickup his heading is within CH_HEAD_MAX of the bearing of the incoming ball (where it was LOOK s earlier); on a long run he faces his run;
 *   - he never turns faster than TURN_MAX; a run the old speed cap could finish keeps the old share, frame for frame.
 * Prints before (the game.js formulas this part replaces) and after numbers. */
import { readFileSync } from 'node:fs';
import { simGame } from '../engine/index.js';
import * as K from '../engine/constants.js';
import { runDist } from '../engine/rules/field.js';
import { onDirt } from '../render/dust.js';
import { ballPlan, ballAt, chasePlan, chaseShare, chaseFace, chaseFinal, CH_VMIN, CH_VMAX, CH_NEAR_M, CH_SHUFFLE_M, CH_REACH_M, CH_HEAD_MAX, CH_SET_T, CH_TURN_T, CH_FACE_MIN } from '../render/ball_path.js';
const bad = [], ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
const DT = 1 / 60, LOOK = .25, TURN_MAX = 16, V_MAX = 14;   /* rad/s; m/s: no fielder is asked to run faster than this to make the engine's time */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI };
const arcAt = (p0, p1, peak, T) => t => { const k = t / T; return [p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k + peak * 4 * k * (1 - k), p0[2] + (p1[2] - p0[2]) * k] };
const deg = a => a * 180 / Math.PI;
function run(seeds) {
  const S = { n: 0, late0: 0, gap0: 0, gap1: 0, head0: 0, head1: 0, headN: 0, headBad0: 0, crab0: 0, crab1: 0, crabN: 0, turn: 0, vmax: 0, same: 0 };
  for (const seed of seeds) for (const e of simGame(seed, {}).ev) {
    if (e.k !== 'P' || e.r !== 'inplay' || !e.play || !e.plan) continue;
    const p = e.play, PL = e.plan, T = p.hang, hit = PL.hit, tag = `seed ${seed} t ${e.t} ${p.type} ${p.res} ${p.fielder}`;
    if (p.res === 'HR' || p.groundRule || PL.drop) continue;
    const p0 = [e.zx, .45 + e.zy * .75, .3], land = [p.lx, hit || p.type === 'GB' ? .15 : 1.5, p.lz], rollEnd = [PL.target[0], .15, PL.target[1]];
    const B = ballPlan({ play: p, p0, land, rollEnd, stand: PL.stand, T, catchT: PL.catchT, type: p.type, hit, hr: false, grd: false, dirt: onDirt(p.lx, p.lz), restY: .15,
      pre: p.type === 'GB' ? null : arcAt(p0, land, p.peak || 0, T) });
    S.n++;
    /* the ball: the engine's points at the engine's times */
    const aT = ballAt(B, T - 1e-9), aC = ballAt(B, PL.catchT), spot = hit ? rollEnd : land;
    ok(Math.hypot(aT[0] - land[0], aT[2] - land[2]) < .02, `${tag}: ball not at the land point at T`);
    ok(aC && Math.hypot(aC[0] - spot[0], aC[2] - spot[2]) <= K.CATCH_STAND_OFF + 1e-9, `${tag}: ball not at the pickup spot at catchT`);
    ok(B.until === PL.catchT, `${tag}: path ends at ${B.until}, catchT ${PL.catchT}`);
    /* the fielder: before (game.js) and after */
    const from = PL.start, st = PL.stand, D = Math.hypot(st[0] - from[0], st[1] - from[1]), armT = PL.catchT;
    ok(Math.abs(D - PL.D) < K.CATCH_STAND_OFF + 1e-6, `${tag}: run length ${D} vs plan.D ${PL.D}`);
    const tc = armT - K.FIELD_REACT, cc = tc <= 0 ? 1 : tc < K.RUN_ACCEL ? .5 * tc * tc / K.RUN_ACCEL : .5 * K.RUN_ACCEL + (tc - K.RUN_ACCEL), v0 = clamp(PL.D / cc, CH_VMIN, CH_VMAX);
    const k0 = t => PL.D < CH_NEAR_M ? 1 : clamp(runDist(t - K.FIELD_REACT, v0) / PL.D, 0, 1);
    const C = chasePlan(PL.D, armT, K.FIELD_REACT, K.RUN_ACCEL), k1 = t => chaseShare(C, t);
    const at = (k, t) => [from[0] + (st[0] - from[0]) * k(t), from[1] + (st[1] - from[1]) * k(t)];
    const gap = k => { const q = at(k, armT); return Math.hypot(q[0] - aC[0], q[1] - aC[2]) };
    const g0 = gap(k0), g1 = gap(k1);
    if (g0 > CH_REACH_M) S.late0++; else if (C.r === K.FIELD_REACT && C.a === K.RUN_ACCEL) {
      S.same++; for (let t = 0; t <= armT; t += DT) ok(Math.abs(k0(t) - k1(t)) < 1e-12, `${tag}: an on-time run changed at t ${t.toFixed(2)}`);
    }
    S.gap0 = Math.max(S.gap0, g0); S.gap1 = Math.max(S.gap1, g1); S.vmax = Math.max(S.vmax, C.v);
    ok(g1 <= CH_REACH_M, `${tag}: feet ${g1.toFixed(2)} m from the ball at the pickup (limit ${CH_REACH_M})`);
    ok(k1(armT) === 1 && C.at <= armT + 1e-9, `${tag}: not at the stand point at catchT (share ${k1(armT)})`);
    ok(C.v <= V_MAX, `${tag}: needs ${C.v.toFixed(1)} m/s (limit ${V_MAX})`);
    /* heading */
    const from0 = hit ? [land[0], land[2]] : [p0[0], p0[2]], fin = chaseFinal(B, st, armT, from0), face1 = t => chaseFace(C, from, st, at(k1, t), ballAt(B, t), fin, t), face0 = Math.atan2(-p.lx, -p.lz);
    const bIn = ballAt(B, armT - LOOK), dIn = bIn ? Math.hypot(bIn[0] - st[0], bIn[2] - st[1]) : 0;
    if (dIn >= 2 * CH_FACE_MIN) {   /* the ball LOOK s before the pickup, seen from where he stands for it (closer: no bearing to measure) */
      const bear = Math.atan2(bIn[0] - st[0], bIn[2] - st[1]), h1 = Math.abs(wrap(face1(armT) - bear)), h0 = Math.abs(wrap(face0 - bear));
      S.headN++; S.head0 = Math.max(S.head0, h0); S.head1 = Math.max(S.head1, h1); if (h0 > CH_HEAD_MAX) S.headBad0++;
      ok(h1 <= CH_HEAD_MAX, `${tag}: heading ${deg(h1).toFixed(0)} deg off the incoming ball at the pickup (limit ${deg(CH_HEAD_MAX).toFixed(0)})`);
    }
    const runA = Math.atan2(st[0] - from[0], st[1] - from[1]);
    let prev = null;
    for (let t = DT; t <= armT + 1e-9; t += DT) {
      const a = face1(t); ok(Number.isFinite(a), `${tag}: heading not finite at t ${t.toFixed(2)}`);
      if (prev != null) { const w = Math.abs(wrap(a - prev)) / DT; S.turn = Math.max(S.turn, w); ok(w <= TURN_MAX, `${tag}: turns ${w.toFixed(1)} rad/s at t ${t.toFixed(2)} (limit ${TURN_MAX})`) }
      prev = a;
      const b = ballAt(B, t); ok(b && b.every(Number.isFinite) && b[1] >= 0, `${tag}: ball not finite / under the ground at t ${t.toFixed(2)}`);
      if (PL.D >= CH_SHUFFLE_M && t > C.r + CH_TURN_T && t < C.at - CH_SET_T) { S.crabN++; S.crab0 += Math.abs(wrap(face0 - runA)); S.crab1 += Math.abs(wrap(a - runA)) }
    }
  }
  return S;
}
const line = (name, S) => `${name}: ${S.n} balls fielded | feet to ball at the pickup, max: before ${S.gap0.toFixed(2)} m (${S.late0} over ${CH_REACH_M} m), after ${S.gap1.toFixed(2)} m | heading off the incoming ball at the pickup, max over ${S.headN}: before ${deg(S.head0).toFixed(0)} deg (${S.headBad0} over ${deg(CH_HEAD_MAX).toFixed(0)}), after ${deg(S.head1).toFixed(0)} deg | body off his run while running (mean): before ${deg(S.crab0 / Math.max(1, S.crabN)).toFixed(0)} deg, after ${deg(S.crab1 / Math.max(1, S.crabN)).toFixed(0)} deg | max turn ${S.turn.toFixed(1)} rad/s, max speed ${S.vmax.toFixed(1)} m/s, ${S.same} runs unchanged`;
const A = run([704]), Sx = run(Array.from({ length: 40 }, (_, i) => i + 1));
ok(A.n >= 40 && Sx.n >= 1000, `too few balls: ${A.n} / ${Sx.n}`);
ok(A.late0 > 0 && Sx.late0 > 0, 'the before numbers show no late fielder: the baseline formula no longer matches game.js');
/* part 2: a throw is one formula, equal to the old game.js arc (peak g*TT^2/8 above the chord), read by ballAt through plan.legs */
{
  const { throwArc, throwPeak, legAt } = await import('../render/ball_path.js');
  const lerp = (a, b, k) => a + (b - a) * k, old = (r, to, TT, t) => { const k = t / TT, pk = 9.81 * TT * TT / 8; return [lerp(r[0], to[0], k), lerp(r[1], to[1], k) + pk * 4 * k * (1 - k), lerp(r[2], to[2], k)] };
  let n = 0, worst = 0;
  for (const TT of [.3, .8, 1.4, 2.2]) for (const [r, to] of [[[0, 1.5, 0], [27, 1.4, 27]], [[-30, 1.8, 40], [10, 1.2, 70]], [[5, 1.5, 5], [5, 1.5, 5]]]) {
    for (let k = 0; k <= 1.0001; k += .05) { const a = throwArc(r, to, TT, k * TT), b = old(r, to, TT, k * TT); worst = Math.max(worst, ...a.map((v, i) => Math.abs(v - b[i]))); n++ }
    const e0 = throwArc(r, to, TT, 0), e1 = throwArc(r, to, TT, TT), mid = throwArc(r, to, TT, TT / 2);
    ok(Math.hypot(e0[0] - r[0], e0[1] - r[1], e0[2] - r[2]) < 1e-9, `throw TT ${TT}: not at the release point at t 0`);
    ok(Math.hypot(e1[0] - to[0], e1[1] - to[1], e1[2] - to[2]) < 1e-9, `throw TT ${TT}: not at the target at t TT`);
    ok(Math.abs(mid[1] - ((r[1] + to[1]) / 2 + throwPeak(TT))) < 1e-9, `throw TT ${TT}: apex is not g*TT^2/8 above the chord`);
  }
  ok(worst < 1e-9, `throwArc differs from the old arc by ${worst}`);
  const legs = [{ t0: 5, TT: 1.2, rel: [0, 1.5, 0], to: [20, 1.4, 20] }, { t0: 7, TT: .9, rel: [20, 1.5, 20], to: [0, 1.4, 0] }];
  ok(legAt(legs, 4.99) === null && legAt(legs, 6.2) === null && legAt(legs, 6.99) === null && legAt(null, 5.5) === null, 'legAt answers outside a leg');
  ok(legAt(legs, 5.6) && legAt(legs, 7.3), 'legAt does not answer inside a leg');
  const land = [10, .15, 30], B = ballPlan({ p0: [0, 1, .3], land, rollEnd: [10, .15, 30], stand: [10, 30], T: 1.5, catchT: 4, type: 'GB', hit: false, hr: false, restY: .15, legs });
  const q = ballAt(B, 5.6), w = throwArc(legs[0].rel, legs[0].to, 1.2, .6);
  ok(q && q.every((v, i) => Math.abs(v - w[i]) < 1e-12), 'ballAt does not return the thrown ball during a leg');
  ok(ballAt(B, 3.9) && ballAt(B, 6.5) === null, 'ballAt: the throw legs leak outside their time (or the held ball vanished)');
  console.log(`ball_path part 2: ${n} throw samples equal the old arc (max diff ${worst.toExponential(1)})`);
}
/* part 6: legPut hands a throw in once (keyed by t0) and ballAt then answers it; a second put of the same leg adds nothing */
{
  const { ballPlan, ballAt, throwArc, legPut } = await import('../render/ball_path.js');
  const land = [10, .15, 30], B = ballPlan({ p0: [0, 1, .3], land, rollEnd: [10, .15, 30], stand: [10, 30], T: 1.5, catchT: 4, type: 'GB', hit: false, hr: false, restY: .15 });
  const rel = [10, 1.5, 30], to = [0, 1.4, 0], w = throwArc(rel, to, 1.2, .5);
  const q = legPut(B, rel, to, 1.2, 5, 5.5);
  ok(q && q.every((v, i) => Math.abs(v - w[i]) < 1e-12), 'legPut: the thrown ball is not the throw formula');
  legPut(B, [1, 1, 1], to, 1.2, 5, 5.6);
  ok(B.legs.length === 1 && B.legs[0].rel === rel, 'legPut: a leg is added twice or replaced');
  ok(legPut(B, rel, to, 1.2, 5, 6.5) === null && ballAt(B, 5.9) !== null, 'legPut: answers outside its leg');
}
/* part 7: a held ball is a window of ballAt: the hand is read at t, the lowest pri holding the time wins, outside every window the ball is not held */
{
  const { ballPlan, ballAt, holdAt, holdPut } = await import('../render/ball_path.js');
  const land = [10, .15, 30], B = ballPlan({ p0: [0, 1, .3], land, rollEnd: [10, .15, 30], stand: [10, 30], T: 1.5, catchT: 4, type: 'GB', hit: false, hr: false, restY: .15 });
  const hand = (x, y) => t => [x + t, y, 0];
  const q = holdPut(B, 1, 4, 5, hand(1, 1.2), 4.5), r = holdPut(B, 0, 4.4, 4.6, hand(9, 1.5), 4.5);
  ok(q && Math.abs(q[0] - 5.5) < 1e-12 && Math.abs(q[1] - 1.2) < 1e-12, 'holdPut: the held ball is not the hand at t');
  ok(r && Math.abs(r[0] - 13.5) < 1e-12, 'holdPut: the lower pri does not win an overlap');
  holdPut(B, 1, 4, 5, hand(7, 7), 4.2);
  ok(B.holds.length === 2 && ballAt(B, 4.2)[1] === 1.2, 'holdPut: a window is added twice or replaced');
  ok(holdAt(B.holds, 5) === null && holdAt(null, 4.5) === null && ballAt(B, 3.99) !== null, 'holdAt: answers outside its window');
}
/* game.js reads the module for the ball mesh, the glove and the fielder (the only reader of the pre-pickup path) */
const game = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
for (const w of ['BPTH.ballPlan(', 'BPTH.ballAt(', 'BPTH.chasePlan(', 'BPTH.chaseShare(', 'BPTH.chaseFace(', 'BPTH.throwArc(', 'BPTH.holdPut(']) ok(game.includes(w), `game.js does not call ${w}`);
if (bad.length) { console.error('ball_path.check FAILED\n - ' + bad.join('\n - ')); process.exit(1) }
console.log('ball_path.check ok\n ' + line('seed 704', A) + '\n ' + line('seeds 1-40', Sx));
