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

/* #1621 part 7: bystanders on a throw. The outfielder behind the base a fielder throws to backs the throw up (one rule table, BACKUP: the
 * right fielder behind first, the centre fielder behind second, the left fielder behind third; home (base 4, part 9) is the pitcher's, 7 m behind the plate: BACKUP_BEHIND per base).
 * Display only (rules 10, 12): from his first step (react) he runs toward a point BACKUP_BEHIND_M past the bag on the throw's line, is as
 * far as he gets when the throw arrives (ta), watches the bag BACKUP_HOLD s more, then jogs back to his own spot before the frame ends (tEnd).
 * game.js adds the offset on top of its walk to the next pitch's spot, so nobody's spot at a pickup, throw or cover changes.
 *   backupPlan(spot, from, to, react, ta, tEnd) -> null | plan;  backupAt(plan, u2) -> null | { dx, dz, face: [x, z] }
 *   from: the thrower's stand point, to: the cover's spot ([x, z]); times in seconds since contact */
export const BACKUP = { 1: 'RF', 2: 'CF', 3: 'LF', 4: 'P' };   /* base the throw goes to -> who backs it up (#1621 part 9: base 4 = home, the pitcher) */
export const BACKUP_BEHIND = { 1: 12, 2: 12, 3: 12, 4: 7 };   /* m */
export const BACKUP_BEHIND_M = 12;   /* m past the bag on the throw's line (backups play 10-15 m deep, far enough to field a ball that gets by) */
export const BACKUP_V = 6;           /* m/s top speed: a hard run, below the chase sprint (ball_path.js CH_VMAX 9) */
export const BACKUP_AMP = 25;        /* m: farthest he goes out */
export const BACKUP_HOLD = .5;       /* s he stays set after the throw arrives */
const BK_PEAK = 1.5;                 /* top speed of a smoothstep leg = 1.5 x distance / duration */
const smooth = x => { const k = sat(x); return k * k * (3 - 2 * k) };
/* #1621 part 10: relays. An outfielder's throw back in goes to the cutoff man at second (engine plan.rb: CV.key, CV.base null); the other
 * middle infielder backs that throw up, RELAY_BEHIND m past the cutoff on the throw's line (the side of the bag away from the thrower). */
export const RELAY_BACKUP = { '2B': 'SS', SS: '2B' };   /* cutoff man -> who backs up the throw to him */
export const RELAY_BEHIND = 6;       /* m: a few steps past the cutoff, near enough to field a ball that gets by him */
export const backupKey = (base, cut) => (base ? BACKUP[base] : cut ? RELAY_BACKUP[cut] : null) || null;
export const backupBehind = base => BACKUP_BEHIND[base] ?? RELAY_BEHIND;
export function backupPoint(from, to, behind = BACKUP_BEHIND_M) {
  const dx = to[0] - from[0], dz = to[1] - from[1], d = Math.hypot(dx, dz);
  return d > 1e-6 ? [to[0] + dx / d * behind, to[1] + dz / d * behind] : null;
}
/* Relays: the cutoff man throws the ball on to the pitcher (avoid = [cutoff spot, pitcher]); the backup point is moved off that line, to his own
 * side, until it is RELAY_CLEAR_M away. His spot is on that side too, so his straight run never comes nearer the throw than that. */
export const RELAY_CLEAR_M = 2;      /* m between the backup man and the cutoff man's throw to the pitcher */
export function backupTarget(spot, from, to, behind = BACKUP_BEHIND_M, avoid = null) {
  const B = backupPoint(from, to, behind);
  if (!B || !avoid || !spot) return B;
  const [a, b] = avoid, lx = b[0] - a[0], lz = b[1] - a[1], L = Math.hypot(lx, lz);
  if (!(L > 1e-6)) return B;
  const nx = -lz / L, nz = lx / L, side = (spot[0] - a[0]) * nx + (spot[1] - a[1]) * nz >= 0 ? 1 : -1;
  const sB = ((B[0] - a[0]) * nx + (B[1] - a[1]) * nz) * side, sS = ((spot[0] - a[0]) * nx + (spot[1] - a[1]) * nz) * side;
  if (sS < RELAY_CLEAR_M) return null;   /* he already stands on the throw's line: he stays put */
  const push = Math.max(0, RELAY_CLEAR_M - sB) * side;
  return [B[0] + nx * push, B[1] + nz * push];
}
export function backupPlan(spot, from, to, react, ta, tEnd, behind = BACKUP_BEHIND_M, avoid = null) {
  const B = spot && from && to && ta > react ? backupTarget(spot, from, to, behind, avoid) : null;
  if (!B) return null;
  const bx = B[0] - spot[0], bz = B[1] - spot[1], d = Math.hypot(bx, bz), t2 = ta + BACKUP_HOLD;
  const a = Math.min(d, BACKUP_AMP, BACKUP_V * (ta - react) / BK_PEAK, BACKUP_V * (tEnd - t2) / BK_PEAK);
  if (!(a >= REACT_MIN_M)) return null;
  return { spot, to, ux: bx / d, uz: bz / d, a, d, t0: react, t1: ta, t2, t3: t2 + BK_PEAK * a / BACKUP_V };
}
export function backupAt(P, u2) {
  if (!P || !(u2 > P.t0) || !(u2 < P.t3)) return null;
  const k = P.a * (u2 < P.t1 ? smooth((u2 - P.t0) / (P.t1 - P.t0)) : u2 < P.t2 ? 1 : 1 - smooth((u2 - P.t2) / (P.t3 - P.t2)));
  const x = P.spot[0] + P.ux * k, z = P.spot[1] + P.uz * k;
  return { dx: P.ux * k, dz: P.uz * k, face: [P.to[0] - x, P.to[1] - z] };
}
