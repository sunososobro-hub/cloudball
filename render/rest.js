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
/* Contact patch under a figure's feet (the same numbers as render/game.js #132 CS_R / CS_R_CROUCH / CS_PATCH_A / CS_TEX and the radial falloff; game.js
 * is a classic script and cannot import this, so its copy stays; agent.html's preview and any new page read these). r = radius (m at REF_H scale). */
export const CONTACT = { r: .3, rCrouch: .42, alpha: .45, midStop: .45, midAlpha: .7, tex: 64 };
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

/* #1421 part 3 (item C in the game): the seven fielders on their spots during a pitch. They stand with weight ('stand', all the time, so pitch
 * to pitch nothing jumps), creep into the ready stance while the pitcher delivers and come out of it after the pitch. Pure timing + mixing. */
export const FIELD_READY = {
  lead: .45,     /* s before the release: start sinking into the ready stance */
  inDur: .55,    /* s: stand -> ready (full a little after the release) */
  hold: .35,     /* s after the pitch arrives: still ready (the ball may come) */
  outDur: .6,    /* s: ready -> stand when nothing happened */
};
const easeIO = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);

/* Weight of the ready stance (0..1) at u s into a pitch frame. o = {release, arrive, react, breakAt}: breakAt (s) = when this frame may
 * move a fielder (contact or a steal: the ball or the cover run), then the stance is gone by breakAt + react so the run starts from the plain
 * pose; null = nobody moves, the stance eases back to 'stand' after arrive + hold. */
export function readyWeight(u, o) {
  const R = FIELD_READY, k = easeIO((u - (o.release - R.lead)) / R.inDur);
  if (o.breakAt != null) return u < o.breakAt ? k : k * (1 - easeIO((u - o.breakAt) / Math.max(o.react, 1e-3)));
  return k * (1 - easeIO((u - (o.arrive + R.hold)) / R.outDur));
}

/* Stand (weight wS) mixed toward ready (weight wR): joint values like restValues; drop keeps the lowest sole on the ground. */
export function mixValues(wS, wR, opts = {}) {
  const S = restValues('stand', { ...opts, k: wS }), Rv = restValues('ready', { k: 1 }), r = Math.max(0, Math.min(1, wR)), L = (a, b) => a + (b - a) * r;
  const legs = S.legs.map((l, i) => ({ fw: L(l.fw, Rv.legs[i].fw), sp: L(l.sp, Rv.legs[i].sp), s: L(l.s, Rv.legs[i].s) }));
  const drop = LEG_LEN - Math.max(...legs.map(l => legReach(l.fw, l.sp, l.s)));
  return { side: S.side, legs, drop, hips: L(S.hips, Rv.hips), up: [L(S.up[0], Rv.up[0]), L(S.up[1], Rv.up[1])], hg: [L(S.hg[0], Rv.hg[0]), L(S.hg[1], Rv.hg[1])],
    arms: S.arms.map((a, i) => [L(a[0], Rv.arms[i][0]), L(a[1], Rv.arms[i][1])]) };
}

/* Write the mix into a rig (opts.keepA1: the throwing-hand arm belongs to another pose, e.g. a habit.js gesture); returns the drop */
export function mixPose(rig, wS, wR, opts = {}) {
  const v = mixValues(wS, wR, opts);
  [rig.l0, rig.l1].forEach((l, i) => { const L = v.legs[i]; l.rotation.set(-L.fw, 0, L.sp); l.scale.y = L.s });
  rig.hips.rotation.set(0, 0, v.hips);
  rig.up.rotation.set(v.up[0], 0, v.up[1]);
  rig.hg.rotation.set(v.hg[0], 0, v.hg[1]);
  rig.a0.rotation.set(v.arms[0][0], 0, v.arms[0][1]);
  if (!opts.keepA1) rig.a1.rotation.set(v.arms[1][0], 0, v.arms[1][1]);
  return v.drop;
}

/* #1421 part 5 (item C: "stand pose for umps / coaches / bench"): the base umpires, the base coaches and the manager on a visit stand with
 * weight whenever they stand still (animate() gives their legs while they walk), and the bench players at the rail stand on one leg too.
 * The stand is laid over whatever the frame already posed (a signal's arms, the gait), weighted by w; the weight follows the step speed and
 * eases (fade s) so starting or ending a jog never snaps the legs. */
export const STAFF_REST = {
  full: .05,     /* m/s: at or below this a man is standing (the stand is full) */
  still: .4,     /* m/s: at or above this he walks (no stand) */
  fade: .25,     /* s: time constant of the weight following the target */
};
/* target weight of the stand for a step speed (m/s) */
export const stillWeight = sp => 1 - easeIO((sp - STAFF_REST.full) / (STAFF_REST.still - STAFF_REST.full));
/* one frame (dt s) of the weight w easing toward target t: exponential, never overshoots */
export const easeToward = (w, t, dt) => w + (t - w) * (1 - Math.exp(-Math.max(0, dt) / STAFF_REST.fade));

/* Lay the 'stand' pose over the rig's current joint values with weight w (0..1); opts as restValues plus keepArms (the arms belong to another
 * pose: a signal, a lean on the rail). Leaves rotation.y and the trunk's forward lean (up.x, the gait) alone. Returns the drop (m at REF_H scale). */
export function blendStand(rig, w, opts = {}) {
  const k = Math.max(0, Math.min(1, w));
  if (!(k > 0)) return 0;
  const v = restValues('stand', { ...opts, k: 1 }), L = (a, b) => a + (b - a) * k;
  [rig.l0, rig.l1].forEach((l, i) => { const T = v.legs[i], r = l.rotation; r.set(L(r.x, -T.fw), r.y, L(r.z, T.sp)); l.scale.y = L(l.scale.y, T.s) });
  { const r = rig.hips.rotation; r.set(r.x, r.y, L(r.z, v.hips)) }
  { const r = rig.up.rotation; r.set(r.x, r.y, L(r.z, v.up[1])) }
  { const r = rig.hg.rotation; r.set(r.x, r.y, L(r.z, v.hg[1])) }
  if (!opts.keepArms) [rig.a0, rig.a1].forEach((a, i) => { const r = a.rotation; r.set(L(r.x, v.arms[i][0]), r.y, L(r.z, v.arms[i][1])) });
  return v.drop * k;
}
