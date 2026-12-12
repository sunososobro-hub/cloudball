/* render/crowd_look.js (#1567, #1564 part 3): per-seat crowd variety. Pure (no three.js, no DOM), so a check can run it.
 * A fan's look (skin tone, shirt pattern, accessory) is a hash of the seat's world position and a fixed park salt: the same park gives the
 * same crowd on every load, and the shuffle of game.js's people list does not matter. No Math.random / Date (rule 16 spirit, rule 11). */
export const CROWD_SKIN = [0xf1c9a5, 0xd9a983, 0xc99572, 0xa8775a, 0x8a5a3c, 0x5e3b27];   /* 6 tones, light to dark */
export const CROWD_PAT = ['plain', 'stripe', 'jersey'];                                    /* shirt pattern ids 0..2 */
export const CROWD_ACC = ['none', 'cap', 'towel', 'sign'];                                 /* accessory ids 0..3 */
export const CROWD_PAT_W = [.6, .2, .2], CROWD_ACC_W = [.6, .18, .12, .1];                  /* shares; each sums to 1 */
export const CROWD_HAIR_SHARE = .3, CROWD_HAIR = [0x1a1a1e, 0x3a2a1c];                     /* head sphere in hair colour (as before, now seeded) */
export const CROWD_PARK_SALT = 1567;
const pick = (w, u) => { let a = 0; for (let i = 0; i < w.length; i++) { a += w[i]; if (u < a) return i; } return w.length - 1; };
export function seatHash(x, z, k) {
  let h = Math.imul(Math.round(x * 20) * 73856093 ^ Math.round(z * 20) * 19349663 ^ (k + CROWD_PARK_SALT) * 83492791, 2654435761);
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296;
}
/* x, z = the fan's world position; returns { skin (hex), hair (hex or 0), pat, acc, accTint (0 = shirt colour, 1 = white) } */
export function fanLook(x, z) {
  const hr = seatHash(x, z, 4) < CROWD_HAIR_SHARE;
  return { skin: CROWD_SKIN[Math.floor(seatHash(x, z, 1) * CROWD_SKIN.length)], hair: hr ? CROWD_HAIR[seatHash(x, z, 5) < .5 ? 0 : 1] : 0,
    pat: pick(CROWD_PAT_W, seatHash(x, z, 2)), acc: pick(CROWD_ACC_W, seatHash(x, z, 3)), accTint: seatHash(x, z, 6) < .5 ? 0 : 1 };
}
