// #1465 B "ground octaves": which octave of each per-pixel ground / stand noise still survives in a game shot.
// Pure math, no GPU: for every camera (render/game.js SEATS, HITCAM, the tight cut, platecam.js) the smallest pixel
// footprint (across the view ray, d * 2 tan(fov/2) / H) over the visible points of the noise's region; an octave whose
// period is under 2 px in EVERY shot only aliases (shader cost, no picture). Run: node render/tools/octave_probe.mjs [H]
// Terms mirror the mx_fractal_noise_float calls: render/props/field.js (max), mound.js, bases.js, render/game.js (all tiers).
// Keep the lists in step with those files when they change.
const H = +(process.argv[2] || 1080), ASPECT = 16 / 9, NYQ = 2;
const OF_Y = 2.4 + 1 + 5 * .55 + .55, OF_Z = -(111.5 + 5 * .9 + .45 + .12);
export const CAMS = [ // [name, pos, target, vertical fov deg]
  ['seat0 backstop', [0, 5.4, 31.6], [0, 1, -30], 55], ['seat1 1B side', [36.7, 4.3, -5.8], [-2, 1, -26], 55],
  ['seat2 OF stand', [0, OF_Y, OF_Z], [0, 1, 0], 50], ['seat3 CF cam', [1.6, 16, -112], [0, 1, 0], 5.5],
  ['tight batter', [1.6, 16, -112], [0, 1.45, 0], 2.4], ['plate cam', [0, 6.6, 31], [0, 1, .6], 9],
  ['follow', [0, 7, 14], [0, 1.3, -9], 30], ['hitcam', [0, 8, 11], [0, 0, -26], 62], ['seat5 high', [0, 20, 20], [0, 0, -32], 55]];
const grid = (x0, x1, z0, z1, s, keep, y = 0) => { const o = []; for (let x = x0; x <= x1; x += s) for (let z = z0; z <= z1; z += s) if (keep(x, z)) o.push([x, y, z]); return o };
const dirt = grid(-35, 35, -50, 6, 1, (x, z) => Math.hypot(x, z + 18.4) < 29 || Math.hypot(x, z) < 4);
const edge = grid(-35, 35, -50, 6, .5, (x, z) => Math.abs(Math.hypot(x, z + 18.4) - 29) < .6 || Math.abs(Math.hypot(x, z) - 4) < .6);
const lines = grid(-90, 90, -90, 2, .25, (x, z) => Math.abs(Math.abs(x) + z) < .2 && z < 0 || (Math.abs(Math.abs(x) - .9) < .1 && Math.abs(z) < 1));
const field = grid(-120, 120, -140, 30, 3, () => true), outer = grid(-240, 240, -300, 180, 10, (x, z) => Math.hypot(x, z + 55) > 125);
const stands = []; for (let a = 0; a < 2 * Math.PI; a += .05) for (let y = 3; y <= 12; y += 3) stands.push([118 * Math.sin(a), y, -55 + 100 * Math.cos(a)]);
export const TERMS = [ // [file / name, base frequency per metre, octaves, region]
  ['field.js patch (dirt)', .12, 3, dirt], ['field.js rake wobble', .6, 2, dirt], ['field.js edge F1 x2', 1.3, 2, edge],
  ['field.js edge F2 x2', 6, 1, edge], ['field.js lip shadow', 3, 2, edge], ['field.js chalk jitter x2', 40, 2, lines],
  ['field.js chalk dust', 25, 2, lines], ['field.js chalk grain', 70, 2, lines], ['mound/bases patch', .12, 3, dirt],
  ['game.js ground big', .045, 3, field], ['game.js outer ground', .02, 3, outer], ['game.js stand stains', .12, 3, stands],
  ['game.js stand streaks', 1.4, 2, stands]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.sqrt(dot(a, a));
const norm = a => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l] }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** smallest metres per pixel over the points the camera sees, or Infinity when it sees none */
export function footprint([, pos, tgt, fov], pts, h = H) {
  const f = norm(sub(tgt, pos)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), ty = Math.tan(fov * Math.PI / 360), tx = ty * ASPECT;
  let best = Infinity; for (const p of pts) { const d = sub(p, pos), z = dot(d, f); if (z <= .5) continue;
    if (Math.abs(dot(d, r) / z) > tx || Math.abs(dot(d, u) / z) > ty) continue; best = Math.min(best, z * 2 * ty / h) }
  return best }
/** per term: finest octave period in px in the best shot, and how many octaves survive (>= NYQ px) somewhere */
export function table(h = H) {
  return TERMS.map(([name, f, oct, pts]) => { const fp = CAMS.map(c => [c[0], footprint(c, pts, h)]).sort((a, b) => a[1] - b[1])[0];
    let live = 0; for (let o = 0; o < oct; o++) if (1 / (f * 2 ** o) / fp[1] >= NYQ) live = o + 1;
    return { name, oct, live, shot: fp[0], mmPerPx: +(fp[1] * 1000).toFixed(2), finestPx: +(1 / (f * 2 ** (oct - 1)) / fp[1]).toFixed(1) } }) }
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`H=${H}px, octave survives when its period >= ${NYQ} px in at least one shot`);
  for (const t of table()) console.log(`${t.name.padEnd(26)} oct ${t.oct} live ${t.live}  best ${t.shot.padEnd(14)} ${String(t.mmPerPx).padStart(7)} mm/px  finest ${t.finestPx} px`) }
