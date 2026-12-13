/* #941 part 11: a look per player inside the uniform (display only, rule 10; pure, no three.js, no DOM; same key + build = same look, rule 11 spirit).
 * The owner's reference (#941 comment): men are told apart by hair, skin, build, sleeves, cap and small accessories, not only by motion.
 * `lookFor(key, body)` returns plain numbers / indices a renderer maps onto the shared rig (nothing here touches game.js yet):
 *   hair: index into HAIR_STYLES and a colour from HAIR_COLORS; skin: a tone from SKIN_TONES (hex);
 *   width / height: body scale multipliers (build moves the width, the id adds a small spread);
 *   sleeve: 0 short, 1 three-quarter, 2 long; sock / band: colour indices into ACCENTS (-1 = none for the band).
 * Check: tests/look.check.mjs. */
import { hashId, playerKey } from './stance.js';

export { playerKey };
export const HAIR_STYLES = ['short', 'buzz', 'side-part', 'long-tail', 'curly', 'bald'];
export const HAIR_COLORS = [0x1a1410, 0x2b1d14, 0x4a3022, 0x6b4a2a, 0x8a6b3a, 0x777777];
export const SKIN_TONES = [0xf1c9a5, 0xe0ac84, 0xc99572, 0xa87450, 0x8a5a3b, 0x6b4328];
export const ACCENTS = [0xffffff, 0x111111, 0xd22b2b, 0x2b57d2, 0xf2c200, 0x2ba84a];
export const SLEEVES = 3;
export const BAND_RATE = .35;          /* share of men wearing a wristband */
export const BALD_RATE = .06;          /* share of men with no hair (the 'bald' style is drawn only here, never by the plain pick) */
export const WIDTH_BASE = 1;           /* shoulder / hip width multiplier of an average build */
export const BODY_WIDTH = { slim: -.07, power: .06, heavy: .14 };   /* per unit of body weight (0..1): change of width */
export const HEIGHT_PER_M = 1;         /* height multiplier change per metre away from HT_MID (taller = bigger model) */
export const HT_MID = 1.82;            /* middle of CREATE.htRange (m) */
export const SPREAD = .03;             /* largest personal change of width / height from the id (share) */
export const LIMITS = { width: [.88, 1.2], height: [.93, 1.08] };
const unit = (k, salt) => hashId(k + ':' + salt) / 4294967296;
const pick = (k, salt, n) => Math.min(n - 1, Math.floor(unit(k, salt) * n));
const clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
const num = v => Number.isFinite(+v) ? +v : 0;

/* lookFor(key, body, ht) -> { hair, hairColor, skin, width, height, sleeve, sock, band }. body: { slim, power, heavy } weights 0..1
 * (missing = 0), ht in metres (missing = HT_MID). Pure: the same arguments always return equal values. */
export function lookFor(key, body, ht) {
  const k = String(key), b = body || {}, h = Number.isFinite(+ht) && +ht > 0 ? +ht : HT_MID;
  let w = WIDTH_BASE;
  for (const n of Object.keys(BODY_WIDTH)) w += BODY_WIDTH[n] * Math.min(1, Math.max(0, num(b[n])));
  const bald = unit(k, 'bald') < BALD_RATE;
  return {
    hair: bald ? HAIR_STYLES.indexOf('bald') : pick(k, 'hair', HAIR_STYLES.length - 1),
    hairColor: HAIR_COLORS[pick(k, 'hc', HAIR_COLORS.length)],
    skin: SKIN_TONES[pick(k, 'skin', SKIN_TONES.length)],
    width: clamp(w + (unit(k, 'w') * 2 - 1) * SPREAD, LIMITS.width),
    height: clamp(1 + (h - HT_MID) * HEIGHT_PER_M + (unit(k, 'h') * 2 - 1) * SPREAD, LIMITS.height),
    sleeve: pick(k, 'sleeve', SLEEVES),
    sock: pick(k, 'sock', ACCENTS.length),
    band: unit(k, 'band') < BAND_RATE ? pick(k, 'bandc', ACCENTS.length) : -1,
  };
}
