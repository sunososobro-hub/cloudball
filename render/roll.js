/* #646: the ground roll of a base hit, from the landing spot to the engine's pickup spot (PL.target). Pure: no three.js, no DOM, no clock.
 * The engine keeps its result (rule 10, 12): the ball still ends at the same spot, and is still there before the fielder's pickup (catchT).
 * What changes is the way it gets there: constant friction deceleration (grass or dirt constant) instead of a fixed .8 s at constant
 * speed, so the speed only ever falls and is ~0 when it stops. If the engine's fielder needs the ball sooner than friction alone would
 * bring it, the deceleration is raised just enough to stop at catchT. A small hop at the landing only when the roll starts fast. */
export const ROLL_DECEL_GRASS = 3.2, ROLL_DECEL_DIRT = 2.2; /* m/s^2; a hard-hit baseball loses ~25-35% of its speed per s on grass */
export const ROLL_G = 9.81;
/* Bounces (restitution = rebound speed / impact speed, vertical): grass .45, infield skin .52, warning track (last ROLL_TRACK_W m before the
 * fence) .3. Each hop is e times the last, so apex heights fall by e^2; hops shorter than ROLL_HOP_MIN s are folded into the roll. Positions are
 * closed-form functions of t (no integration step), so the picture is the same at any frame rate. */
export const ROLL_E = { grass: .45, dirt: .52, track: .3 };
export const ROLL_HOP_MIN = .05, ROLL_TRACK_W = 6, ROLL_FENCE_R = 110, ROLL_VIN_MAX = 30;
export const ROLL_Y = .15; /* ball centre height on the ground (game.js land / rollEnd y) */

/* #1622 part 13: the roll ends ROLL_PICK_OUT m in front of the fielder's stand point (toward the landing spot), not on his axis: a hit
 * is picked up out front of the body like a grounder (gb_path.js GB_GLOVE_IN), so the ball is outside his torso (tests/realism/measured.mjs
 * BODY_R .2 m). The engine's spot and time stay as they are (rules 10, 12); only the drawn rest point moves, never past the landing spot. */
export const ROLL_PICK_OUT = .3;
export function rollEndFor(land, target, y) {
  const dx = land[0] - target[0], dz = land[2] - target[1], L = Math.hypot(dx, dz);
  if (L >= ROLL_PICK_OUT) return [target[0] + dx / L * ROLL_PICK_OUT, y, target[1] + dz / L * ROLL_PICK_OUT];
  /* the ball lands on him (a grounder hit at the fielder): it rolls on a glove's width to his glove side, perpendicular to the home line */
  const h = Math.hypot(target[0], target[1]), px = h > 1e-6 ? -target[1] / h : 1, pz = h > 1e-6 ? target[0] / h : 0;
  return [target[0] + px * ROLL_PICK_OUT, y, target[1] + pz * ROLL_PICK_OUT];
}

/* land / end: [x, y, z]; avail: seconds from the landing to catchT; dirt: the landing spot is on the infield skin (dust.js onDirt). */
export function rollPlan(land, end, avail, dirt, vin) {
  const d = Math.hypot(end[0] - land[0], end[2] - land[2]);
  if (!(d > 1e-6)) return { d: 0, a: 0, v0: 0, dur: 0, hop: 0, th: 0, hops: [] };
  let a = dirt ? ROLL_DECEL_DIRT : ROLL_DECEL_GRASS, dur = Math.sqrt(2 * d / a);
  if (dur > avail) { dur = Math.max(avail, 1e-3); a = 2 * d / (dur * dur) }
  const v0 = a * dur, surf = dirt ? 'dirt' : Math.hypot(land[0], land[2]) > ROLL_FENCE_R - ROLL_TRACK_W ? 'track' : 'grass';
  const hops = hopsOf(vin == null ? 0 : vin, ROLL_E[surf], dur), hop = hops.length ? hops[0].vy * hops[0].vy / (2 * ROLL_G) : 0;
  return { d, a, v0, dur, hop, th: hops.length ? hops[0].d : 0, hops, surf };
}
/* Hops after a touch at vertical impact speed vin: [{t0, d, vy}], each rebounding at e times the last, until one is shorter than
 * ROLL_HOP_MIN or would not finish inside dur (the ball is then rolling). */
export function hopsOf(vin, e, dur) {
  const out = []; let t = 0;
  for (let vy = Math.min(vin, ROLL_VIN_MAX) * e; vy > 0; vy *= e) {
    const d = 2 * vy / ROLL_G; if (d < ROLL_HOP_MIN || t + d > dur) break;
    out.push({ t0: t, d, vy }); t += d;
  }
  return out;
}
/* height above the ground (0 = rolling) t seconds after the touch */
export function hopY(hops, t) { for (const h of hops) if (t >= h.t0 && t < h.t0 + h.d) { const k = t - h.t0; return h.vy * k - ROLL_G * k * k / 2 } return 0 }
/* Ball position t seconds after the landing. */
export function rollAt(r, land, end, t) {
  if (!(r.dur > 0) || t >= r.dur) return [end[0], end[1], end[2]];
  const s = (r.v0 * t - r.a * t * t / 2) / r.d;
  return [land[0] + (end[0] - land[0]) * s, land[1] + (end[1] - land[1]) * s + hopY(r.hops, t), land[2] + (end[2] - land[2]) * s];
}
/* Ground speed t seconds after the landing (m/s). */
export const rollSpeed = (r, t) => !(r.dur > 0) || t >= r.dur ? 0 : Math.max(0, r.v0 - r.a * t);
