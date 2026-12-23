/* render/outfield.js (#479): what stands behind the outfield wall of a park with no outfield seats (PARKS[id].shape.outfield === 'bank', 台東 only;
 * owner 2026-12-23: no outfield stands and no fans in them there). From the #203 brief of that park: grass and a walkway ring, then the trees and
 * mountains of its backdrop. A grass bank rises from the back of the wall to a flat walkway with a low steel rail and falls away behind it.
 * Pure (no three.js, no DOM): game.js draws bankParts, launch_path.js lands a home run on bankY, tests/outfield_bank.check.mjs runs both.
 * Frame: world, home plate at the origin, CF toward -z; angle a in degrees from CF, + toward first base (like game.js's stands). */
export const BANK = {
  R: [110.4, 111.4, 119, 122, 127],      /* m from home: foot behind the wall (r 110), face top, walkway inner and outer edge, foot of the back slope */
  Y: [0, 1.1, 4.2, 4.2, -.05],           /* height at each of those (the wall is 3 m; the light towers at r 122 stand past HALF + END) */
  HALF: 45.5, END: 4,                    /* full height to HALF deg each side of CF (the wall ends at 45), then down to nothing over END deg */
  STEP: 1,                               /* deg per strip */
  TILE: 7,                               /* m per grass texture tile */
  GRASS: [.25, .72, .25], PATH: 0xb9b0a0,  /* grass tint (linear), walkway concrete */
  RAIL_R: 121.7, RAIL_Y: [.55, 1.05], RAIL_T: .06, POST_DEG: 1.25, RAIL_C: 0xd8dce0,   /* rail bars above the walkway, bar size, post spacing */
  EYE_R: 120.6, EYE_Y: 1.6 };            /* a viewer standing on the walkway (the outfield seat view) */
const D2R = Math.PI / 180;
export const bankEnd = a => Math.max(0, Math.min(1, (BANK.HALF + BANK.END - Math.abs(a)) / BANK.END));
/* ground height behind the wall, r metres from home at a degrees; 0 off the bank */
export function bankY(r, a = 0) {
  const { R, Y } = BANK, k = bankEnd(a);
  if (!(r > R[0] && r < R[4])) return 0;
  let i = 0; while (r > R[i + 1]) i++;
  return Math.max(0, k * (Y[i] + (Y[i + 1] - Y[i]) * (r - R[i]) / (R[i + 1] - R[i])));
}
const pt = (r, a, y) => [Math.sin(a * D2R) * r, y, -Math.cos(a * D2R) * r];
function strips(bands) {                 /* radial bands [i, i + 1] of BANK.R as triangles facing up */
  const pos = [], uv = [], idx = [], A = BANK.HALF + BANK.END, n = Math.round(2 * A / BANK.STEP);
  for (const b of bands) { const o = pos.length / 3;
    for (let s = 0; s <= n; s++) { const a = -A + 2 * A * s / n, k = bankEnd(a);
      for (const j of [b, b + 1]) { const p = pt(BANK.R[j], a, BANK.Y[j] * k); pos.push(...p); uv.push(p[0] / BANK.TILE, p[2] / BANK.TILE); }
      if (s < n) { const q = o + s * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } }
  return { pos, uv, idx };
}
/* { grass, path: { pos, uv, idx }, rail: [{ p: [x, y, z], yaw, s: [w, h, d] }] } (rail = unit boxes, one instanced mesh) */
export function bankParts() {
  const rail = [], { HALF, POST_DEG, RAIL_R, RAIL_Y, RAIL_T, Y } = BANK, n = Math.round(2 * HALF / POST_DEG), w = 2 * RAIL_R * Math.sin(HALF / n * D2R) + RAIL_T / 2;
  for (let i = 0; i <= n; i++) { const a = -HALF + 2 * HALF * i / n, h = RAIL_Y[1];
    rail.push({ p: pt(RAIL_R, a, Y[2] + h / 2), yaw: -a * D2R, s: [RAIL_T, h, RAIL_T] });
    if (i < n) for (const y of RAIL_Y) { const m = a + HALF / n; rail.push({ p: pt(RAIL_R * Math.cos(HALF / n * D2R), m, Y[2] + y), yaw: -m * D2R, s: [w, RAIL_T, RAIL_T] }); } }
  return { grass: strips([0, 1, 3]), path: strips([2]), rail };
}
