/* #1421 part 2 (item C): standing with weight instead of a shop dummy. Display only (rule 10); pure, no three.js, no DOM.
 * restPose(rig, kind, opts) writes the old proxy joints of a makePlayer figure (f.rig = {up, hips, hg, l0, l1, a0, a1}: rotation.set, scale.y)
 * and returns the drop (m, at REF_H scale) to add to f.g.position.y so the weight foot stays on the ground.
 *   kind 'stand': contrapposto. One leg straight and angled in under the body carries the weight, the hip on the other side drops,
 *                 the shoulders tilt back the other way, the free knee bends with its heel a little off the ground, arms hang off the body.
 *   kind 'ready': fielder's ready stance. Feet wide, knees bent, trunk leaned forward, hands out in front at knee height.
 * opts.side 0 / 1 picks the weight leg (l0 / l1); opts.key (a player key) picks it from hashId when side is not given, so a row of men
 * does not all stand on the same leg. opts.k (0..1) blends from the plain rest pose. Check: tests/rest_pose.check.mjs. */
import { hashId } from './stance.js';

export const LEG_LEN = .86;            /* = players.js DIMS.LEG_LEN (hip joint to sole at rest), copied so this file needs no three.js */
export const STAND = {
  inW: .07,      /* weight leg angled in (rad): the foot comes under the body's centre */
  outF: .1,      /* free leg angled out (rad) */
  fwdF: .12,     /* free leg forward (rad): the relaxed foot sits a little ahead */
  lenF: .955,    /* free leg length factor: < 1 bends the knee (players.js twoBone) */
  hipTilt: .07,  /* pelvis tilt (rad), free side down */
  chestTilt: .045,/* trunk counter-tilt (rad), free side shoulder up */
  headTilt: .03, /* head back toward level (rad) */
  armOut: .09,   /* arms off the body (rad) */
  armFwd: .06,   /* arms a little forward (rad) */
};
export const READY = {
  splay: .24,    /* both legs out (rad) */
  fwd: .1,       /* both legs forward (rad): weight on the balls of the feet */
  len: .88,      /* leg length factor: knees bent */
  lean: .38,     /* trunk forward (rad) */
  head: -.3,     /* head up against the lean, eyes on the batter (rad) */
  armFwd: -.75,  /* arms forward (rad, negative x = forward like runPose) */
  armOut: .22,   /* arms out (rad) */
};
export const HEEL_MAX = .06;           /* largest lift (m) of the free foot in 'stand': a relaxed heel, never a raised leg */

/* Vertical reach of a leg proxy (hip to sole, m at REF_H scale) for forward angle fw, side angle sp and length factor s */
export const legReach = (fw, sp, s) => LEG_LEN * s * Math.cos(fw) * Math.cos(sp);

const sideOf = opts => opts.side === 0 || opts.side === 1 ? opts.side : opts.key != null ? hashId(String(opts.key) + '|rest') & 1 : 1;

/* Joint values of a pose, as plain numbers (also what the check reads). x = leg forward (negative rotation.x), z = side angle as written. */
export function restValues(kind, opts = {}) {
  const k = opts.k == null ? 1 : Math.max(0, Math.min(1, opts.k));
  if (kind === 'ready') {
    const R = READY, sp = R.splay * k, fw = R.fwd * k, s = 1 - (1 - R.len) * k;
    const legs = [{ fw, sp: -sp, s }, { fw, sp, s }];   /* l0 sits at -x: out = negative z, l1 at +x: out = positive z (as crouch() in players_test.html) */
    return { side: null, legs, hips: 0, up: [R.lean * k, 0], hg: [R.head * k, 0], arms: [[R.armFwd * k, -R.armOut * k], [R.armFwd * k, R.armOut * k]], drop: LEG_LEN - legReach(fw, sp, s) };
  }
  const S = STAND, w = sideOf(opts), sw = w ? 1 : -1, sf = -sw;   /* sw / sf: x side of the weight / free leg */
  const legs = [];
  legs[w] = { fw: 0, sp: -sw * S.inW * k, s: 1 };
  legs[1 - w] = { fw: S.fwdF * k, sp: sf * S.outF * k, s: 1 - (1 - S.lenF) * k };
  const drop = LEG_LEN - legReach(0, S.inW * k, 1);
  return {
    side: w, legs, drop,
    hips: -sf * S.hipTilt * k,                      /* rotation.z > 0 lifts +x: the free side goes down */
    up: [0, sf * S.chestTilt * k], hg: [0, -sf * S.headTilt * k],
    arms: [[-S.armFwd * k, -S.armOut * k], [-S.armFwd * k, S.armOut * k]],
  };
}

/* Write the pose into a figure's rig; returns the drop for f.g.position.y (multiply by f.k, the figure's height scale) */
export function restPose(rig, kind = 'stand', opts = {}) {
  const v = restValues(kind, opts);
  [rig.l0, rig.l1].forEach((l, i) => { const L = v.legs[i]; l.rotation.set(-L.fw, 0, L.sp); l.scale.y = L.s });
  rig.hips.rotation.set(0, 0, v.hips);
  rig.up.rotation.set(v.up[0], 0, v.up[1]);
  rig.hg.rotation.set(v.hg[0], 0, v.hg[1]);
  [rig.a0, rig.a1].forEach((a, i) => a.rotation.set(v.arms[i][0], 0, v.arms[i][1]));
  return v.drop;
}

/* Height of each sole above the ground (m at REF_H scale) after the drop: the weight foot (or both, 'ready') is at 0 */
export function soleLift(kind, opts = {}) {
  const v = restValues(kind, opts);
  return v.legs.map(L => LEG_LEN - legReach(L.fw, L.sp, L.s) - v.drop);
}
