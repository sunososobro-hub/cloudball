/* render/park_looks/layout.js: the static park numbers of look B1 (#1056), pure data (no three.js, no DOM) so park.js builds from
 * them and the bake (dump_layout.mjs -> bake.py) rebuilds the same park in Blender. Same layout as render/game.js, metres, home (0,0), centre at -z. */
import { WALL_R, TRACK_R, INF_C } from './tour.js';

const Q = Math.PI / 4, OF_R = 111.5, OF_BASE = 2.4;
export const OF_ROWS = 10, ROW_D = .9, ROW_RISE = .55, FRONT_H = 1, BACK_WALL = 4, WALL_H = 3, POLE_H = 18, NET = [40, 9, 20];
export const SB_AZ = -28, SB_R = 128, SB_SIZE = [27, 11, .6], SB_Y = 18;         /* scoreboard: azimuth deg, radius, box, centre height */
export const TOWER_H = 46;
/* [x, z, yaw, length, rows, roof, base height] */
export const STANDS = [[0, 24, 0, 48, 16, true, 0], [46.7, -24.1, Q, 72, 14, true, 0], [-46.7, -24.1, -Q, 72, 14, true, 0]];
for (let a = -40; a <= 40; a += 10) { const t = a * Math.PI / 180; STANDS.push([Math.sin(t) * OF_R, -Math.cos(t) * OF_R, Math.atan2(Math.sin(t), -Math.cos(t)), 20, OF_ROWS, false, OF_BASE]); }
export const TOWERS = [[-62, 10], [62, 10], [-100, -70], [100, -70], [-55, -135], [55, -135]];
export const GROUND = { x0: -130, z0: -150, w: 260, h: 190, px: 2048 };   /* field map frame (render/field_tex.js) */

/* everything the bake needs, as plain JSON */
export function parkLayout() {
  return { wallR: WALL_R, trackR: TRACK_R, wallH: WALL_H, poleH: POLE_H, net: NET, infC: INF_C, ground: GROUND,
    stand: { rowD: ROW_D, rowRise: ROW_RISE, frontH: FRONT_H, backWall: BACK_WALL }, stands: STANDS, towers: TOWERS, towerH: TOWER_H,
    scoreboard: { az: SB_AZ, r: SB_R, size: SB_SIZE, y: SB_Y }, sun: [.45, .62, .64] };
}
