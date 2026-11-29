/* #941 part 2: a pitching delivery per player (display only, rule 10; pure, no three.js, no DOM; same key + hand = same delivery, rule 11 spirit).
 * Six delivery variants (leg kick height, arm slot, pause at the top, tempo, stride and trunk lean) as small factors the pitch frame can apply
 * to its keyframes (PK in game.js: l0 leg lift, a1 arm circle, lean, yaw) and to the clip's time warp. This part is the pure function and its
 * check; part 5 applies `kick`, `pause` and `tempo` in game.js (pitchPose, pmTime); part 8 applies `slot` and `lean` as a trunk tilt on the
 * mocap spine (trunkTiltAt); part 10 applies `stride` (strideOffsetAt).
 * The id picks the variant and a small personal spread (SPREAD), so two men on one variant still differ.
 * Check: tests/delivery.check.mjs. */
import { hashId, playerKey } from './stance.js';

export { playerKey };
export const DELIVERY_VARIANTS = [
  { name: 'high-kick',     kick: 1.25, slot: 0,    pause: .12, tempo: .94, stride: 1.04, lean: 1.0 },
  { name: 'quick',         kick: .8,   slot: 0,    pause: 0,   tempo: 1.1, stride: .97,  lean: .95 },
  { name: 'three-quarter', kick: 1.0,  slot: .35,  pause: .04, tempo: 1.0, stride: 1.0,  lean: 1.0 },
  { name: 'sidearm',       kick: .9,   slot: 1.0,  pause: .02, tempo: 1.04, stride: 1.06, lean: .85 },
  { name: 'overhand',      kick: 1.1,  slot: -.35, pause: .06, tempo: .98, stride: 1.0,  lean: 1.08 },
  { name: 'pause',         kick: 1.05, slot: .1,   pause: .22, tempo: .92, stride: .98,  lean: 1.0 },
];
/* slot: arm slot, -1 straight overhand .. 0 over the top (default) .. 1 sidearm, as a share of the max tilt the renderer allows */
export const SPREAD = { kick: .06, slot: .08, pause: .03, tempo: .03, stride: .02, lean: .03 };   /* largest personal offset per field, added on top of a variant */
export const FIELDS = ['kick', 'slot', 'pause', 'tempo', 'stride', 'lean'];
const unit = (k, salt) => hashId(k + ':' + salt) / 4294967296;

/* deliveryFor(key, hand) -> { variant, name, kick, slot, pause, tempo, stride, lean }. Pure: the same (key, hand) always returns equal values. */
export function deliveryFor(key, hand) {
  const k = 'P' + String(key) + '|' + (hand === 'L' ? 'L' : 'R');
  const vi = hashId(k) % DELIVERY_VARIANTS.length, V = DELIVERY_VARIANTS[vi], out = { variant: vi, name: V.name };
  for (const f of FIELDS) out[f] = V[f] + (unit(k, f) * 2 - 1) * SPREAD[f];
  out.pause = Math.max(0, out.pause);
  return out;
}

/* Applied in game.js (#941 part 5): `kick` scales the keyframe leg lift (PK.l0), `pause` and `tempo` warp the mocap clip time (pitchClipTime).
 * Part 8: `slot` and `lean` tilt the trunk (trunkTiltAt below); game.js measures the release hand with the tilt on, so the ball still leaves
 * the hand the picture shows. Part 10: `stride` (strideOffsetAt below, checked for foot glide). */
export const PAUSE_MAX_SHARE = .5;   /* the hold at the top of the leg kick never takes more than this share of the knee -> release span */
/* pitchClipTime(u, d, o) -> clip time (s) at event time u. o = { start, knee, kneeU, release, tr, end }: clip time at the set, at the leg-lift peak,
 * event time of the peak, event time of the release, clip time of the release frame, last clip time. With d = null it is the plain two-ramp map.
 * Pure. The release frame lands exactly on `release` whatever the delivery, so the ball leaves the hand the clip shows. */
export function pitchClipTime(u, d, o) {
  if (u < o.kneeU) {
    const f = Math.max(0, u) / o.kneeU, t = d && d.tempo > 0 ? d.tempo : 1;
    return o.start + Math.pow(f, 1 / t) * (o.knee - o.start);   /* tempo > 1 = quicker into the kick; the peak is still met at kneeU */
  }
  if (u < o.release) {
    const span = o.release - o.kneeU, hold = d ? Math.min(Math.max(0, d.pause), PAUSE_MAX_SHARE * span) : 0, v = u - o.kneeU - hold;
    return v <= 0 ? o.knee : o.knee + v * (o.tr - o.knee) / (span - hold);
  }
  return Math.min(o.end, o.tr + (u - o.release));
}

/* #941 part 8: arm slot and trunk lean as a tilt of the trunk on top of the mocap clip (display only). Real pitchers get their arm slot mostly
 * from the side bend of the trunk: an over-the-top man bends away from his arm, a sidearm man stays upright or bends toward it.
 * Angles in rig space (figure faces +z, throwing arm on +x after the clip mirror): z < 0 lowers the throwing shoulder, x > 0 leans forward. */
export const SLOT_TILT = .3;     /* rad of side bend at slot 1 (sidearm, toward the arm) or -1 (straight overhand, away from it): about 17 deg */
export const LEAN_EXTRA = .55;   /* rad of extra forward lean per unit of `lean` above 1 (the keyframe trunk lean at release, PK.lean) */
/* trunkTiltAt(u, d, o) -> { x, z } rad at event time u. o = { kneeU, release, out }: the tilt grows from the leg-lift peak to the release,
 * then fades back to 0 by `out` (where the clip has handed back to the keyframes). d = null -> no tilt. Pure. */
const smooth = f => { const t = Math.min(1, Math.max(0, f)); return t * t * (3 - 2 * t) };
export function trunkTiltAt(u, d, o) {
  if (!d) return { x: 0, z: 0 };
  const e = u <= o.release ? smooth((u - o.kneeU) / (o.release - o.kneeU)) : 1 - smooth((u - o.release) / (o.out - o.release));
  return { x: (d.lean - 1) * LEAN_EXTRA * e, z: -d.slot * SLOT_TILT * e };
}

/* #941 part 10: stride length. The mocap stride is one fixed length; `stride` (about .95 .. 1.1) stretches or shortens it by moving the whole
 * body that many extra metres forward while the stride foot is still in the air (from the leg-lift peak to the plant), then holds it: the foot
 * is planted at a slightly different spot and does not slide while it is down. game.js multiplies the result by the stride leg's clip weight
 * (pmStrideW), so the offset is gone only once that foot has left the ground. Display only. d = null -> 0. Pure. */
export const STRIDE_MAX_M = .1;      /* the largest extra (or missing) stride in metres, whatever the build's travel */
export function strideOffsetAt(u, d, o) {
  if (!d) return 0;
  const m = Math.min(STRIDE_MAX_M, Math.max(-STRIDE_MAX_M, (d.stride - 1) * o.travel));
  return m * smooth((u - o.kneeU) / (o.plant - o.kneeU));
}
