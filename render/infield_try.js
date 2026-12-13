/* #1671 (rule of #1621): an infielder (the pitcher too, #1671 part 2) the batted ball passes makes his play on it. Pure: no three.js, no DOM, no clock
 * (tests/infield_try.check.mjs). Display only (rules 10, 12, 13): the engine's fielder still makes the pickup at the engine's
 * time; this man never reaches the path (TRY_SHORT_M), so the picture cannot say he caught it.
 *   tryPlan(spot, ret, at, until, stand): spot / ret [x, z] = where he stands at contact / where the frame must leave him;
 *     at(t) = ballAt of render/ball_path.js (seconds since contact, [x, y, z] or null), valid until `until`; stand = the engine
 *     fielder's pickup spot. null when the ball never comes within TRY_REACH_M of him below TRY_HIGH_M.
 *   tryAt(P, t) -> { x, z, reach, look, home }: his feet; reach 0..1 = glove out toward the ball as it passes; look = true while
 *     he watches the ball (heading = bearing to it), home 0..1 = share of the way back (heading blends to his usual one).
 * First step at TRY_REACT, up to TRY_SPEED after TRY_ACCEL toward the nearest point of the path; when the ball is by him he
 * turns with it for TRY_WATCH_T, then jogs to `ret` at TRY_BACK_SPEED. */
export const TRY_REACH_M = 6;        /* the path within this of his spot (on the ground) is a ball on his side */
export const TRY_HIGH_M = 3.2;       /* higher than this as it passes is over his head: nobody jumps for it */
export const TRY_REACT = .2;         /* s from contact to his first step (the engine's FIELD_REACT is .25 for the full chase) */
export const TRY_ACCEL = .35;        /* s to full speed: a crossover step and a lunge, not a sprint build-up */
export const TRY_SPEED = 6.5;        /* m/s */
export const TRY_SHORT_M = 1.1;      /* he stays this far from the path: the ball beats his glove */
export const TRY_CLEAR_M = 3;        /* and this far from the engine fielder's pickup spot */
export const TRY_GLOVE_T = .3;       /* s before the ball passes: the glove goes out */
export const TRY_KEYS = ['P', '1B', '2B', 'SS', '3B'];
export const TRY_TURN_T = .2;        /* s to turn from the plate to the ball after the first step */
export const TRY_HOLD_T = .15;       /* s the glove stays out after the ball is by */
export const TRY_WATCH_T = .7;       /* s he follows the ball with his eyes after it is by him */
export const TRY_BACK_SPEED = 4;     /* m/s jog back to his spot */
export const TRY_MIN_STEP = .3;      /* check: metres toward the path by the time the ball passes (when it gives him TRY_STEP_T) */
export const TRY_STEP_T = TRY_REACT + Math.sqrt(2 * TRY_MIN_STEP * TRY_ACCEL / TRY_SPEED);   /* the earliest pass he can make that step for */
export const TRY_DT = 1 / 120;       /* s: sampling step of the path */

const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), smooth = x => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k) };
const ramp = (t, v, a) => t <= 0 ? 0 : t < a ? .5 * v / a * t * t : .5 * v * a + v * (t - a);

export function tryPlan(spot, ret, at, until, stand) {
  let d = Infinity, tN = 0, q = null;
  for (let t = TRY_DT; t < until; t += TRY_DT) {
    const b = at(t); if (!b || b[1] > TRY_HIGH_M) continue;
    const r = Math.hypot(b[0] - spot[0], b[2] - spot[1]);
    if (r < d) { d = r; tN = t; q = b }
  }
  if (!q || d > TRY_REACH_M) return null;
  /* how far he goes: what his legs give him by tN, short of the path, clear of the man who fields it */
  let go = Math.max(0, Math.min(ramp(tN - TRY_REACT, TRY_SPEED, TRY_ACCEL), d - TRY_SHORT_M));
  const ux = d > 1e-6 ? (q[0] - spot[0]) / d : 0, uz = d > 1e-6 ? (q[2] - spot[1]) / d : 0;
  if (stand) {   /* shorten until he is TRY_CLEAR_M from the pickup spot (his own spot may already be closer: then he stays) */
    const far = g => Math.hypot(spot[0] + ux * g - stand[0], spot[1] + uz * g - stand[1]);
    if (far(go) < TRY_CLEAR_M) { let lo = 0, hi = go; if (far(0) < TRY_CLEAR_M) hi = 0; else for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (far(m) < TRY_CLEAR_M) hi = m; else lo = m } go = Math.min(lo, hi) }
  }
  const end = [spot[0] + ux * go, spot[1] + uz * go], back = Math.hypot(ret[0] - end[0], ret[1] - end[1]);
  return { spot, ret, d, tN, q, go, ux, uz, end, back, t1: tN + TRY_WATCH_T, done: tN + TRY_WATCH_T + back / TRY_BACK_SPEED };
}
export function tryAt(P, t) {
  if (t <= P.tN) {
    const g = Math.min(P.go, ramp(t - TRY_REACT, TRY_SPEED, TRY_ACCEL));
    return { x: P.spot[0] + P.ux * g, z: P.spot[1] + P.uz * g, reach: smooth((t - (P.tN - TRY_GLOVE_T)) / TRY_GLOVE_T), look: t > TRY_REACT, home: 0 };
  }
  const h = P.back < 1e-6 ? (t >= P.t1 ? 1 : 0) : clamp((t - P.t1) * TRY_BACK_SPEED / P.back, 0, 1);
  return { x: P.end[0] + (P.ret[0] - P.end[0]) * h, z: P.end[1] + (P.ret[1] - P.end[1]) * h, reach: 1 - smooth((t - P.tN) / TRY_GLOVE_T), look: true, home: h };
}

/* #1671 part 2: the men the engine already sends somewhere (cover, pivot man, second cover) keep their engine run (it is timed to
 * the bag, so no step is added). While the batted ball is low and inside TRY_REACH_M of where he is, he turns toward it and, inside
 * WATCH_GLOVE_M, puts the glove out; never closer than TRY_SHORT_M to say "caught it" (the engine's fielder is the only one).
 * Stateless: dist = metres from his feet to the ball now, y = ball height, onPath = the ball is still the batted ball (before pickup). */
export const WATCH_GLOVE_M = 2.5;    /* the glove goes out inside this */
export const WATCH_TURN_M = 2;       /* metres over which the turn builds from TRY_REACH_M inward */
export function watchAt(dist, y, onPath) {
  if (!onPath || !(y <= TRY_HIGH_M) || !(dist <= TRY_REACH_M)) return { look: 0, reach: 0 };
  return { look: smooth((TRY_REACH_M - dist) / WATCH_TURN_M), reach: dist < TRY_SHORT_M ? 0 : smooth((WATCH_GLOVE_M - dist) / (WATCH_GLOVE_M - TRY_SHORT_M)) };
}
