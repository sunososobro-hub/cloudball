/* #1421 part 17 (B, gear): belt loops on the kit belt. A pure layout, no three.js, no randomness: from the belt vertices of one build
 * (bind-pose model space, metres, y up, +z = the figure's front) it says where each loop sits and how it faces. players.js puts a small
 * pants-coloured box at each spot on the pelvis bone (per build, like the other gear), so the belt reads as a belt through loops on the pants.
 * beltLoops(pts): pts = flat [x, y, z, ...] of the belt band's vertices -> [{ x, y, z, ry, w, h, d }] (centre, yaw so the box's +z faces out,
 * width / height / depth), or [] when there is no belt. Each loop's inner face clears every belt vertex in its angular window by LOOP.gap. */
export const LOOP = {
  /* Angles around the waist from the front (+z) toward +x, radians: either side of the fly, over the hips, behind the hips, centre back */
  angles: [.38, -.38, 1.31, -1.31, 2.27, -2.27, Math.PI],
  win: .22,      /* half width of the angular window whose belt vertices set a loop's radius (rad) */
  w: .012,       /* loop width across the belt (m) */
  d: .004,       /* loop thickness (m) */
  over: .005,    /* the loop runs this far past the belt's top and bottom edge (sewn onto the pants) */
  gap: .0015,    /* clearance between the belt surface and the loop's inner face */
  minPts: 24,    /* fewer belt vertices than this -> no loops (no belt in this pack) */
};
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export function beltRing(pts) {
  const n = (pts.length / 3) | 0; if (n < LOOP.minPts) return null;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, y0, y1 };
}
export function beltLoops(pts) {
  const R = beltRing(pts); if (!R) return [];
  const n = (pts.length / 3) | 0, out = [];
  for (const a of LOOP.angles) {
    let r = 0;
    for (let i = 0; i < n; i++) {
      const dx = pts[i * 3] - R.cx, dz = pts[i * 3 + 2] - R.cz;
      if (Math.abs(wrap(Math.atan2(dx, dz) - a)) <= LOOP.win) r = Math.max(r, Math.hypot(dx, dz));
    }
    if (!r) continue;
    const rc = r + LOOP.gap + LOOP.d / 2;
    out.push({ x: R.cx + rc * Math.sin(a), y: (R.y0 + R.y1) / 2, z: R.cz + rc * Math.cos(a), ry: a, w: LOOP.w, h: R.y1 - R.y0 + 2 * LOOP.over, d: LOOP.d });
  }
  return out;
}
