/* Pitch-shot light balance (#1457 part 6, item c: "a lit and a shaded side on bodies"). Pure: no three.js, no DOM, no clock.
 * render/game.js loads it by dynamic import and, while the key shadow is fitted to the pitch shot (keyfit.js 'pitch' mode), multiplies the
 * fill, hemisphere and far-side tower-spot intensities of the park sky by the factors below; the key itself is never changed. The light model is the one
 * three.js uses for these lights (Lambert cosine; hemisphere = sky / ground mix by normal.y; spot cone smoothstep, decay 0), evaluated on the two
 * vertical sides of a body at the plate: the side that faces the key (lit) and the opposite one (shaded). The sky presets put that ratio at
 * 2.7 : 1 (morning) to about 2 : 1 at night once the six towers are counted, which on a phone reads as one mid tone. The pitch shot wants at
 * least PITCH_RATIO : 1 (two stops, a common key-to-fill ratio for a lit-and-shaded face). Visual only: no event timing, no pose (rules 10, 12). */
export const PITCH_RATIO = 4;                       /* lit : shaded on a body side at the plate, wanted on the pitch shot */
export const PITCH_SHADOW_I = .85;                  /* key shadow intensity on the pitch shot (park default .7, game.js KEY_SHADOW_I) */
export const MIN_SCALE = .35;                       /* no source drops below this share: the shaded side keeps its detail */
export const BODY_AT = [0, 1, 0];                   /* a body at the plate, chest height */
const KEY_DIR = [-45, 85, 35], FILL_DIR = [60, 55, -110];
const TOWER_ANGLE = .6, TOWER_PENUMBRA = 1;         /* as game.js */
const nz = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lum = h => { const L = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; return .2126 * L((h >> 16 & 255) / 255) + .7152 * L((h >> 8 & 255) / 255) + .0722 * L((h & 255) / 255); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const K = nz(KEY_DIR), F = nz(FILL_DIR), LIT = nz([K[0], 0, K[2]]), SHADE = LIT.map(x => -x);
/* Irradiance (luminance, before the x PI three.js applies to all of them alike) on a side with normal n, per source group. towers: [{pos, aim}] */
function sides(S, towers) {
  const hemi = S.hemi * .5 * (lum(S.hemiC) + lum(S.ground)), out = {};
  for (const [name, n] of [['lit', LIT], ['shaded', SHADE]]) {
    const key = Math.max(0, dot(n, K)) * S.key * lum(S.keyC), fill = Math.max(0, dot(n, F)) * S.fill * lum(S.fillC);
    let tower = 0, far = 0;
    for (const t of towers || []) {
      const l = nz([t.pos[0] - BODY_AT[0], t.pos[1] - BODY_AT[1], t.pos[2] - BODY_AT[2]]), ax = nz([t.aim[0] - t.pos[0], t.aim[1] - t.pos[1], t.aim[2] - t.pos[2]]);
      const cone = smooth(Math.cos(TOWER_ANGLE), Math.cos(TOWER_ANGLE * (1 - TOWER_PENUMBRA)), -dot(l, ax));
      const e = Math.max(0, dot(n, l)) * cone * (S.tower || 0);
      if (dot(SHADE, l) > dot(LIT, l)) far += e; else tower += e;
    }
    out[name] = { key, fill, hemi, tower, far };
  }
  return out;
}
/* Which towers are on the far side (their light reaches the shaded side of a body at the plate more than the lit side). Same order as towers. */
export function farTowers(towers) { return (towers || []).map(t => { const l = nz([t.pos[0] - BODY_AT[0], t.pos[1] - BODY_AT[1], t.pos[2] - BODY_AT[2]]); return dot(SHADE, l) > dot(LIT, l); }); }
const total = (s, m) => s.key + s.tower + s.fill * m.fill + s.hemi * m.hemi + s.far * m.far;
/* lit : shaded with the multipliers m ({fill, hemi, far}, 1 = the park as it is). Towers on the key side stay whole (at night they are part of
 * the key); `far` scales the towers on the other side, whose light lands on the shaded side. */
export function sideRatio(S, towers, m = { fill: 1, hemi: 1, far: 1 }) { const s = sides(S, towers); return total(s.lit, m) / total(s.shaded, m); }
/* the lit side's irradiance with m over the park as it is (how much of the picture's brightness the pitch-shot balance keeps) */
export function litKept(S, towers, m) { const s = sides(S, towers); return total(s.lit, m) / total(s.lit, { fill: 1, hemi: 1, far: 1 }); }
/* The multipliers for the pitch shot: one common factor on fill, hemisphere and the far towers (the key and the key-side towers stay at full), the largest
 * that reaches PITCH_RATIO, never below MIN_SCALE. A sky already at the ratio gets 1 (unchanged). shadow = the key shadow intensity to use. */
export function pitchLight(S, towers) {
  const one = { fill: 1, hemi: 1, far: 1, shadow: PITCH_SHADOW_I };
  if (!S || !(S.key > 0) || sideRatio(S, towers) >= PITCH_RATIO) return one;
  let lo = MIN_SCALE, hi = 1;
  if (sideRatio(S, towers, { fill: lo, hemi: lo, far: lo }) < PITCH_RATIO) hi = lo;
  else for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (sideRatio(S, towers, { fill: mid, hemi: mid, far: mid }) >= PITCH_RATIO) lo = mid; else hi = mid; }
  const k = Math.round(Math.max(MIN_SCALE, Math.min(lo, hi)) * 1000) / 1000;
  return { fill: k, hemi: k, far: k, shadow: PITCH_SHADOW_I };
}
