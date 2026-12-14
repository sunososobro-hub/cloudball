/* #1678 part 9 (kit as real shapes): the belt buckle. A pure layout, no three.js, no randomness (checked by tests/belt_buckle.check.mjs).
 * The belt was a plain dark band with loops: a baseball belt has a buckle at the front. beltBuckle(pts): pts = flat [x, y, z, ...] of the belt
 * band's vertices (bind-pose model space, metres, y up, +z = the figure's front) -> [{ x, y, z, w, h, d }] boxes (centre, size; no yaw: the
 * buckle sits on the front line, +z out): the frame plate, then the centre bar (the prong) a little proud of it; [] when there is no belt.
 * players.js merges them into one geometry on the pelvis bone in a pale metal material. The plate's inner face clears every belt vertex
 * in the front window by BUCKLE.gap, so it never sinks into the belt. */
import { beltRing } from './belt_loops.js';
export const BUCKLE = {
  win: .16,       /* half width of the window across x around the front line whose belt vertices set the plate's radius (m) */
  w: .042,        /* plate width across the belt (m) */
  over: .004,     /* the plate runs this far past the belt's top and bottom edge (m) */
  d: .005,        /* plate thickness (m) */
  gap: .0015,     /* clearance between the belt surface and the plate's inner face (m) */
  barW: .006,     /* centre bar width (m) */
  barD: .0035,    /* centre bar thickness: how far it stands off the plate (m) */
  barOver: .0015, /* the bar is this much shorter than the plate on each side (m) */
  minPts: 24,     /* fewer belt vertices than this -> no buckle (no belt in this pack) */
};
export function beltBuckle(pts) {
  const R = beltRing(pts); if (!R || ((pts.length / 3) | 0) < BUCKLE.minPts) return [];
  const n = (pts.length / 3) | 0; let zf = -Infinity;
  for (let i = 0; i < n; i++) if (pts[i * 3 + 2] > R.cz && Math.abs(pts[i * 3] - R.cx) <= BUCKLE.win) zf = Math.max(zf, pts[i * 3 + 2]);
  if (!Number.isFinite(zf)) return [];
  const h = R.y1 - R.y0 + 2 * BUCKLE.over, y = (R.y0 + R.y1) / 2, zp = zf + BUCKLE.gap + BUCKLE.d / 2;
  return [
    { x: R.cx, y, z: zp, w: BUCKLE.w, h, d: BUCKLE.d },
    { x: R.cx, y, z: zp + BUCKLE.d / 2 + BUCKLE.barD / 2, w: BUCKLE.barW, h: h - 2 * BUCKLE.barOver, d: BUCKLE.barD },
  ];
}
