/* #868: the rundown off third (engine 0.4.40: play.rd3, plan.rd3), drawn from the plan only (rule 12; the engine never reads this
 * file, rule 10). Pure: no DOM, no three.js. Times are the plan's (seconds after contact). `d` is metres from third toward home.
 *   rd3Go(S, u)        -> true once he breaks for home (before: game.js keeps his lead stand)
 *   rd3Gone(S, u)      -> true RD3_OFF s after the tag (he has left)
 *   rd3Runner(S, u)    -> d of the runner: runs to plan.rd3.turn m, turns, runs back, is tagged at plan.rd3.tagPos m
 *   rd3Catcher(S, u, start, ret) -> [x, z] of the catcher: from his start to the tag spot at home (arrive), then up the line toward third
 *                         for RD_CHASE s (until s0), stands for the toss, then walks back to ret
 *   rd3Cover(S, u, start, ret)   -> [x, z] of the third-base cover: from his start to the spot at third, RD_3B_UP m down the line toward
 *                         home, then at the runner until the tag, then walks back to ret
 *   rd3Ball(S, u)      -> null before the catcher has it, else { hold: 'C' | 'key' } or { k } (0..1 of the throw C > key)
 * tests/rd3_render.check.mjs samples them against the plan. */
import { BASES, BASE_PATH, runDist } from '../engine/rules/field.js';
import { RUN_SPEED, COVER_SPEED, LEAD_PITCH, BAT_RUN_DELAY, FIELD_REACT, COVER_REACT, THIRD_TAG_OFF, HOME_TAG_SPOT } from '../engine/constants.js';

export const RD3_OFF = 1.6;      /* s after the tag when the runner is gone (same as render/rd2.js RD2_OFF) */
export const RD3_HOME_AT = 1.2;  /* s after the tag when the two fielders walk back to their spots */
export const RD3_WALK_V = 2.5;   /* m/s of that walk */
export const RD3_HOLD = 1.5;     /* s the ball stays in the tagger's hand after the tag */
export const RD3_ALIGN = 0.5;    /* s after the catch at home in which the catcher steps from his tag spot onto the base path */

const [X3, Z3] = BASES[3], [X0, Z0] = BASES[0], UX = (X0 - X3) / BASE_PATH, UZ = (Z0 - Z3) / BASE_PATH;
export const LINE_DIR = [UX, UZ];
export const THIRD_SPOT = [X3 + THIRD_TAG_OFF, Z3 + THIRD_TAG_OFF];
export const HOME_SPOT = HOME_TAG_SPOT;
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x, lerp2 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/* the point d m from third toward home */
export const linePt = d => [X3 + UX * d, Z3 + UZ * d];
const OFF_HOME = [HOME_SPOT[0] - linePt(BASE_PATH)[0], HOME_SPOT[1] - linePt(BASE_PATH)[1]];

function homeWalk(S, u, p, home) {
  const t = u - (S.rd3.tagAt + RD3_HOME_AT), D = Math.hypot(home[0] - p[0], home[1] - p[1]);
  return t <= 0 || D < 1e-6 ? p : lerp2(p, home, Math.min(1, t * RD3_WALK_V / D));
}

export const rd3Go = (S, u) => u >= BAT_RUN_DELAY;
export const rd3Gone = (S, u) => u > S.rd3.tagAt + RD3_OFF;

export function rd3Runner(S, u) {
  const R = S.rd3;
  if (u < R.backAt) return Math.min(R.turn, LEAD_PITCH + runDist(Math.max(0, u - BAT_RUN_DELAY), RUN_SPEED));
  if (u < R.tagAt) return R.turn - runDist(u - R.backAt, RUN_SPEED);
  return R.tagPos;
}

/* the catcher walks to the tag spot at home (he has the throw there at arrive), then runs the runner back toward third until he throws at s0 */
export function rd3Catcher(S, u, start, ret) {
  const R = S.rd3, a = S.arrive, D = Math.hypot(HOME_SPOT[0] - start[0], HOME_SPOT[1] - start[1]);
  if (u < a) return lerp2(start, HOME_SPOT, D < 1e-6 ? 1 : sat(runDist(u - FIELD_REACT - COVER_REACT, COVER_SPEED) / D));
  const p = linePt(BASE_PATH - runDist(Math.min(u, R.s0) - a, COVER_SPEED)), w = 1 - sat((u - a) / RD3_ALIGN);
  return homeWalk(S, u, [p[0] + OFF_HOME[0] * w, p[1] + OFF_HOME[1] * w], ret);
}

export function rd3Cover(S, u, start, ret) {
  const R = S.rd3, c3 = S.actions.find(a => a.a === 'cover' && a.f === R.key), at = c3 ? c3.t : 0, D = Math.hypot(THIRD_SPOT[0] - start[0], THIRD_SPOT[1] - start[1]);
  let d;
  if (u < at) return lerp2(start, THIRD_SPOT, D < 1e-6 ? 1 : sat(runDist(u - FIELD_REACT - COVER_REACT, COVER_SPEED) / D));
  d = u < R.r3 ? Math.min(R.up, runDist(u - at, COVER_SPEED)) : R.up + runDist(Math.min(u, R.tagAt) - R.r3, COVER_SPEED);
  return homeWalk(S, u, [THIRD_SPOT[0] + UX * d, THIRD_SPOT[1] + UZ * d], ret);
}

export function rd3Ball(S, u) {
  const R = S.rd3;
  if (u < S.arrive) return null;
  if (u < R.s0) return { hold: 'C' };
  if (u < R.r3) return { k: (u - R.s0) / (R.r3 - R.s0) };
  return u < R.tagAt + RD3_HOLD ? { hold: 'key' } : null;
}
