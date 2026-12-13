/* #941 part 1: a batting stance per player (display only, rule 10; pure, no three.js, no DOM; same id + hand = same stance, rule 11 spirit).
 * Six stance variants (open / closed / crouched / upright / high-hands / low-hands) are offsets added to the stance and load keyframes
 * BK of game.js (they fade out by themselves as the swing blends toward contact), plus a pre-swing waggle of the bat (WAGGLE_*) that
 * stops when the load starts. The id picks the variant and a small personal spread (SPREAD) so two men on one variant still differ.
 * Keys are BK keys: yaw, lean, hx hy hz (hands), bx by bz (bat direction), stride, back (rear leg), head.
 * Check: tests/stance.check.mjs. */
export const STANCE_VARIANTS = [
  { name: 'open',     d: { yaw: -.35, lean: -.03, hx: -.03, bx: -.12, stride: .05, head: .25 } },
  { name: 'closed',   d: { yaw: .3, lean: .03, hx: .03, bx: .1, stride: -.04, head: -.2 } },
  { name: 'crouched', d: { lean: .16, hy: -.12, by: -.12, stride: .1, back: -.06, head: .12 } },
  { name: 'upright',  d: { lean: -.1, hy: .06, by: .08, stride: -.05, back: .05 } },
  { name: 'high',     d: { hy: .16, hx: -.04, by: .18, bz: -.06, lean: -.03 } },
  { name: 'low',      d: { hy: -.14, hz: .04, by: -.2, bx: -.1, bz: .1, lean: .04 } },
];
export const SPREAD = .035;            /* largest personal offset (BK units, radians for angles) added on top of a variant, per key */
export const WAGGLE_AMP = [.04, .11];  /* bat-direction swing of the waggle, min..max by id */
export const WAGGLE_HZ = [1.6, 3.2];   /* waggles per second, min..max by id */
export const KEYS = ['yaw', 'lean', 'hx', 'hy', 'hz', 'bx', 'by', 'bz', 'stride', 'back', 'head'];

/* FNV-1a over the id text, then one avalanche round: 32-bit, stable across engines */
export function hashId(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; h = Math.imul(h, 3266489917); h ^= h >>> 16;
  return h >>> 0;
}
const unit = (h, salt) => hashId(h + ':' + salt) / 4294967296;   /* 0..1 */

/* A player's stable key: his id, else name + number (league rows from the friendly games carry no id) */
export const playerKey = p => p ? String(p.id !== undefined ? p.id : (p.name || '') + '#' + (p.num === undefined ? '' : p.num)) : '';

/* stanceFor(key, hand) -> { variant, name, d: {BK key: offset}, waggle: {amp, hz, ph} }. Pure: the same (key, hand) always returns equal values. */
export function stanceFor(key, hand) {
  const k = String(key) + '|' + (hand === 'L' ? 'L' : 'R');
  const vi = hashId(k) % STANCE_VARIANTS.length, V = STANCE_VARIANTS[vi], d = {};
  for (const n of KEYS) d[n] = (V.d[n] || 0) + (unit(k, n) * 2 - 1) * SPREAD;
  return {
    variant: vi, name: V.name, d,
    waggle: { amp: WAGGLE_AMP[0] + unit(k, 'wa') * (WAGGLE_AMP[1] - WAGGLE_AMP[0]), hz: WAGGLE_HZ[0] + unit(k, 'wf') * (WAGGLE_HZ[1] - WAGGLE_HZ[0]), ph: unit(k, 'wp') * Math.PI * 2 },
  };
}

/* waggle offset of the bat direction at time u (s, relative to the pitch arrival); w = 1 in the stance, 0 once the load has begun */
export const waggleAt = (g, u, w) => w > 0 ? g.amp * Math.sin(u * g.hz * 2 * Math.PI + g.ph) * w : 0;
