/* render/mound_lite.js: the cheap regulation mound for the tiers that do not draw render/props/mound.js (#1670 part 4).
 * Pure data, no three.js, no DOM: `liteMound()` samples mound_shape.js regMoundY on a coarse grid; game.js turns it into one Lambert mesh
 * named 'old:mound' (props/mound.js hides it while max draws its own mound). Same height function as everything that stands on it
 * (stand.js), so on every tier the feet touch the clay and nobody floats. Display only (rules 10, 12). Colour = the painted clay of field_tex.js. */
import { MOUND_REG, regMoundY } from './mound_shape.js';
export const LITE_MOUND = { STEP: .25, LIFT: .002, COLOR: 0x825c35 };

/* -> {pos: Float32Array xyz, idx: Uint16Array, nx, nz, x0, z0}: a grid over the circle's box, only the cells that rise above the infield. */
export function liteMound(step = LITE_MOUND.STEP) {
  const [cx, cz] = MOUND_REG.C, R = MOUND_REG.R, n = Math.ceil(2 * R / step), x0 = cx - R, z0 = cz - R, N = n + 1;
  const pos = new Float32Array(N * N * 3), h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + i * step, z = z0 + j * step, y = regMoundY(x, z), k = j * N + i;
    h[k] = y; pos[3 * k] = x; pos[3 * k + 1] = y + LITE_MOUND.LIFT; pos[3 * k + 2] = z;
  }
  const idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    if (h[a] + h[b] + h[c] + h[d] <= 0) continue;
    idx.push(a, c, b, b, c, d);   /* counter-clockwise seen from above (+y) */
  }
  return { pos, idx: new Uint16Array(idx), nx: N, nz: N, x0, z0 };
}
