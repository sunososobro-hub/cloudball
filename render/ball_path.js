/* #1621 parts 1-2: one ball path, and the acting fielder's run read from it. Pure: no three.js, no DOM, no clock (tests/ball_path.check.mjs).
 * Nothing here changes a result or a time (rules 10, 12): the engine's land point, pickup spot (plan.stand / plan.target) and catchT stay.
 *   ballPlan(spec) / ballAt(B, t): the batted ball from contact (t = 0, seconds since contact) until someone holds it, built from the
 *   existing pieces (gb_path.js hops, roll.js base-hit roll, grd_path.js ground-rule bounce; the fly arc, the bunt roll and the dropped
 *   fly are handed in as functions because game.js owns their tables). The ball mesh, the fielder's glove and his heading read this one
 *   function, so they cannot disagree. Valid for 0 < t < B.until; later the ball is in a hand or thrown (game.js).
 *   part 2: throwArc(rel, to, TT, t) is the one formula of a throw (a gravity parabola over its flight time TT, peak above the chord g*TT^2/8,
 *   #647); a plan may carry legs [{ t0, TT, rel, to }] (seconds since contact; rel = release point, which game.js reads off the thrower's
 *   hand) and ballAt then returns the thrown ball during each leg. Holds in a hand stay with game.js (the rig owns the hand).
 *   chasePlan / chaseShare: the fielder's run from his pitch spot to the engine's stand point, there at armT. game.js capped the speed
 *   at CH_VMAX after a fixed reaction and acceleration, so on short hard grounders he was still up to ~2 m away at the catch and the ball
 *   jumped into his hand; now the reaction, then the acceleration, shorten first, and the speed is whatever still gets him there.
 *   chaseFace: he watches the ball, turns into his run (toward where the ball is going) on long runs, and squares up to where the
 *   ball comes from (chaseFinal) for the pickup. game.js had him face the plate for the whole run. */
import { gbPlan, gbPath, gbGlove } from './gb_path.js';
import { rollPlan, rollAt } from './roll.js';
import { grdPlan, grdAt } from './grd_path.js';
import { launchPath } from './launch_path.js';

export const BP_G = 9.81, BP_VIN_MAX = 30;   /* m/s^2; cap on the fly's impact speed fed to the first hop (roll.js ROLL_VIN_MAX) */

/* spec: { p0, land, rollEnd: [x, y, z]; stand: [x, z]; T (hang), catchT; type ('GB' ...), hit, hr, grd (ground-rule double), dirt,
 *   flat (bunt: no hop in the roll), restY (height of a ball lying at the land point),
 *   pre(t): position before T when it is not a plain grounder (fly arc, bunt roll); drop(t): dropped-fly position or null;
 *   bank (#479): a home run comes down on the grass bank of a park without outfield stands;
 *   play: the engine's e.play (#1625 part 11): a ball with a launch flies the engine's own flight up to T instead of `pre` / the grounder hops,
 *     and T becomes the pickup time of a grounder hit (launch.t); left out, or no launch = the path above, unchanged } */
export function ballPlan(s) {
  const L = s.play ? launchPath(s) : null;
  if (L) s = { ...s, T: L.T, land: s.hit && s.type === 'GB' ? [L.end[0], s.land[1], L.end[2]] : s.land, pre: L.at, launch: L };
  const gb = !s.pre && s.type === 'GB' ? gbPlan(s.p0, s.land, s.T, !!s.dirt) : null;
  let roll = null;
  if (s.hit && !s.hr) {
    roll = rollPlan(s.land, s.rollEnd, s.catchT - s.T, !!s.dirt, s.type === 'GB' ? 0 : Math.min(BP_VIN_MAX, L ? L.vin : BP_G * s.T / 2));
    if (s.flat) { roll.hop = roll.th = 0; roll.hops = [] }
  }
  const grd = s.grd && !s.hr ? grdPlan(s.land) : null;
  return { ...s, gb, roll, grd, until: s.hr ? s.T : grd ? Infinity : s.catchT };
}
/* a throw: rel / to [x, y, z], flight time TT, t seconds after the release; clamped to the flight */
export const throwPeak = TT => BP_G * TT * TT / 8;
export function throwArc(rel, to, TT, t) {
  const k = Math.max(0, Math.min(1, t / TT)), pk = throwPeak(TT) * 4 * k * (1 - k);
  return [rel[0] + (to[0] - rel[0]) * k, rel[1] + (to[1] - rel[1]) * k + pk, rel[2] + (to[2] - rel[2]) * k];
}
export function legAt(legs, t) {
  if (legs) for (const L of legs) if (t >= L.t0 && t < L.t0 + L.TT) return throwArc(L.rel, L.to, L.TT, t - L.t0);
  return null;
}
/* part 6: game.js reads each throw's release off the thrower's hand when the frame gets there; it hands the leg in once (keyed by t0) and the ball is
 * then ballAt's, like the rest of the play. Returns the thrown ball at t, or null outside the leg. */
export function legPut(B, rel, to, TT, t0, t) {
  const L = B.legs || (B.legs = []);
  if (!L.some(x => x.t0 === t0)) L.push({ t0, TT, rel, to });
  return ballAt(B, t);
}
/* part 7: a ball held in a hand (after the catch, the transfer, the cover's catch): game.js hands in the window once (pri = its place in the chain,
 * the lowest pri that holds the time wins) and `at(t)` reads the hand; ballAt then answers for it like for a throw. Returns the ball at t. */
export function holdAt(H, t) {
  if (H) for (const h of H) if (t >= h.t0 && t < h.t1) return h.at(t);
  return null;
}
export function holdPut(B, pri, t0, t1, at, t) {
  const H = B.holds || (B.holds = []);
  if (!H.some(x => x.pri === pri && x.t0 === t0)) { H.push({ pri, t0, t1, at }); H.sort((a, b) => a.pri - b.pri) }
  return ballAt(B, t);
}
export function ballAt(B, t) {
  if (!(t > 0)) return null;
  if (t < B.T || (B.launch && t === B.T)) return B.pre ? B.pre(t) : gbPath(B.p0, B.land, B.T, t, false, B.gb);
  if (B.hr) return null;
  const th = t >= B.catchT ? legAt(B.legs, t) : null;
  if (th) return th;
  const hd = t >= B.catchT ? holdAt(B.holds, t) : null;
  if (hd) return hd;
  if (B.drop) { const q = B.drop(t); if (q) return q }
  if (B.grd) return grdAt(B.grd, t - B.T);
  if (B.hit) {
    const q = t < B.T + B.roll.dur ? rollAt(B.roll, B.land, B.rollEnd, t - B.T) : [B.rollEnd[0], B.rollEnd[1], B.rollEnd[2]];
    if (B.launch && B.launch.low) q[1] += Math.max(0, B.launch.end[1] - B.land[1] - BP_G * (t - B.T) * (t - B.T) / 2);   /* a liner off his glove (an error) falls to the grass */
    return q;
  }
  if (t > B.catchT) return null;
  if (B.gb || (B.launch && B.type === 'GB')) return gbGlove(B.land, B.stand, B.T, B.catchT, t);
  return [B.land[0], B.restY == null ? B.land[1] : B.restY, B.land[2]];
}

export const CH_VMIN = 5, CH_VMAX = 9;       /* m/s: jog floor, sprint ceiling (game.js CHASE_VMIN / CHASE_VMAX) */
export const CH_REACT_MIN = .08;             /* s: quickest first step on a ball hit right at him */
export const CH_ACCEL_MIN = .25;             /* s: shortest build-up to full speed (a couple of steps) */
export const CH_NEAR_M = .5;                 /* a shorter run is no run: he is there */
export const CH_SHUFFLE_M = 3;               /* shorter than this he never turns away from the ball (side shuffle) */
export const CH_TURN_T = .45;                /* s to turn from watching the ball into the run */
export const CH_SET_T = .45;                 /* s before he arrives in which he squares up to the ball (covers game.js' .35 s glove reach) */
export const CH_LOOK_T = .6;                 /* s before the pickup: where the ball is then is where he squares up to */
export const CH_FACE_MIN = .6;               /* m: closer than this the bearing to the ball is noise; he faces the way it comes from */
export const CH_REACH_M = .9;                /* check: feet to ball at the pickup, m (arm + glove) */
export const CH_HEAD_MAX = 25 * Math.PI / 180;   /* check: heading off the ball's bearing at the pickup, rad */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = x => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k) };
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return (a < 0 ? a + 2 * Math.PI : a) - Math.PI };
/* metres covered t seconds after the first step, reaching speed v after a seconds (the engine's runDist with its accel time as a) */
export const rampDist = (t, v, a) => t <= 0 ? 0 : t < a ? .5 * v / a * t * t : .5 * v * a + v * (t - a);
const need = (D, tc, a) => tc <= 1e-6 ? Infinity : D / (tc < a ? .5 * tc * tc / a : tc - .5 * a);

/* D: metres to the stand point; armT: when he must be there (seconds since contact); react / accel: the engine's FIELD_REACT / RUN_ACCEL */
export function chasePlan(D, armT, react, accel) {
  let r = react, a = accel, v = need(D, armT - r, a);
  if (v > CH_VMAX) { r = Math.min(react, CH_REACT_MIN); v = need(D, armT - r, a) }
  if (v > CH_VMAX) { a = Math.min(accel, CH_ACCEL_MIN); v = need(D, armT - r, a) }
  if (!Number.isFinite(v)) { r = 0; v = CH_VMAX }
  v = Math.max(v, CH_VMIN);
  const d0 = .5 * v * a, at = D < CH_NEAR_M ? 0 : r + (D <= d0 ? Math.sqrt(2 * D * a / v) : a + (D - d0) / v);
  return { D, r, a, v, at };   /* at: when he reaches the stand point (<= armT unless armT is before his first step) */
}
/* share 0..1 of the run done at t */
export const chaseShare = (C, t) => C.D < CH_NEAR_M || t >= C.at - 1e-9 ? 1 : clamp(rampDist(t - C.r, C.v, C.a) / C.D, 0, 1);

/* where the ball comes from at the pickup, as a heading at the stand point: the bearing to the ball CH_LOOK_T before he must be there
 * (a fixed point, so a ball passing his feet cannot spin him); from0 ([x, z]: the bat, or the landing spot of a base hit) when the ball
 * is already at his feet by then, the plate when that is at his feet too. */
export function chaseFinal(B, stand, armT, from0) {
  const b = ballAt(B, Math.max(armT - CH_LOOK_T, 1e-3));
  for (const q of [b && [b[0], b[2]], from0, [0, 0]]) if (q && Math.hypot(q[0] - stand[0], q[1] - stand[1]) >= 2 * CH_FACE_MIN) return Math.atan2(q[0] - stand[0], q[1] - stand[1]);
  return Math.atan2(-stand[0], -stand[1]);
}
/* heading (rotation about y, atan2(x, z) as game.js face) of the chasing fielder at t.
 * from / stand / pos: [x, z] start, engine stand point, where he is now; ball: ballAt at t ([x, y, z]) or null; fin: chaseFinal. */
export function chaseFace(C, from, stand, pos, ball, fin, t) {
  let look = fin;
  if (ball) {
    const dx = ball[0] - pos[0], dz = ball[2] - pos[1], d = Math.hypot(dx, dz);
    if (d > 1e-6) look += wrap(Math.atan2(dx, dz) - look) * smooth((d - CH_FACE_MIN) / CH_FACE_MIN);
  }
  let h = look;
  if (C.D >= CH_SHUFFLE_M) {
    /* he turns into the run on one side for the whole play (the side the ball came from at his pitch spot), so a ball almost
     * straight behind his run cannot flip him from one shoulder to the other between two frames */
    const run = Math.atan2(stand[0] - from[0], stand[1] - from[1]), side = wrap(Math.atan2(-from[0], -from[1]) - run) < 0 ? -1 : 1;
    let d = wrap(look - run);
    if (d * side < 0 && Math.abs(d) > Math.PI / 2) d += side * 2 * Math.PI;
    h = run + d * (1 - smooth((t - C.r) / CH_TURN_T));
  }
  return h + wrap(fin - h) * smooth((t - (C.at - CH_SET_T)) / CH_SET_T);
}
