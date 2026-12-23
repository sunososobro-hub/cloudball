/* #1671: an infielder the batted ball passes makes his play on it (render/infield_try.js), on the locked game (seed 704) and the
 * studio seeds (1-40). For every fielded ball in play and every infielder game.js lets the module move (not the engine's fielder,
 * the cover, the pivot man or the second cover):
 *   - a ball that comes within TRY_REACH_M of his spot below TRY_HIGH_M gives him a plan; by the time it passes he has moved at
 *     least TRY_MIN_STEP m toward the path, or stands as close as the picture allows (TRY_SHORT_M off the path, TRY_CLEAR_M off
 *     the engine fielder's pickup spot), unless the ball is by him before TRY_STEP_T (counted, printed);
 *   - he is on his spot until TRY_REACT, never nearer the ball than TRY_SHORT_M (he cannot look like the man who caught it,
 *     rules 10, 12, 13), never faster than TRY_SPEED, watches the ball once it is by him and is back on his spot at plan.done.
 * The pitcher is on the list (part 2c): a ball back through the box passes him like any infielder (his delivery is over at contact).
 * The owner's frame of #1671 (studio 1B#1, seed 1: a grounder through the left side, the third baseman stood still) is asserted. */
import { simGame, fielderStart } from '../engine/index.js';
import { onDirt } from '../render/dust.js';
import { ballPlan, ballAt } from '../render/ball_path.js';
import { tryPlan, tryAt, TRY_KEYS, TRY_REACH_M, TRY_HIGH_M, TRY_REACT, TRY_SPEED, TRY_SHORT_M, TRY_CLEAR_M, TRY_MIN_STEP, TRY_STEP_T, TRY_WATCH_T, TRY_BACK_SPEED, watchAt, WATCH_GLOVE_M, diveAt, DIVE_LOW_M, DIVE_LEN_M, DIVE_MISS_M, DIVE_MAX_M, DIVE_HOLD, DIVE_UP } from '../render/infield_try.js';
const bad = [], ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
const DT = 1 / 60, EPS = 1e-6;
const arcAt = (p0, p1, peak, T) => t => { const k = t / T; return [p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k + peak * 4 * k * (1 - k), p0[2] + (p1[2] - p0[2]) * k] };
const S = { busy: 0, busyIn: 0, busyReach: 0, balls: 0, men: 0, plans: 0, stepped: 0, close: 0, fast: 0, goMax: 0, goSum: 0, vMax: 0, doneMax: 0, dives: 0, diveMiss: Infinity };
let owner = null;
for (const seed of [704, ...Array.from({ length: 40 }, (_, i) => i + 1)]) {
  let firstHit = seed === 1;
  for (const e of simGame(seed, {}).ev) {
    if (e.k !== 'P' || e.r !== 'inplay' || !e.play || !e.plan) continue;
    const p = e.play, PL = e.plan, T = p.hang, hit = PL.hit, isOwner = firstHit && p.res === '1B';
    if (isOwner) firstHit = false;
    if (p.res === 'HR' || p.groundRule || PL.drop || PL.rd2 || PL.rd3 || p.obstruction) continue;
    const p0 = [e.zx, .45 + e.zy * .75, .3], land = [p.lx, hit || p.type === 'GB' ? .15 : 1.5, p.lz], rollEnd = [PL.target[0], .15, PL.target[1]];
    const B = ballPlan({ play: p, p0, land, rollEnd, stand: PL.stand, T, catchT: PL.catchT, type: p.type, hit, hr: false, grd: false, dirt: onDirt(p.lx, p.lz), restY: .15,
      pre: p.type === 'GB' ? null : arcAt(p0, land, p.peak || 0, T) });
    const at = t => ballAt(B, t), busy = [p.fielder, PL.CV && PL.CV.key, PL.PV, PL.ldTp && PL.ldTp.key];
    S.balls++;
    for (const k of TRY_KEYS) {
      if (busy.includes(k)) {
        /* #1671 part 2: the cover / pivot man / second cover keep the engine run; watchAt only turns him and puts the glove out */
        if (k === p.fielder || !k) continue;
        const sp = fielderStart(k, e.s0.b, e.s0.outs); S.busy++;
        let seen = false, gl = false;
        for (let t = DT; t < B.until; t += DT) { const b = at(t); if (!b) continue; const dd = Math.hypot(b[0] - sp[0], b[2] - sp[1]), w = watchAt(dd, b[1], true);
          ok(w.look >= 0 && w.look <= 1 && w.reach >= 0 && w.reach <= 1, `watch ${k}: out of 0..1`);
          if (dd > TRY_REACH_M || b[1] > TRY_HIGH_M) ok(w.look === 0 && w.reach === 0, `watch ${k}: reacts to a ball ${dd.toFixed(1)} m / ${b[1].toFixed(1)} m high`);
          if (dd < TRY_SHORT_M) ok(w.reach === 0, `watch ${k}: glove out ${dd.toFixed(2)} m from the ball`);
          if (w.look > 0) seen = true; if (w.reach > .5) gl = true }
        if (seen) S.busyIn++; if (gl) S.busyReach++;
        continue;
      }
      const spot = fielderStart(k, e.s0.b, e.s0.outs), tag = `seed ${seed} t ${e.t.toFixed(1)} ${p.type} ${p.res} ${p.fielder} / ${k}`;
      S.men++;
      /* the ball's nearest low pass of his spot, measured here on its own (60 Hz) */
      let d = Infinity;
      for (let t = DT; t < B.until; t += DT) { const b = at(t); if (b && b[1] <= TRY_HIGH_M) d = Math.min(d, Math.hypot(b[0] - spot[0], b[2] - spot[1])) }
      const P = tryPlan(spot, spot, at, B.until, PL.stand);
      if (d < TRY_REACH_M - .05) ok(P, `${tag}: the ball passes ${d.toFixed(2)} m from him and he has no play`);
      if (!P) { ok(d > TRY_REACH_M - .05, `${tag}: no plan at ${d.toFixed(2)} m`); continue }
      S.plans++;
      const dStand = Math.hypot(spot[0] - PL.stand[0], spot[1] - PL.stand[1]), endStand = Math.hypot(P.end[0] - PL.stand[0], P.end[1] - PL.stand[1]);
      const asClose = P.go >= P.d - TRY_SHORT_M - EPS || endStand <= TRY_CLEAR_M + 1e-3;
      if (P.tN < TRY_STEP_T && !asClose && P.go < TRY_MIN_STEP) S.fast++;
      else if (P.go >= TRY_MIN_STEP - EPS) S.stepped++;
      else { S.close++; ok(asClose, `${tag}: moved ${P.go.toFixed(2)} m of ${P.d.toFixed(2)} m by the pass at ${P.tN.toFixed(2)} s (needs ${TRY_MIN_STEP})`) }
      /* #1671 part 3: he dives only for a low ball his legs fell short of, never toward the pickup man; the glove stays short */
      if (P.dive) {
        S.dives++;
        ok(P.q[1] <= DIVE_LOW_M && P.d - P.go >= DIVE_LEN_M + DIVE_MISS_M - EPS && P.d - P.go <= DIVE_MAX_M + EPS, `${tag}: dive at a ball ${(P.d - P.go).toFixed(2)} m off, ${P.q[1].toFixed(2)} m high`);
        ok(endStand > TRY_CLEAR_M + 1e-3 || dStand < TRY_CLEAR_M, `${tag}: dives after stopping for the pickup man`);
      }
      S.goMax = Math.max(S.goMax, P.go); S.goSum += P.go; S.doneMax = Math.max(S.doneMax, P.done - P.tN);
      ok(P.done - P.tN <= TRY_WATCH_T + TRY_REACH_M / TRY_BACK_SPEED + EPS, `${tag}: back only ${(P.done - P.tN).toFixed(2)} s after the pass`);
      let prev = null;
      for (let t = 0; t <= P.done + .5; t += DT) {
        const o = tryAt(P, t), b = t < B.until ? at(t) : null;
        ok([o.x, o.z, o.reach, o.home].every(Number.isFinite), `${tag}: not finite at ${t.toFixed(2)}`);
        if (t <= TRY_REACT) ok(Math.hypot(o.x - spot[0], o.z - spot[1]) < EPS && !o.look, `${tag}: moves before his reaction time`);
        if (t >= P.done) ok(Math.hypot(o.x - spot[0], o.z - spot[1]) < EPS && o.home === 1, `${tag}: not back on his spot at ${t.toFixed(2)}`);
        if (t > P.tN) ok(o.look, `${tag}: does not watch the ball once it is by him`);
        if (b && b[1] <= TRY_HIGH_M) ok(Math.hypot(b[0] - o.x, b[2] - o.z) >= Math.min(TRY_SHORT_M, P.d) - 1e-3, `${tag}: ${Math.hypot(b[0] - o.x, b[2] - o.z).toFixed(2)} m from the ball at ${t.toFixed(2)} (he is not the fielder)`);
        ok(Math.hypot(o.x - PL.stand[0], o.z - PL.stand[1]) >= Math.min(TRY_CLEAR_M, dStand) - 1e-3, `${tag}: in the fielder's way at ${t.toFixed(2)}`);
        if (prev) { const v = Math.hypot(o.x - prev.x, o.z - prev.z) / DT; S.vMax = Math.max(S.vMax, v); ok(v <= TRY_SPEED + 1e-6, `${tag}: ${v.toFixed(1)} m/s at ${t.toFixed(2)}`) }
        prev = o;
        ok(o.dive >= 0 && o.dive <= 1 && (P.dive || o.dive === 0), `${tag}: dive ${o.dive} at ${t.toFixed(2)} without a dive plan`);
        if (o.dive > 0) {
          ok(t > TRY_REACT && t < P.t1 + EPS, `${tag}: on the ground at ${t.toFixed(2)} (before his first step or into the jog back)`);
          const hx = o.x + P.ux * DIVE_LEN_M * o.dive, hz = o.z + P.uz * DIVE_LEN_M * o.dive;
          if (b && b[1] <= TRY_HIGH_M) { const m = Math.hypot(b[0] - hx, b[2] - hz); S.diveMiss = Math.min(S.diveMiss, m); ok(m >= DIVE_MISS_M - .05, `${tag}: diving glove ${m.toFixed(2)} m from the ball at ${t.toFixed(2)} (he is not the fielder)`) }
          ok(Math.hypot(hx - PL.stand[0], hz - PL.stand[1]) >= Math.min(TRY_CLEAR_M, dStand) - 1e-3, `${tag}: dives into the fielder at ${t.toFixed(2)}`);
        }
        if (P.dive && Math.abs(t - P.tN) < DT / 2) ok(o.dive > .95, `${tag}: not laid out as the ball passes (${o.dive.toFixed(2)})`);
      }
      if (isOwner && k === '3B') owner = { P, e, p };
    }
  }
}
ok(watchAt(1, 1, false).look === 0 && watchAt(TRY_SHORT_M + .2, 1, true).reach > .5 && watchAt(WATCH_GLOVE_M + .1, 1, true).reach === 0 && watchAt(TRY_REACH_M + .5, 1, true).look === 0 && watchAt(2, TRY_HIGH_M + 1, true).look === 0, 'watchAt: basic cases');
ok(DIVE_HOLD + DIVE_UP <= TRY_WATCH_T + EPS, 'dive: he must be up before the jog back');
ok(S.dives > 0, 'dive: no infielder ever dives over the locked game + seeds 1-40');
ok(S.busy === 0 || S.busyIn > 0, 'watchAt: no cover / pivot man ever turns to a ball');
ok(owner, 'seed 1, first single: the third baseman has no play on the ball (owner frame of #1671)');
if (owner) {
  const { P } = owner, o = tryAt(P, P.tN);
  ok(P.d < 2 && P.go >= TRY_MIN_STEP - .01 && o.reach === 1, `owner frame: pass ${P.d.toFixed(2)} m, moved ${P.go.toFixed(2)} m, glove ${o.reach}`);
  console.log(`owner frame (seed 1, 1B#1, ${owner.p.type} to ${owner.p.fielder}): the ball passes ${P.d.toFixed(2)} m from the 3B ${P.tN.toFixed(2)} s after contact | before: 0 m, faces the plate | after: first step at ${TRY_REACT} s, ${P.go.toFixed(2)} m toward the path, glove out at the pass (${TRY_SHORT_M} m short), watches the ball ${TRY_WATCH_T} s, back on his spot ${(P.done - P.tN).toFixed(2)} s after the pass`);
}
console.log(`dive: ${S.dives} of ${S.plans} tries lay out (low ball, legs short by ${(DIVE_LEN_M + DIVE_MISS_M).toFixed(1)}-${DIVE_MAX_M} m), glove at least ${S.diveMiss.toFixed(2)} m off the ball`);
console.log(`cover / pivot / second cover: ${S.busy} men, ${S.busyIn} turn to the ball, ${S.busyReach} put the glove out`);
console.log(`infield_try: ${S.balls} balls fielded, ${S.men} free infielders, ${S.plans} with the ball inside ${TRY_REACH_M} m | by the pass: ${S.stepped} moved >= ${TRY_MIN_STEP} m, ${S.close} as close as allowed, ${S.fast} beaten before ${TRY_STEP_T.toFixed(2)} s | move mean ${(S.goSum / Math.max(1, S.plans)).toFixed(2)} m, max ${S.goMax.toFixed(2)} m, max speed ${S.vMax.toFixed(1)} m/s, back within ${S.doneMax.toFixed(2)} s`);
if (bad.length) { console.error('infield_try check FAILED:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('infield_try check OK');
