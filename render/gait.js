/* #941 part 4: a running stride per player (display only, rule 10; pure, no three.js, no DOM; same key + build = same stride, rule 11 spirit).
 * The run cycle in game.js `animate` advances the leg phase RUN_PH_PER_M radians per metre and swings legs RUN_LEG, arms RUN_ARM (rad).
 * `gaitFor(key, body, ht)` gives the player's multipliers on those three plus a forward lean (rad, at full speed):
 *   - height: taller men take longer strides (a lower phase per metre), shorter men quicker ones;
 *   - build (the body blend weights slim / power / heavy of league/freeagents.js CREATE.builds): slim = longer, lighter stride;
 *     power = bigger arm pump and more lean; heavy = shorter, choppier stride, upright;
 *   - the id adds a small personal spread (SPREAD) so two men of one build still differ.
 * Speed stays the engine's (rule 10): only how the legs move over the same ground changes, never where he is.
 * Part 6: game.js animate() applies cadence, leg and arm. Part 7: `leanAt(g, sp)` gives the forward lean; animate() sets it on the torso only
 * where no other pose owns it (up.rotation.x is 0, or still the value animate() set last frame).
 * Check: tests/gait.check.mjs. */
import { hashId, playerKey } from './stance.js';
import { LEG_LEN } from './rest.js';

export { playerKey };
export const RUN_PH_PER_M = 2.4;  /* leg phase per metre run in game.js animate (rad / m) */
export const RUN_LEG = .9;        /* leg swing at full stride in game.js animate (rad) */
export const RUN_ARM = .8;        /* arm swing as a share of the leg swing in game.js animate */
export const HT_MID = 1.82;       /* middle of CREATE.htRange [1.72, 1.92] (m): cadence 1 here */
export const HT_CADENCE = 1.2;    /* cadence change per metre of height away from HT_MID (taller = fewer steps per metre) */
/* per unit of body weight (0..1): change of cadence, leg swing, arm swing (multipliers) and lean (rad) */
export const BODY_GAIT = {
  slim:  { cadence: -.08, leg: .08,  arm: -.05, lean: .02 },
  power: { cadence: 0,    leg: .04,  arm: .18,  lean: .08 },
  heavy: { cadence: .14,  leg: -.14, arm: -.04, lean: -.06 },
};
export const BASE_LEAN = .12;     /* forward lean of an average runner at full speed (rad) */
export const SPREAD = .06;        /* largest personal change of cadence / leg / arm (share) and lean (rad) from the id */
export const LIMITS = { cadence: [.8, 1.2], leg: [.75, 1.2], arm: [.75, 1.3], lean: [0, .3] };
const unit = (k, salt) => hashId(k + ':' + salt) / 4294967296;
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
const num = v => Number.isFinite(+v) ? +v : 0;

/* gaitFor(key, body, ht) -> { cadence, leg, arm, lean }. body: { slim, power, heavy } weights 0..1 (missing = 0), ht in metres
 * (missing = HT_MID). Pure: the same arguments always return equal values. */
export function gaitFor(key, body, ht) {
  const k = String(key), b = body || {}, h = Number.isFinite(+ht) && +ht > 0 ? +ht : HT_MID;
  const g = { cadence: 1 - (h - HT_MID) * HT_CADENCE, leg: 1 + (h - HT_MID) * HT_CADENCE * .5, arm: 1, lean: BASE_LEAN };
  for (const n of Object.keys(BODY_GAIT)) { const w = Math.min(1, Math.max(0, num(b[n]))), D = BODY_GAIT[n];
    for (const f of Object.keys(g)) g[f] += D[f] * w; }
  for (const f of Object.keys(g)) g[f] = clamp(g[f] + (unit(k, f) * 2 - 1) * SPREAD, LIMITS[f]);
  return g;
}

/* metres covered per full leg cycle (two steps) for a gait: longer for a lower cadence */
/* forward lean (rad) of the torso at ground speed sp (m/s): none standing, the full g.lean from LEAN_FULL_SPEED on (part 7; game.js animate applies it) */
export const LEAN_FULL_SPEED = 6;
export const leanAt = (g, sp) => (g && Number.isFinite(g.lean) ? g.lean : 0) * Math.min(1, Math.max(0, num(sp)) / LEAN_FULL_SPEED);

/* #1681: the planted foot must not skate. A step (half a cycle, PI rad) covers PI / phasePerM metres of ground and the foot under the hip sweeps
 * 2 LEG_LEN sin(swing) back, so the phase per metre is at least PI / (2 LEG_LEN sin(swing)); at a jog the swing is smaller and the legs turn
 * quicker over the same ground. The swing grows with the square root of speed (a walk at 1.5 m/s: 0.75 m steps, 2 a second; a jog at 3 m/s: ~1 m, 3 a
 * second; full at SWING_FULL_SPEED). So the stride of a man is his leg swing (cadence and leg move together in BODY_GAIT; at full speed an average man is still ~2.3 rad / m, was 2.4). Used by game.js animate and tests/realism. */
export const SWING_FULL_SPEED = 6;
export const legSwing = (sp, g) => Math.sqrt(Math.min(1, Math.max(0, num(sp)) / SWING_FULL_SPEED)) * RUN_LEG * g.leg;
export const phasePerM = (sp, g) => Math.PI / Math.max(2 * LEG_LEN * Math.sin(legSwing(sp, g)), 1e-3);
export const strideLen = g => 2 * Math.PI / (RUN_PH_PER_M * g.cadence);
