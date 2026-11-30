/* render/park_looks/park.js: the empty park for look B1 of park.html (#1056): same layout as render/game.js (wall arc, poles,
 * backstop, three roofed infield stands, nine outfield bleachers, six light towers, scoreboard), rebuilt with plain shapes so each
 * look owns its materials. game.js, play.html and every production file stay untouched. `buildPark(M)` takes the look's materials
 * {ground, surround, wall, trim, stand, roof, steel, net, board}; `paintField(pal, brush)` draws the field map. Also the shared loop. */
import * as THREE from 'three/webgpu';
import { tourShot, fitFov, WALL_R, TRACK_R, INF_C, INF_R, HOME_R, MOUND_R, BAG_R } from './tour.js';

const Q = Math.PI / 4, OF_R = 111.5, OF_BASE = 2.4, OF_ROWS = 10;          /* game.js stands */
const ROW_D = .9, ROW_RISE = .55, FRONT_H = 1, BACK_WALL = 4, WALL_H = 3, POLE_H = 18, NET = [40, 9, 20];
export const STANDS = [[0, 24, 0, 48, 16, true, 0], [46.7, -24.1, Q, 72, 14, true, 0], [-46.7, -24.1, -Q, 72, 14, true, 0]];
for (let a = -40; a <= 40; a += 10) { const t = a * Math.PI / 180; STANDS.push([Math.sin(t) * OF_R, -Math.cos(t) * OF_R, Math.atan2(Math.sin(t), -Math.cos(t)), 20, OF_ROWS, false, OF_BASE]); }
export const TOWERS = [[-62, 10], [62, 10], [-100, -70], [100, -70], [-55, -135], [55, -135]];
export const PHONE = Math.min(innerWidth, innerHeight) < 600;   /* phone budget: lower pixel ratio, shadow map, blades */
export const GROUND = { x0: -130, z0: -150, w: 260, h: 190, px: 2048 };   /* field map frame (render/field_tex.js) */

/* stepped seating profile (local: +z away from the field), extruded along x: one mesh per stand */
function standGeo(len, rows, base) {
  const s = new THREE.Shape(); s.moveTo(-.1, 0); s.lineTo(-.1, base + FRONT_H);
  for (let r = 0; r < rows; r++) { const y = base + FRONT_H + r * ROW_RISE; s.lineTo(r * ROW_D, y); s.lineTo((r + 1) * ROW_D, y); }
  const top = base + FRONT_H + rows * ROW_RISE + BACK_WALL; s.lineTo(rows * ROW_D, top); s.lineTo(rows * ROW_D + 1, top); s.lineTo(rows * ROW_D + 1, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.rotateY(-Math.PI / 2); g.translate(len / 2, 0, 0); return g;  /* shape x -> world z, extrude -> world x */
}
const put = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; return m; };

export function buildPark(M) {
  const g = new THREE.Group(), ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND.w, GROUND.h), M.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.set(GROUND.x0 + GROUND.w / 2, 0, GROUND.z0 + GROUND.h / 2); ground.receiveShadow = true; g.add(ground);
  /* the field map covers only its frame: a plane under it carries the plain surround colour */
  const out = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), M.surround); out.rotation.x = -Math.PI / 2; out.position.y = -.05; out.receiveShadow = true; g.add(out);
  M.wall.side = M.trim.side = THREE.DoubleSide;  /* the open arcs are seen from inside */
  const arc = (r, h, m, y) => put(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, M.seg || 96, 1, true, Math.PI * .75, Math.PI / 2), m), 0, y, 0);
  g.add(arc(WALL_R, WALL_H, M.wall, WALL_H / 2), arc(WALL_R + .05, .2, M.trim, WALL_H));
  for (const s of [-1, 1]) g.add(put(new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, POLE_H, 8), M.trim), s * WALL_R * Math.SQRT1_2, POLE_H / 2, -WALL_R * Math.SQRT1_2));
  const [nw, nh, nz] = NET, net = new THREE.Mesh(new THREE.PlaneGeometry(nw, nh), M.net); net.position.set(0, nh / 2, nz); g.add(net);
  for (const x of [-nw / 2, -nw / 6, nw / 6, nw / 2]) g.add(put(new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, nh, 8), M.steel), x, nh / 2, nz + .05));
  for (const [px, pz, ry, len, rows, roof, base] of STANDS) {
    const s = new THREE.Group(); s.position.set(px, 0, pz); s.rotation.y = ry; g.add(s);
    s.add(put(new THREE.Mesh(standGeo(len, rows, base), M.stand), 0, 0, 0));
    if (roof) { const top = base + FRONT_H + rows * ROW_RISE, r = put(new THREE.Mesh(new THREE.BoxGeometry(len + 2, .5, rows * .9 + 6), M.roof), 0, top + 8, rows * .45 - 2); r.rotation.x = -.08; s.add(r); }
  }
  for (const [x, z] of TOWERS) {
    g.add(put(new THREE.Mesh(new THREE.CylinderGeometry(.5, .8, 46, 8), M.steel), x, 23, z));
    const l = put(new THREE.Mesh(new THREE.BoxGeometry(9, 4, .6), M.steel), x, 46, z); l.lookAt(0, 0, -45); g.add(l);
  }
  const t = -28 * Math.PI / 180, sb = put(new THREE.Mesh(new THREE.BoxGeometry(27, 11, .6), M.board), Math.sin(t) * 128, 18, -Math.cos(t) * 128);
  sb.lookAt(0, 10, 0); g.add(sb, put(new THREE.Mesh(new THREE.BoxGeometry(2, 13, 1), M.steel), sb.position.x, 6.5, sb.position.z));
  return g;
}

/* Field map: pal = {grass, grass2, dirt, track, chalk}; brush(g, X, Y, S) paints over it (a look's extra paint). Same shapes as field_tex.js. */
export function paintField(pal, brush) {
  const { x0, z0, w, h, px } = GROUND, S = px / w, c = document.createElement('canvas'); c.width = px; c.height = Math.round(h * S);
  const g = c.getContext('2d'), X = x => (x - x0) * S, Y = z => (z - z0) * S, circ = (x, z, r) => { g.beginPath(); g.arc(X(x), Y(z), r * S, 0, 7); g.fill(); };
  const wedge = r => { g.beginPath(); g.moveTo(X(0), Y(0)); for (let a = -45; a <= 45; a++) { const t = a * Math.PI / 180; g.lineTo(X(Math.sin(t) * r), Y(-Math.cos(t) * r)); } g.closePath(); };
  g.fillStyle = pal.grass; g.fillRect(0, 0, c.width, c.height);
  g.save(); wedge(TRACK_R); g.clip(); for (let z = -150, i = 0; z < 10; z += 6, i++) if (i % 2) { g.fillStyle = pal.grass2; g.fillRect(0, Y(z), c.width, 6 * S); } g.restore();
  g.save(); wedge(WALL_R); g.lineWidth = (WALL_R - TRACK_R) * S * 2; g.strokeStyle = pal.track; g.clip(); g.beginPath(); g.arc(X(0), Y(0), WALL_R * S, 0, 7); g.stroke(); g.restore();
  g.fillStyle = pal.dirt; circ(INF_C[0], INF_C[1], INF_R);
  g.fillStyle = pal.grass2; g.beginPath(); g.moveTo(X(0), Y(-3.2)); g.lineTo(X(16.2), Y(-19.4)); g.lineTo(X(0), Y(-35.6)); g.lineTo(X(-16.2), Y(-19.4)); g.closePath(); g.fill();
  g.fillStyle = pal.dirt; for (const [x, z, r] of [[0, -18.4, MOUND_R], [0, 0, HOME_R], [19.4, -19.4, BAG_R], [0, -38.8, BAG_R], [-19.4, -19.4, BAG_R]]) circ(x, z, r);
  if (brush) brush(g, X, Y, S);
  g.strokeStyle = pal.chalk; g.lineWidth = .14 * S;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(s * WALL_R * Math.SQRT1_2), Y(-WALL_R * Math.SQRT1_2)); g.stroke(); }
  g.fillStyle = pal.chalk; for (const [x, z] of [[19.4, -19.4], [0, -38.8], [-19.4, -19.4], [0, 0]]) g.fillRect(X(x) - .25 * S, Y(z) - .25 * S, .5 * S, .5 * S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* Renderer, camera tour and frame-time meter (opts.make(R, scene, cam) -> draw function; default renderer.render). */
export async function startPage(scene, opts = {}) {
  const q = new URLSearchParams(location.search), phone = PHONE;
  let gl = false; try { gl = localStorage.getItem('zu_gl') === '1'; } catch (e) { }
  const R = new THREE.WebGPURenderer({ antialias: true, forceWebGL: gl || q.get('gl') === '1' }); await R.init();
  R.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.5 : 2)); R.setSize(innerWidth, innerHeight);
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = opts.exposure || 1; R.shadowMap.enabled = true;
  if (opts.shadowType !== undefined) R.shadowMap.type = opts.shadowType;
  document.body.appendChild(R.domElement);
  const cam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .1, 3000), shot = q.get('cam') === 'low' ? 'low' : 'wide';
  addEventListener('resize', () => { R.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); });
  const draw = opts.make ? opts.make(R, scene, cam) : () => R.render(scene, cam);
  const ft = [], hold = q.get('t') !== null ? +q.get('t') : null; let last = performance.now();  /* ?t=<s>: hold the tour there (shots) */
  const meter = window.PARK_FT = { ms: 0, frames: 0, phone };
  R.setAnimationLoop(now => {
    const c = tourShot(shot, hold !== null ? hold : now / 1000);
    cam.position.set(c.x, c.y, c.z); cam.lookAt(c.tx, c.ty, c.tz); const fov = fitFov(c.fov, cam.aspect); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (opts.tick) opts.tick(now / 1000);
    draw(); const dt = now - last; last = now; meter.frames++;
    if (meter.frames > 2) { ft.push(dt); if (ft.length > 60) ft.shift(); }
    if (ft.length && meter.frames % 30 === 0) { meter.ms = ft.reduce((a, b) => a + b, 0) / ft.length; if (opts.adapt) opts.adapt(meter.ms); if (opts.hud) opts.hud(meter); }
  });
  return { R, cam, phone, shot };
}
