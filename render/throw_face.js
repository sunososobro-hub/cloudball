/* #1673 part 2: a fielder's plant-turn-throw after the catch. Pure: no three.js, no DOM, no clock (tests/throw_face.check.mjs).
 * game.js snapped his body yaw onto the throw target in the frame of the catch (face()), so a fielder who caught the ball facing
 * the plate was shown turned a quarter or half circle in one frame. Here the turn takes real time: at most TURN_RATE rad/s,
 * eased, and it is done THROW_SETTLE s before the release so the stride and the arm go at the target. When the engine's
 * catch-to-release time is too short for that, the turn starts earlier (before the catch); the event times never move (rules 10, 12).
 * yaw = three.js rotation.y of the figure, atan2(dx, dz) toward where he faces (game.js face()). */

export const TURN_RATE = 9;            /* rad/s, top body-turn speed: ~180 deg in .35 s, an infielder's pivot (first-guess band, not tuned) */
export const THROW_SETTLE = 0.1;       /* s: square to the target this long before the release */
export const THROW_FACE_TOL = 20 * Math.PI / 180;   /* rad: hips and chest within this of the ball's first direction at the release */

const wrap = a => ((a % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
const ease = x => x * x * (3 - 2 * x), TURN_PEAK = 1.5;   /* smoothstep's top slope: the eased turn never passes TURN_RATE */

export const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]);

/* y0: his yaw at the catch, y1: the yaw at the target; catchT, release: event times (s after contact).
 * Returns { start, end, y0, d } with d the signed shortest turn (rad). */
export function turnPlan(y0, y1, catchT, release) {
  const d = wrap(y1 - y0), dur = TURN_PEAK * Math.abs(d) / TURN_RATE, end = release - THROW_SETTLE;
  const start = Math.min(catchT, end - dur);
  return { start, end: Math.max(end, start), y0, d };
}

/* body yaw at time t (s after contact) under turn plan T */
export function turnYaw(T, t) {
  const span = T.end - T.start, s = span > 1e-6 ? Math.min(1, Math.max(0, (t - T.start) / span)) : (t >= T.end ? 1 : 0);
  return T.y0 + T.d * ease(s);
}

/* #1673 part 6: the catcher's steal throw. He turns from the pitcher onto the base target in C_XFER_BLEND s of the transfer (game.js
 * catcherThrow, same smoothstep); t = s since his catch. Pure so tests/steal_face.check.mjs measures the shipped formula. */
export const C_XFER_BLEND = 0.18;
export const blendYaw = (y0, y1, t) => y0 + wrap(y1 - y0) * ease(Math.min(1, Math.max(0, t / C_XFER_BLEND)));

export const angleOff = (a, b) => Math.abs(wrap(a - b));

/* #1673 part 8: the pitcher's pickoff turn. game.js poField turns him from facing the plate onto the base over PO_TURN s, done PO_XFER s before
 * the release (S.t0), and back over PO_TURN s after the throw-over that does not get him. Pure weight of that turn (0 = facing the plate,
 * 1 = facing the base); tests/pickoff_face.check.mjs measures it over the engine's pickoffs. ts = S.t0 - PO_XFER, back = S.back.arrive or null. */
export const PO_TURN = 0.3, PO_XFER = 0.35;
const sat = x => Math.min(1, Math.max(0, x));
export const poTurnW = (u, ts, back) => ease(sat((u - (ts - PO_TURN)) / PO_TURN)) * (back == null ? 1 : 1 - ease(sat((u - back) / PO_TURN)));
