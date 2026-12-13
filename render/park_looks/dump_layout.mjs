/* #1056 part 2: writes the static park layout (same numbers park.js builds from) as JSON for the Blender rebake (bake.py).
 * Usage: node render/park_looks/dump_layout.mjs [out.json]   (no argument: stdout). Pure Node, no DOM. */
import { writeFileSync } from 'node:fs';
import { WALL_R } from './tour.js';
import { STANDS, TOWERS, ROW_D, ROW_RISE, FRONT_H, BACK_WALL, WALL_H, POLE_H, NET, GROUND } from './layout.js';
export const SCOREBOARD = { angleDeg: -28, r: 128, y: 18, size: [27, 11, .6], aim: [0, 10, 0], post: [2, 13, 1] };
export const layout = () => ({ wallR: WALL_R, wallH: WALL_H, poleH: POLE_H, net: NET, ground: GROUND, towers: TOWERS, scoreboard: SCOREBOARD,
  rows: { rowD: ROW_D, rowRise: ROW_RISE, frontH: FRONT_H, backWall: BACK_WALL },
  stands: STANDS.map(([x, z, ry, len, rows, roof, base]) => ({ x, z, ry, len, rows, roof, base })) });
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) {
  const s = JSON.stringify(layout(), null, 1); process.argv[2] ? writeFileSync(process.argv[2], s) : console.log(s);
}
