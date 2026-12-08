/* #1421 part 15 (A, cloth folds): a pure fold height field for the jersey and pants, in the body's bind-pose model space (metres, y up,
 * the pack's joint points J from players.b64.txt). It says where cloth bunches on a ballplayer and how deep (a few millimetres): rings over
 * the knee and at the pant break, the jersey blousing over the belt, drape lines running down from the armpit, and rings along the sleeve.
 * No three.js, no randomness: the same point always gives the same height. A later part feeds it into the kit materials as a bump on the
 * normal (TSL, dFdx/dFdy of this height), so the folds move with the skinned body and need no UVs (the default pack has none).
 * foldHeight(x, y, z, kind, J): kind 'pants' or 'jersey'; anything else -> 0. Bands are 0 outside their envelope, so skin and the cap never get any. */
export const FOLD = {
  knee: { up: .02, half: .09, wave: .034, twist: 1.1, amp: .003, h2: 1.3, lr: 2.1, deep: .35, face: 1.571 },  /* pants: rings over the knee (centre = knee joint y + up) */
  brk: { y: .34, half: .05, wave: .028, twist: 1.6, amp: .002, h2: 1.1, lr: 1.4, deep: .5, face: 1.571 },    /* pants: small break where the pant meets the sock */
  waist: { from: .11, to: .23, n: 9, skew: 14, amp: .005 },                    /* jersey: vertical bunching above the belt (pelvis joint y + from..to) */
  pit: { below: .26, above: .04, inner: .07, wave: .045, slope: .7, amp: .004 },  /* jersey: diagonal drape lines from the armpit down the side */
  sleeve: { from: .06, to: .9, wave: .03, amp: .003 },                         /* jersey: rings along the sleeve, fraction of shoulder -> elbow */
};
/* #1421 part 18: amps doubled from the part-15 values (knee .003, brk .002, waist .0025, pit .002, sleeve .0015) after viewer shots
 * (render/tools/fold_shot.py, render/shots/folds_p18_*.jpg): at x1 the bump moved 1028 / 1461 px of a 640 x 480 front / side frame and read as
 * nothing; at x2 4106 / 3197 px, armpit drape and sleeve rings visible up close, no ringing. Broadcast distance: 0 px either way (FOLD_FADE).
 * #1421 part 20: the pants never drew their folds before part 20 (shared jersey program), so the x2 pants amps were never seen. Seen, they read as
 * black and white stripes (render/shots/folds_p20_knee.jpg: peak slope 2 pi amp / wave = 1.1 knee, .9 break). Back to the part-15 values
 * (slope .55 / .45, near the sleeve's .63 and the drape's .56), so pants and jersey folds read alike. */
/* #1421 part 21: part 20's first real look showed the pant rings as very regular, evenly deep parallel rings. Each band now also gets
 * - h2: a second harmonic around the leg (sin 2a), so a ring wanders up and down instead of lying flat;
 * - lr: a phase offset on the right leg, so the two legs never fold in step;
 * - deep, face: depth varies around the leg, 1 at angle `face` (rad, atan2(dz, dx) about the knee; pi/2 = front, same on both legs) down to 1 - deep at the back.
 * Depth only shrinks (factor in [1 - deep, 1]), so FOLD_MAX still holds. */
const ring = (B, d, a, tw, right) => B.amp * bump(d, B.half) * (1 - B.deep * (1 - Math.cos(a - B.face)) / 2)
  * Math.sin(d / B.wave * 2 * Math.PI + B.twist * tw + B.h2 * Math.sin(2 * a) + (right ? B.lr : 0));
/* Smooth bump: 1 at d = 0, 0 at |d| >= half, flat at both ends (no seam in the normal where a band stops) */
export const bump = (d, half) => { const u = d / half; return u * u >= 1 ? 0 : (1 - u * u) ** 2 };
const knee = (x, y, z, J) => { const s = x < 0 ? 'L' : 'R', k = J['kn' + s]; return { kx: k[0], ky: k[1], kz: k[2] } };
function pantsH(x, y, z, J) {
  const { kx, ky, kz } = knee(x, y, z, J), a = Math.atan2(z - kz, x - kx), K = FOLD.knee, B = FOLD.brk;
  const right = x >= 0;   /* same side test as knee(): x < 0 = L */
  return ring(K, y - (ky + K.up), a, Math.sin(a), right) + ring(B, y - B.y, a, Math.cos(a), right);
}
function jerseyH(x, y, z, J) {
  const W = FOLD.waist, P = FOLD.pit, S = FOLD.sleeve, pel = J.pelvis, s = x < 0 ? 'L' : 'R', sh = J['sh' + s], el = J['el' + s];
  /* Waist: around the torso axis, folds every 2pi/n, slightly slanted with height; envelope strongest just above the belt */
  const y0 = pel[1] + W.from, y1 = pel[1] + W.to, mid = (y0 + y1) / 2, half = (y1 - y0) / 2;
  const a = Math.atan2(z - pel[2], x - pel[0]), wenv = bump(y - mid, half) * (1 - .5 * Math.min(1, Math.max(0, (y - y0) / (y1 - y0))));
  let h = W.amp * wenv * Math.sin(W.n * a + W.skew * (y - y0));
  /* Sleeve: past the shoulder joint along the upper arm, rings across the arm */
  const ax = el[0] - sh[0], ay = el[1] - sh[1], az = el[2] - sh[2], L2 = ax * ax + ay * ay + az * az;
  const t = ((x - sh[0]) * ax + (y - sh[1]) * ay + (z - sh[2]) * az) / L2;
  const onArm = Math.abs(x) > Math.abs(sh[0]);
  if (onArm) { const tm = (S.from + S.to) / 2; h += S.amp * bump(t - tm, (S.to - S.from) / 2) * Math.sin(t * Math.sqrt(L2) / S.wave * 2 * Math.PI) }
  else {
    /* Armpit drape: on the torso side under the shoulder, lines falling toward the centre (slope), fading inward */
    const ym = sh[1] - (P.below - P.above) / 2, ih = (P.below + P.above) / 2, side = bump(Math.abs(sh[0]) - Math.abs(x), Math.abs(sh[0]) - P.inner);
    h += P.amp * bump(y - ym, ih) * side * Math.sin((y + P.slope * Math.abs(x)) / P.wave * 2 * Math.PI);
  }
  return h;
}
export function foldHeight(x, y, z, kind, J) { return kind === 'pants' ? pantsH(x, y, z, J) : kind === 'jersey' ? jerseyH(x, y, z, J) : 0 }
/* Largest |height| any point can get, per kind (bands that can overlap add up) */
export const FOLD_MAX = { pants: FOLD.knee.amp + FOLD.brk.amp, jersey: FOLD.waist.amp + Math.max(FOLD.pit.amp, FOLD.sleeve.amp) };
