/* #941 part 4: a running stride per player (display only, rule 10; pure, no three.js, no DOM; same key + build = same stride, rule 11 spirit).
 * The run cycle in game.js `animate` advances the leg phase RUN_PH_PER_M radians per metre and swings legs RUN_LEG, arms RUN_ARM (rad).
 * `gaitFor(key, body, ht)` gives the player's multipliers on those three plus a forward lean (rad, at full speed):
 *   - height: taller men take longer strides (a lower phase per metre), shorter men quicker ones;
 *   - build (the body blend weights slim / power / heavy of league/freeagents.js CREATE.builds): slim = longer, lighter stride;
 *     power = bigger arm pump and more lean; heavy = shorter, choppier stride, upright;
 *   - the id adds a small personal spread (SPREAD) so two men of one build still differ.
 * Speed stays the engine's (rule 10): only how the legs move over the same ground changes, never where he is.
 * Part 6: game.js animate() applies cadence, leg and arm. Part 7: it adds the forward lean on top of the torso pose (leanTorso).
 * Check: tests/gait.check.mjs. */
import { hashId, playerKey } from './stance.js';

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

export const RUN_FULL_SPEED = 6;  /* m/s at which the stride (and the lean) are full in game.js animate */

/* runLean(g, sp) -> forward lean (rad) at speed sp m/s: 0 standing, g.lean from RUN_FULL_SPEED up. */
export const runLean = (g, sp) => num(g && g.lean) * Math.min(1, Math.max(0, num(sp)) / RUN_FULL_SPEED);

/* leanTorso(x, mem, lean) -> { x, mem }: the run lean rides on whatever pose owns the torso (rig.up.rotation.x) this frame.
 * mem = { w, l } from the last call: the torso value written and the lean inside it. If the torso still holds w, no pose
 * re-set it, so the old lean comes out before the new one goes in (no build-up frame after frame); otherwise x is a fresh
 * pose and the lean is added to it. Lean 0 gives the pose back exactly. Pure. */
export function leanTorso(x, mem, lean) {
  const l = num(lean), base = mem && mem.w === x ? x - mem.l : x, w = base + l;
  return { x: w, mem: { w, l } };
}

/* metres covered per full leg cycle (two steps) for a gait: longer for a lower cadence */
export const strideLen = g => 2 * Math.PI / (RUN_PH_PER_M * g.cadence);
