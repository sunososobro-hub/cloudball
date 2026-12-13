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

/* #1674 part 2 (owner 12-13: every fan in the same shirt): a fan's team and shirt colour are a hash of the seat, never Math.random.
 * side = the stand's side (0 away, 1 home, 2 mixed: outfield); away / home = tonight's two team colours (sRGB hex). The stand's own team fills
 * CROWD_OWN_SHARE of its seats, a mixed stand is home-heavy (CROWD_HOME_MIX); CROWD_TEAM_SHIRT of fans wear their team's colour, the rest an everyday
 * colour from CROWD_EVERYDAY; each shirt is shaded by CROWD_SHADE_MIN .. + CROWD_SHADE_SPAN. Returns { team (0 away, 1 home), hex }. */
export const CROWD_OWN_SHARE = .85, CROWD_HOME_MIX = .6, CROWD_TEAM_SHIRT = .6, CROWD_SHADE_MIN = .7, CROWD_SHADE_SPAN = .35;
export const CROWD_EVERYDAY = [0xf2f2f2, 0x2b2b2e, 0x8d929a, 0x1f3a5f, 0x3d5a80, 0xb23a3a, 0x2f6b4a, 0xd8c9a3, 0xe0b030, 0x5a4a8a];
const shade = (hex, k) => { const c = s => Math.min(255, Math.round(((hex >> s) & 255) * k)); return (c(16) << 16) | (c(8) << 8) | c(0); };
export function fanShirt(x, z, side, away, home) {
  const own = seatHash(x, z, 7) < CROWD_OWN_SHARE, team = side === 2 ? (seatHash(x, z, 7) < CROWD_HOME_MIX ? 1 : 0) : (own ? side : 1 - side);
  const base = seatHash(x, z, 8) < CROWD_TEAM_SHIRT ? (team ? home : away) : CROWD_EVERYDAY[Math.floor(seatHash(x, z, 9) * CROWD_EVERYDAY.length)];
  return { team, hex: shade(base, CROWD_SHADE_MIN + seatHash(x, z, 10) * CROWD_SHADE_SPAN) };
}
