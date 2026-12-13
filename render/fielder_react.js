/* #1621 part 2: the fielders who do not make the play move with the ball (one rule table). Pure: no three.js, no DOM, no clock (tests/fielder_react.check.mjs).
 * Display only (rules 10, 12): nobody's spot at a pickup, throw or cover changes; the man is back on his own spot by catchT, so every later
 * pose (throw, return walk) starts where it did before.
 *   reactAt(key, spot, land, u2, react, catchT) -> null (stand still) | { dx, dz, face: [x, z] }
 * One rule per group (REACT): infielders take a step or two toward the ball's side, outfielders drift toward it (move to back up or to cut
 * it off); each is a hump out and back (sine), as far as REACT[group].amp but never faster than REACT[group].v, ending on his spot at catchT.
 * The ball's side is the bearing from his spot to the engine's land point, so nobody leans away from the ball. */
export const REACT = {
  IF: { amp: 1.4, v: 3.2, far: 45 },   /* 1B 2B SS 3B: m out at most, m/s, ball landing farther than this (m) from him: he stays */
  OF: { amp: 3.0, v: 4.5, far: 70 },   /* LF CF RF */
};
export const REACT_GROUP = { '1B': 'IF', '2B': 'IF', SS: 'IF', '3B': 'IF', LF: 'OF', CF: 'OF', RF: 'OF' };   /* P and C have their own plays */
export const REACT_MIN_M = .25;        /* a hump smaller than this is no step: he stands */
export const REACT_NEAR_M = 4;         /* ball landing closer than this to his spot: no lean (it is his ball or he is in the way) */
const sat = x => x < 0 ? 0 : x > 1 ? 1 : x;

/* peak distance (m) of the hump for this fielder and this ball; 0 = stands */
export function reactAmp(key, spot, land, react, catchT) {
  const g = REACT[REACT_GROUP[key]];
  if (!g || !spot || !land || !(catchT > react)) return 0;
  const d = Math.hypot(land[0] - spot[0], land[1] - spot[1]);
  if (d < REACT_NEAR_M || d > g.far) return 0;
  /* out and back inside (catchT - react): the sine's top speed is amp * PI / (catchT - react), kept <= v */
  const a = Math.min(g.amp, g.v * (catchT - react) / Math.PI);
  return a < REACT_MIN_M ? 0 : a;
}
export function reactAt(key, spot, land, u2, react, catchT) {
  const a = reactAmp(key, spot, land, react, catchT);
  if (!(a > 0) || !(u2 > react) || !(u2 < catchT)) return null;
  const bx = land[0] - spot[0], bz = land[1] - spot[1], d = Math.hypot(bx, bz);
  const k = Math.sin(Math.PI * sat((u2 - react) / (catchT - react))) * a;
  return { dx: bx / d * k, dz: bz / d * k, face: [bx, bz] };
}
