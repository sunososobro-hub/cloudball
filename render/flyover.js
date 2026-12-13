/* render/flyover.js: opening camera flyover before the first pitch (#1601). Pure data, no three.js, no DOM (plain Node check: tests/flyover.check.mjs).
 * Starts high over the outfield looking in at the park, pushes in, and blends into the normal home-plate broadcast shot (k reaches 1 = the normal
 * camera, untouched). Render only: it moves the camera and nothing else; the game clock, events and state never see it. */
export const FLY_S = 4;                       /* total length, seconds (the brief says 3 to 5) */
export const FLY_FROM = [26, 20, -78];        /* start: over the outfield wall, looking in */
export const FLY_AIM = [0, 4, -8];            /* start aim: the infield */
export const FLY_FOV = 58;
const ease = x => x * x * x * (x * (x * 6 - 15) + 10);  /* smootherstep: zero speed at both ends */
/* t = seconds since the flyover began (the caller adds clamped frame deltas, so it is frame-rate independent).
 * k: 0 = flyover pose, 1 = the normal camera. Past FLY_S k is 1 and done is true. */
export function flyBlend(t) {
  const u = Math.min(1, Math.max(0, (t || 0) / FLY_S)), k = ease(u);
  return { k, done: u >= 1, from: { x: FLY_FROM[0], y: FLY_FROM[1], z: FLY_FROM[2], tx: FLY_AIM[0], ty: FLY_AIM[1], tz: FLY_AIM[2], fov: FLY_FOV } };
}
/* Off switches, decided once at entry: reduced motion, automation (headless tests and screenshots), ?fly=0, a deep link or highlight entry. */
export function flyWanted({ reduced, webdriver, query, deepLink }) {
  return !(reduced || webdriver || query === '0' || deepLink);
}
