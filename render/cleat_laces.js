/* #1678 part 8 (kit as real shapes): the cleat's lace line. A pure layout, no three.js, no randomness (checked by tests/cleat_laces.check.mjs).
 * The shoe upper was one smooth dark shell with a pale sole band: from the plate camera a cleat with no laces reads as a slipper.
 * cleatLaces(tris): tris = flat [x, y, z] x 3 per triangle of ONE shoe's upper (bind-pose model space, metres, y up, +z = toe) ->
 * [{ x, y, z, rx, w, h, d }]: one thin lace bar per eyelet row across the instep, centre, pitch about x (the bar follows the instep slope),
 * width across the foot / thickness / length along the foot; [] when there is no shoe. players.js merges the bars of one foot into one
 * geometry on that foot's bone, in the sole's pale rubber colour, so the shoe reads as a laced cleat. Each bar's underside clears the
 * upper's top surface under it by LACE.gap, so the laces never sink into the shoe. */
export const LACE = {
  rows: 5,          /* lace bars (eyelet rows) */
  from: .27,        /* first bar, fraction of the shoe length back from the toe (behind the toe joint, ~.21, so the toe bend never moves it) */
  to: .54,          /* last bar, same measure (just in front of the tongue and collar) */
  w: .03,           /* bar width across the foot (m): the lace span between the eyelet rows */
  h: .003,          /* bar thickness (m) */
  d: .006,          /* bar length along the foot (m): a flat lace, about 6 mm wide */
  gap: .001,        /* clearance between the upper and the bar's underside (m) */
  slopeDz: .012,    /* half span along z used to measure the instep slope at a bar (m) */
  minTris: 40,      /* fewer upper triangles than this -> no laces (no shoe in this pack) */
};
/* Height of the upper's top surface over (x, z): the highest triangle whose footprint in the x-z plane holds the point; -Infinity off the shoe */
export function topAt(tris, x, z) {
  let top = -Infinity;
  for (let t = 0; t + 8 < tris.length; t += 9) {
    const ax = tris[t], az = tris[t + 2], bx = tris[t + 3], bz = tris[t + 5], cx = tris[t + 6], cz = tris[t + 8];
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    top = Math.max(top, u * tris[t + 1] + v * tris[t + 4] + w * tris[t + 7]);
  }
  return top;
}
/* Middle of the shoe across x at length z (the instep centre line follows a toed-out last), from the triangle corners near z */
function midX(tris, z, hd) {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i + 2 < tris.length; i += 3) if (Math.abs(tris[i + 2] - z) <= hd) { x0 = Math.min(x0, tris[i]); x1 = Math.max(x1, tris[i]) }
  return x0 <= x1 ? (x0 + x1) / 2 : NaN;
}
/* Lowest centre height for a bar at (cx, z) pitched by rx whose tilted underside clears the surface by `gap` (SAMPLES x SAMPLES grid over
 * the footprint: across x, and along the bar's own length, which runs down the instep); -Infinity when no part of it is over the shoe */
const SAMPLES = 9;
export function seatY(tris, cx, z, rx, w, h, d, gap) {
  const c = Math.cos(rx), s = Math.sin(rx); let y = -Infinity;
  for (let a = 0; a < SAMPLES; a++) for (let q = 0; q < SAMPLES; q++) {
    const x = cx - w / 2 + w * a / (SAMPLES - 1), al = -d / 2 + d * q / (SAMPLES - 1), top = topAt(tris, x, z + al * c);
    if (Number.isFinite(top)) y = Math.max(y, top + al * s + h / 2 / c + gap);
  }
  return y;
}
export function cleatLaces(tris) {
  const n = (tris.length / 9) | 0; if (n < LACE.minTris) return [];
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n * 3; i++) { z0 = Math.min(z0, tris[i * 3 + 2]); z1 = Math.max(z1, tris[i * 3 + 2]) }
  const len = z1 - z0, out = []; if (!(len > 0)) return [];
  for (let r = 0; r < LACE.rows; r++) {
    const f = LACE.from + (LACE.to - LACE.from) * r / (LACE.rows - 1), z = z1 - len * f, cx = midX(tris, z, LACE.d);
    if (!Number.isFinite(cx)) continue;
    const ya = topAt(tris, cx, z + LACE.slopeDz), yb = topAt(tris, cx, z - LACE.slopeDz);
    /* Pitch: positive rx turns +z (the toe) downward, the way the instep falls toward the toe */
    const rx = Number.isFinite(ya) && Number.isFinite(yb) ? Math.atan2(yb - ya, 2 * LACE.slopeDz) : 0;
    const y = seatY(tris, cx, z, rx, LACE.w, LACE.h, LACE.d, LACE.gap);
    if (!Number.isFinite(y)) continue;
    out.push({ x: cx, y, z, rx, w: LACE.w, h: LACE.h, d: LACE.d });
  }
  return out;
}
