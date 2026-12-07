/* render/park_looks/layout.js: the pure park layout of look B1 (#1056): stand rows, stands, light towers (same numbers as render/game.js).
 * No three.js, no DOM: park.js builds the realtime park from it, dump_layout.mjs writes it to JSON for bake.py (the Blender rebake). */
export const Q = Math.PI / 4, OF_R = 111.5, OF_BASE = 2.4, OF_ROWS = 10;          /* game.js stands */
export const ROW_D = .9, ROW_RISE = .55, FRONT_H = 1, BACK_WALL = 4, WALL_H = 3, POLE_H = 18, NET = [40, 9, 20];
export const STANDS = [[0, 24, 0, 48, 16, true, 0], [46.7, -24.1, Q, 72, 14, true, 0], [-46.7, -24.1, -Q, 72, 14, true, 0]];
for (let a = -40; a <= 40; a += 10) { const t = a * Math.PI / 180; STANDS.push([Math.sin(t) * OF_R, -Math.cos(t) * OF_R, Math.atan2(Math.sin(t), -Math.cos(t)), 20, OF_ROWS, false, OF_BASE]); }
export const TOWERS = [[-62, 10], [62, 10], [-100, -70], [100, -70], [-55, -135], [55, -135]];
export const GROUND = { x0: -130, z0: -150, w: 260, h: 190, px: 2048 };   /* field map frame (render/field_tex.js) */
