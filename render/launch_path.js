/* #1625 part 11: the batted ball flies the engine's flight. The engine gives most batted balls ONE launch (play.launch: exit speed, angle,
 * backspin); engine/rules/flight.js integrates it (gravity, drag, lift, bounces, roll) and this module reads that flight, so the picture and
 * the result are the same ball (rule 12). Pure: no three.js, no DOM, no clock, no draw; tests/launch_path.check.mjs.
 *   launchPath({ play, p0, land, rollEnd, hit, hr, gbHit }) -> null (no launch, or the flight does not agree with the event: the caller keeps its
 *     old path) or { fl, T, at(t), end, vin, fall }: at(t) = the ball for 0 <= t <= T, end = at(T).
 * T, where the flight stops being the picture (then ball_path.js goes on as before):
 *   caught in the air         play.hang (the flight of a liner goes on past the catch: it is cut there), at the glove
 *   hit in the air            play.hang, on the grass; the roll to the engine's pickup spot follows
 *   fielded grounder          play.hang, bounces and roll included
 *   grounder hit              launch.t, when its fielder picks it up (play.hang is only the old d / speed there); off, see LP_GB_HIT
 *   home run                  play.hang; from where it comes down into the bleachers it stays with the fan who has it (`bank: true`, a park
 *                             without outfield stands, #479: it comes down on the grass bank of outfield.js and stays there)
 * The engine's flight starts over the plate at FLIGHT_CONTACT_H and counts the ground at the ball's radius; the picture starts at the bat
 * (p0) and ends at the glove or on the drawn ground. Those two offsets are spread along the flight in a straight line (sideways over all
 * of it, height up to the first touch), which adds a constant velocity under 1 m/s to a fly and leaves the curve itself alone. */
import { flightOf, flightAt } from '../engine/rules/flight.js';
import { FENCE_R, BALL_R } from '../engine/constants.js';
import { bankY } from './outfield.js';

export const LP_GROUND_Y = .15;        /* the drawn ball centre on the ground (gb_path.js GB_GROUND_Y, roll.js ROLL_Y) */
export const LP_TOL_M = .15;           /* the flight must be this near the event's spot at T, else it is not this event's flight (another engine version) */
export const LP_TOL_S = .02;             /* and a fly or pop-up must come down within this of play.hang (a liner may be cut short by the catch) */
/* the outfield bleachers of game.js (OF_R, OF_BASE + FRONT_H, ROW_D, ROW_RISE, OF_ROWS, BACK_WALL): the home run comes down on a row, not under it */
export const LP_SEATS = { r: 111.5, y: 3.4, d: .9, rise: .55, rows: 10, wall: 4 };
/* A grounder HIT keeps the old path until the engine sends it through a hole (#1625, left): its launch leaves the bat at 28 m/s (median) to be
 * at the pickup in time, and on that flight an infielder who only watches could have been there more than .3 s before the ball on 152 of 250
 * hits (28 of 250 on the old path, 47 m/s; seeds 1-60). `gbHit: true` in the ballPlan spec flies it (tests/launch_path.check.mjs). */
export const LP_GB_HIT = false;
export const LP_FAN_Y = 1;             /* m above his row where a fan has the ball */

/* height at which a ball r metres from home is in the bleachers; 0 in front of them and behind the back wall */
export function seatY(r) {
  const S = LP_SEATS, k = Math.floor((r - S.r) / S.d);
  return k < 0 || k > S.rows ? 0 : k === S.rows ? S.y + S.rows * S.rise + S.wall : S.y + k * S.rise + LP_FAN_Y;
}

/* the flight of one play, integrated once (frames are never mutated by the renderer) */
const FLIGHTS = new WeakMap();
export function flightFor(play) {
  let fl = FLIGHTS.get(play);
  if (fl === undefined) {
    const L = play.launch, T = L && Number.isFinite(L.t) ? L.t : play.hang;
    fl = L && Number.isFinite(L.ev) && Number.isFinite(L.la) && Number.isFinite(L.spin) && T > 0
      ? flightOf({ ev: L.ev, la: L.la, spin: L.spin, spray: Number.isFinite(L.spray) ? L.spray : play.spray, until: T }) : null;
    if (fl) { const q = flightAt(fl, T), over = play.res === 'HR', air = play.type === 'FB' || play.type === 'PU';
      if (!(Math.hypot(q.x - play.lx, q.z - play.lz) <= LP_TOL_M) || fl.over !== over || (air && !(fl.touches.length && Math.abs(fl.touches[0].t - T) <= LP_TOL_S))) fl = null; }
    FLIGHTS.set(play, fl);
  }
  return fl;
}

export function launchPath({ play, p0, land, rollEnd, hit, hr, bank = false, gbHit = LP_GB_HIT }) {
  const gb = !!play && play.type === 'GB', pick = gb && hit && !!play.launch && Number.isFinite(play.launch.t);
  const fl = play && p0 && !play.bunt && (gbHit || !pick) ? flightFor(play) : null;
  if (!fl) return null;
  const T = pick ? play.launch.t : play.hang;
  const q0 = flightAt(fl, 0), qT = flightAt(fl, T), low = !gb && fl.touches.length === 0;   /* low: still in the air at T (a liner) */
  const goal = pick ? rollEnd : land, endY = low ? qT.y : hit || gb || hr ? qT.y + LP_GROUND_Y - BALL_R : land[1];
  const tY = fl.touches.length ? Math.min(fl.touches[0].t, T) : T;   /* the height offset is all in by the first touch */
  const d0 = [p0[0] - q0.x, p0[1] - q0.y, p0[2] - q0.z], dT = [goal[0] - qT.x, endY - qT.y, goal[2] - qT.z];
  const fly = t => {
    const u = t < 0 ? 0 : t > T ? T : t, q = flightAt(fl, u), k = u / T, ky = Math.min(1, u / tY);
    return [q.x + d0[0] + (dT[0] - d0[0]) * k, q.y + d0[1] + (dT[1] - d0[1]) * ky, q.z + d0[2] + (dT[2] - d0[2]) * k];
  };
  let at = fly;
  if (hr && bank) {   /* first point on the bank; past its back foot the flight runs on to the ground */
    const top = q => LP_GROUND_Y + bankY(Math.hypot(q[0], q[2]), Math.atan2(q[0], -q[2]) * 180 / Math.PI);
    let tS = T;
    for (let i = 0; i < fl.n; i++) { const q = fl.H[i] > FENCE_R ? fly(fl.T[i]) : null; if (q && q[1] <= top(q)) { tS = Math.min(T, fl.T[i]); break } }
    at = t => { const q = fly(Math.min(t, tS)); return t < tS ? q : [q[0], Math.max(q[1], top(q)), q[2]] };
  } else if (hr) {
    let tS = T;
    for (let i = 0; i < fl.n; i++) if (fl.H[i] > FENCE_R && fly(fl.T[i])[1] <= seatY(fl.H[i])) { tS = fl.T[i]; break }
    at = t => fly(Math.min(t, tS));
  }
  return { fl, T, at, end: at(T), vin: gb || low ? 0 : Math.abs(fl.landV[1]), low };
}
