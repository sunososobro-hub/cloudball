/* render/park_looks/crowd_seats.js: where the B1 crowd sits (#1056 B3). Pure (no three.js, no DOM): every seat of every stand in layout.js as a
 * world position, the rows' face direction and a shirt index; the same list on every load. look_b1.js turns it into instanced fans. */
import { STANDS, ROW_D, ROW_RISE, FRONT_H } from './layout.js';
export const SEAT_W = .55, EMPTY = .1, SHIRTS = [0xf2f2f2, 0x2b2b2e, 0x8d929a, 0x1f3a5f, 0x3d5a80, 0xb23a3a, 0x2f6b4a, 0xd8c9a3, 0xe0b030, 0x5a4a8a];
const rng = s => () => (s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6d2b79f5 | 0, ((s ^ s >>> 7) >>> 0) / 4294967296);
/* step 2 = every other seat (phones). Returns Float32Array [x, y, z, yaw, shirt, scale] per fan; y = the seat plane, yaw faces the field (-z local). */
export function seatCrowd(step = 1, seed = 1056) {
  const r = rng(seed), out = [];
  for (const [px, pz, ry, len, rows, , base] of STANDS) {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let row = 0; row < rows; row++) {
      const lz = row * ROW_D + ROW_D * .6, y = base + FRONT_H + row * ROW_RISE;
      for (let lx = -len / 2 + .4, k = 0; lx < len / 2 - .3; lx += SEAT_W, k++) {
        const e = r(), sh = r(), sc = r(), j = r();   /* drawn for every seat so a thinner crowd keeps the others in place */
        if (k % step || e < EMPTY) continue;
        out.push(px + lx * c + lz * s, y, pz - lx * s + lz * c, ry + Math.PI + (j - .5) * .3, Math.floor(sh * SHIRTS.length), .92 + sc * .16);
      }
    }
  }
  return Float32Array.from(out);
}
