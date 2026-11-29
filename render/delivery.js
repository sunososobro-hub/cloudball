/* #941 part 2: a pitching delivery per player (display only, rule 10; pure, no three.js, no DOM; same key + hand = same delivery, rule 11 spirit).
 * Six delivery variants (leg kick height, arm slot, pause at the top, tempo, stride and trunk lean) as small factors the pitch frame can apply
 * to its keyframes (PK in game.js: l0 leg lift, a1 arm circle, lean, yaw) and to the clip's time warp. This part is the pure function and its
 * check only; game.js does not read it yet (left: apply `kick` to PK.l0, `slot` to the a1 tilt, `pause` to the PM_KNEE hold, `tempo` to pmTime).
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
