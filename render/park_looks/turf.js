/* render/park_looks/turf.js (#1420 part 1): the pure placement half of the real-grass ground. No three.js, no DOM (Node check:
 * tests/turf.check.mjs). Look B1 (then play.html) draws these tufts in TSL in a later part; this file owns where they stand and
 * the numbers the shader mirrors (fades, widening, the zoom-aware distance).
 * - `grassDist(x, z)`: signed metres to the nearest grass edge of the field map (render/field_tex.js shapes, via tour.js), > 0 on
 *   grass; dirt, chalk foul lines, plate, bases and the area beyond the park are < 0.
 * - `placeLayer(layer, n, seed)`: n tufts of one layer (NEAR = fine 3-blade tufts, FAR = wide 1-triangle tufts), clumped by noise,
 *   thinning over the last FRINGE m before a dirt edge, the edge pulled in by up to EDGE_WOBBLE (never out onto the dirt).
 *   Every sample is an independent draw, so any prefix is an even thinning (the frame-time budget only shortens the draw range).
 * - `lodDist(d, fovDeg)`: camera distance scaled by the zoom, so the telephoto centre-field pitch camera (fov 5.5 at 113 m) sees
 *   the mound-to-plate grass as near grass. Fades and widening run on this distance. */
import { WALL_R, TRACK_R, INF_C, INF_R, HOME_R, MOUND_C, MOUND_R, BAG_R, FOUL_GRASS, BACK_Z } from './tour.js';
import { mulberry32 } from '../../engine/rng.js';

const S2 = Math.SQRT1_2;
export const BAGS = [[19.4, -19.4], [0, -38.8], [-19.4, -19.4]];
export const DIAMOND_Z = -19.4, DIAMOND_R = 16.2;   /* infield grass square |x| + |z - DIAMOND_Z| < DIAMOND_R (field_tex.js) */
export const CHALK_HALF = .06;                      /* foul lines are .12 m wide in field_tex.js */
export const FRINGE = .25;                          /* tufts thin out over this many metres before a dirt edge */
export const EDGE_WOBBLE = .1;                      /* the tuft edge wanders inward by up to this much (approved demo: +-10 cm) */
export const WOBBLE_SCALE = 1.7;                    /* wobble noise frequency, 1/m */
export const CLUMP_SCALE = 1.4;                     /* clump noise frequency, 1/m (demo) */
export const DRY_SCALE = .6;                        /* dry-tip patch noise frequency, 1/m (demo) */
export const REF_FOV = 42;                          /* lodDist = metres as seen through a 42 deg lens (the demo's camera) */
export const WIDEN = .035;                          /* blade width grows 3.5 % per lod metre, so far grass keeps a silhouette */

/* Layers. fade: [outStart, outEnd, inStart, inEnd] lod metres (visible = (1 - smooth(out)) * smooth(in)); centre / reach: where
 * the layer is scattered (metres, field frame); h: tuft height range, m; blades / segs: the tuft mesh. */
/* #1669 (owner 2026-12-13: 「好像草不會長這麼高 ?」): the turf is mown. A pro infield is cut to about 2.5-3.5 cm with an even top; the layers
 * stood 2-18 cm (near), 4-32 cm (far) and 3-19 cm (edge), and single tufts read as weeds on a lawn. Now every tuft of every layer ends
 * inside its `h` range (tuftH: no multiplier on top of it), no range passes MOW.CAP or is wider than MOW.VAR, and the edge tufts are no
 * taller than the step they stand on (EDGE.h[1] <= LIP.H). The tuft mesh scales with its height in every axis (turf_mesh.js), so the
 * footprint that kept the grass readable is given back sideways: `width` = the old mean blade width in metres / the new mean height
 * (near 9 mm, far 38 mm, edge 10 mm, as before), `foot` = the lean and the spread of the blades. `?off=mow` (dev site) = the tall grass. */
export const MOW = { CAP: .04, VAR: .01 };   /* m: the tallest tuft of any layer; the widest height range of one layer */
export const MOWN = !(typeof window !== 'undefined' && window.SITE && window.SITE.dev && /[?&]off=[^&]*\bmow\b/.test(location.search));
const mown = (L, was) => MOWN ? L : { ...L, ...was, foot: 1, tall: true };
export const NEAR = mown({ name: 'near', blades: 3, segs: 2, width: .3, foot: 1.5, h: [.025, .035], fade: [34, 48, -2, -1], centre: [0, -16], reach: 42 }, { width: .13, h: [.035, .13] });
export const FAR = mown({ name: 'far', blades: 3, segs: 1, width: 1.1, foot: 2, h: [.03, .04], fade: [400, 500, 24, 40], centre: [0, -40], reach: 120 }, { width: .28, h: [.08, .24] });
export const LAYERS = [NEAR, FAR];

/* ---- signed distance to the grass edge ---- */
const circleIn = (x, z, cx, cz, r) => r - Math.hypot(x - cx, z - cz);   /* > 0 inside */
/* inside the park's grass area (fair: inside the warning track; foul: the band along the lines, in front of the backstop and stands) */
function areaIn(x, z) {
  const off = (-z - Math.abs(x)) * S2, along = (Math.abs(x) - z) * S2;
  if (off >= 0) return TRACK_R - Math.hypot(x, z);
  return Math.min(FOUL_GRASS + off, BACK_Z - z, WALL_R - along);
}
/* inside any dirt shape: the infield skin (circle minus the grass square), home, mound, the three bag circles */
function dirtIn(x, z) {
  const sq = (DIAMOND_R - (Math.abs(x) + Math.abs(z - DIAMOND_Z))) * S2;
  let d = Math.min(circleIn(x, z, INF_C[0], INF_C[1], INF_R), -sq);
  d = Math.max(d, circleIn(x, z, 0, 0, HOME_R), circleIn(x, z, MOUND_C[0], MOUND_C[1], MOUND_R));
  for (const [bx, bz] of BAGS) d = Math.max(d, circleIn(x, z, bx, bz, BAG_R));
  return d;
}
/* #1668: the batter's boxes (field_tex.js strokeRect, ground_vary.js MARK): centre |x|, half width, half length along z, half stroke. A foul
 * line is not chalked through a box or between the plate and the box: it starts on the box's front line, where the 45 deg line leaves the box
 * (FOUL_START metres along the line from home; the square line end lies inside the front line's stroke, so nothing sticks out of the corner). */
/* rulebook box (#1668 part 3): 4 ft wide (1.22 m), 6 ft long (1.83 m), inner line 6 in (.15 m) off the plate's edge (plate half 8.5 in = .216 m): x .37 .. 1.59, z +-.915 */
export const BOX_MARK = { cx: .98, hx: .61, hz: .915, half: .06 };
export const FOUL_START = Math.min(BOX_MARK.cx + BOX_MARK.hx, BOX_MARK.hz) * Math.SQRT2;
/* on a chalk foul line (they run from the batter's box out to the wall at 45 deg) */
function chalkIn(x, z) {
  const off = (-z - Math.abs(x)) * S2, along = (Math.abs(x) - z) * S2;
  return along < FOUL_START ? -1 : CHALK_HALF - Math.abs(off);
}
export function grassDist(x, z) { return Math.min(areaIn(x, z), -dirtIn(x, z), -chalkIn(x, z)); }

/* ---- noise (fixed hash, same park every load; no Math.random) ---- */
function hash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 3) {
  let s = 0, a = .5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y); n += a; x = x * 2.03 + 17; y = y * 2.03 + 17; a *= .5; }
  return s / n;
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* inward edge wobble, 0..EDGE_WOBBLE m */
export const edgeWobble = (x, z) => EDGE_WOBBLE * vnoise(x * WOBBLE_SCALE + 31, z * WOBBLE_SCALE + 7);
/* chance a tuft survives at (x, z) before clumping: 0 off the grass, rising over FRINGE past the wobbled edge */
export const edgeKeep = (x, z) => smooth(0, FRINGE, grassDist(x, z) - edgeWobble(x, z));

/* ---- scatter ---- */
/* one tuft's height, m (#1669): q = its own draw, clump = the clump noise, both 0..1, mixed inside the layer's range; the last FRINGE m
 * before an edge still taper to half. `tall` (`?off=mow`) = the old product: (h0..h1 by q^2) x (amp[0] + amp[1] x clump). */
export const TALL_AMP = { near: [.55, .9], edge: [.7, .6] };
export const tuftH = (L, q, clump, fringe, amp) => { const [h0, h1] = L.h;
  return (L.tall ? (h0 + (h1 - h0) * q * q) * (amp[0] + amp[1] * clump) : h0 + (h1 - h0) * Math.min(1, Math.max(0, (q * q + clump) / 2))) * (.5 + .5 * fringe); };
export const TUFT_FLOATS = 7;   /* x, z, yaw, height, tint, dry, ground (part 13: tuftGround) */
export function placeLayer(layer, n, seed = 1420) {
  const rnd = mulberry32(seed), out = new Float32Array(n * TUFT_FLOATS), [cx, cz] = layer.centre, R = layer.reach;
  let k = 0;
  for (let guard = 0; k < n && guard < n * 40; guard++) {
    const r = R * Math.sqrt(rnd()), a = rnd() * 2 * Math.PI, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (rnd() >= edgeKeep(x, z)) continue;
    const clump = fbm(x * CLUMP_SCALE, z * CLUMP_SCALE, 2);
    if (rnd() > .2 + clump * 1.2) continue;
    const q = rnd(), fringe = smooth(0, FRINGE, grassDist(x, z));
    out.set([x, z, rnd() * 2 * Math.PI, tuftH(layer, q, clump, fringe, TALL_AMP.near),
      .72 + .5 * rnd(), smooth(.45, .8, fbm(x * DRY_SCALE + 9, z * DRY_SCALE + 9)) * (.4 + .6 * rnd()), tuftGround(x, z)], k * TUFT_FLOATS);
    k++;
  }
  return out.subarray(0, k * TUFT_FLOATS);
}

/* ---- per-frame numbers the shader mirrors ---- */
export const lodDist = (d, fovDeg) => d * Math.tan(fovDeg * Math.PI / 360) / Math.tan(REF_FOV * Math.PI / 360);
export const layerFade = (layer, ld) => { const [o0, o1, i0, i1] = layer.fade; return (1 - smooth(o0, o1, ld)) * smooth(i0, i1, ld); };
export const bladeWiden = ld => 1 + WIDEN * ld;

/* ---- the tuft mesh (#1420 part 2): one tuft in its own frame, y = 0..1 (the shader scales it by the tuft height) ----
 * `blades` blades fanned 2.1 rad apart, each bent forward (lean grows with t^2), shorter for later blades; segs 2 = 5-vertex
 * tapered blade (near), segs 1 = one triangle (far). Out: { pos: Float32Array xyz, t: Float32Array height share 0..1 (root ->
 * tip, colour and wind), idx: Uint16Array }. Normals are all straight up (the blades are lit like the ground). */
export const BLADE_H = [1, .78, .6], BLADE_LEAN = [.22, .16], BLADE_SPREAD = .09;
export function tuftGeometry(layer) {
  const pos = [], t = [], idx = [], w = layer.width, f = layer.foot || 1;
  for (let b = 0; b < layer.blades; b++) {
    const yaw = b * 2.1 + .4, hh = BLADE_H[b % BLADE_H.length], lean = (BLADE_LEAN[0] + BLADE_LEAN[1] * b) * f, c = Math.cos(yaw), s = Math.sin(yaw);
    const ox = Math.cos(yaw * 1.7) * BLADE_SPREAD * f, oz = Math.sin(yaw * 1.7) * BLADE_SPREAD * f, base = pos.length / 3;
    const push = (x, v) => { const z = lean * v * v; pos.push(x * c - z * s + ox, v * hh, x * s + z * c + oz); t.push(v); };
    if (layer.segs === 1) { push(-w / 2, 0); push(w / 2, 0); push(0, 1); idx.push(base, base + 1, base + 2); }
    else { push(-w / 2, 0); push(w / 2, 0); push(-w * .36, .5); push(w * .36, .5); push(0, 1); idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4); }
  }
  return { pos: new Float32Array(pos), t: new Float32Array(t), idx: new Uint16Array(idx) };
}

/* ---- how many tufts (#1420 part 2) ---- [min, start, max] per layer; the frame-time budget (tour.js nextBudget) moves the near
 * count inside [min, max] and the far count follows in proportion. The demo's 260k + 190k were never run on a real GPU: these are
 * a quarter of that on desktop, a tenth on phones, and the meter cuts them further when frames run long. */
export const TUFT_COUNT = { desktop: { near: [16000, 40000, 65000], far: [11000, 28000, 48000] }, phone: { near: [6000, 14000, 26000], far: [4000, 10000, 19000] } };
export const farFor = (near, c) => Math.round(c.far[0] + (c.far[2] - c.far[0]) * (near - c.near[0]) / (c.near[2] - c.near[0]));
/* wind (shader mirror): sway in m at the tip per m of tuft height */
export const WIND = { amp: .22, dir: [.8, .45], f: [1.3, 2.7] };

/* ---- pebbles on the infield dirt (#1420 part 3) ----
 * `placePebbles(n, seed)`: n small stones on the infield skin, home and mound circles and bag cut-outs (the approved demo's
 * "few thousand instanced pebbles"), never on grass, chalk, the plate / batter's boxes, the rubber or a base. Out per pebble:
 * x, z, yaw, size (m), stretch (x/z scale share), shade (grey 0..1, tinted red-brown by the look). Same stones every load; any
 * prefix is an even thinning (phones draw fewer). */
export const PEBBLE_FLOATS = 6;
export const PEBBLE = { count: { desktop: 3200, phone: 1200 }, size: [.006, .028], shade: [.25, .6], edge: .08,
  plate: [2, 1.8], rubber: .6, bag: .45, chalk: .05 };   /* clear zones: |x| < 2 and -1.8 < z < 1.8 around home (plate + boxes), m */
export function pebbleKeep(x, z) {
  if (dirtIn(x, z) < PEBBLE.edge || areaIn(x, z) < PEBBLE.edge || chalkIn(x, z) > -PEBBLE.chalk) return false;   /* skin in foul ground past the stands is not field */
  if (Math.abs(x) < PEBBLE.plate[0] && Math.abs(z) < PEBBLE.plate[1]) return false;
  if (Math.hypot(x - INF_C[0], z - INF_C[1]) < PEBBLE.rubber) return false;
  return !BAGS.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < PEBBLE.bag);
}
export function placePebbles(n, seed = 14203) {
  const rnd = mulberry32(seed), out = new Float32Array(n * PEBBLE_FLOATS), [s0, s1] = PEBBLE.size, [g0, g1] = PEBBLE.shade;
  let k = 0;
  for (let guard = 0; k < n && guard < n * 40; guard++) {
    const r = INF_R * Math.sqrt(rnd()), a = rnd() * 2 * Math.PI, x = INF_C[0] + Math.cos(a) * r, z = INF_C[1] + Math.sin(a) * r;
    if (!pebbleKeep(x, z)) continue;
    const q = rnd() * rnd();   /* mostly grit, a few bigger stones */
    out.set([x, z, rnd() * 2 * Math.PI, s0 + (s1 - s0) * q, 1 + rnd(), g0 + (g1 - g0) * rnd()], k * PEBBLE_FLOATS);
    k++;
  }
  return out.subarray(0, k * PEBBLE_FLOATS);
}

/* ---- ground variation under the grass and on the dirt (#1420 part 4) ----
 * The approved demo's ground shader, as tone multipliers on look B1's ground (field map x CC0 detail), so the colours stay the
 * field map's: dirt = big red-brown patches + a few darker damp areas + streaks along z (raked) + fine grain that only shows near
 * the camera; grass = broad two-green patches + a little near grain. Pure JS here (the check samples it), mirrored in TSL by
 * look_b1.js groundVary(). Noise is the demo's GLSL float hash (fract/dot), not the integer hash above, so the shader can match
 * it. `near` runs on the zoom-aware lodDist, so the telephoto centre-field pitch camera sees the grain on the mound and plate. Each
 * tone is divided by its own mean over the field (GROUND_MEAN, sampled once on a fixed grid) so the measured CC0 luma stays right. */
const fract = v => v - Math.floor(v), wrap = v => v - HASH_P * Math.floor(v / HASH_P);   /* = GLSL mod */
export const HASH_P = 1024;   /* lattice period: keeps x * 123.34 < 2^17, so fract() keeps ~7 bits on a 32-bit float GPU */
export function h21(x, y) {
  x = wrap(x); y = wrap(y); x = fract(x * 123.34); y = fract(y * 456.21);
  const d = x * (x + 45.32) + y * (y + 45.32); x += d; y += d; return fract(x * y);
}
export function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = h21(xi, yi), b = h21(xi + 1, yi), c = h21(xi, yi + 1), d = h21(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm4(x, y) {
  let s = 0, a = .5;
  for (let i = 0; i < 4; i++) { s += a * vn(x, y); x = x * 2.03 + 17; y = y * 2.03 + 17; a *= .5; }
  return s / .9375;
}
/* scale = noise frequency 1/m, off = noise offset, amp = tone swing (+-), near = [full, gone] lod metres of the fine grain */
export const GROUND = {
  dirt: { patch: { scale: .35, off: 21, amp: .12 }, damp: { scale: .15, off: 40, amp: .14 }, streak: { scale: [1.5, 8], amp: .06 },
    grain: { scale: [60, 23], amp: .2 } },
  grass: { patch: { scale: .09, off: 3, amp: .08 }, grain: { scale: 6, amp: .08 } },
  near: [12, 55],
};
export const groundNear = ld => 1 - smooth(GROUND.near[0], GROUND.near[1], ld);
/* raw tones (mean not yet 1); ld = lodDist of the point */
export function dirtToneRaw(x, z, ld) {
  const D = GROUND.dirt, nk = groundNear(ld);
  const patch = 1 + D.patch.amp * (2 * smooth(.25, .75, fbm4(x * D.patch.scale + D.patch.off, z * D.patch.scale + D.patch.off)) - 1);
  const damp = 1 - D.damp.amp * smooth(.55, .85, fbm4(x * D.damp.scale + D.damp.off, z * D.damp.scale + D.damp.off));
  const streak = 1 + D.streak.amp * (2 * fbm4(x * D.streak.scale[0], z * D.streak.scale[1]) - 1);
  const g = .5 * vn(x * D.grain.scale[0], z * D.grain.scale[0]) + .5 * vn(x * D.grain.scale[1], z * D.grain.scale[1]);
  return patch * damp * streak * (1 + D.grain.amp * (2 * g - 1) * nk);
}
export function grassToneRaw(x, z, ld) {
  const G = GROUND.grass, nk = groundNear(ld);
  const patch = 1 + G.patch.amp * (2 * smooth(.3, .7, fbm4(x * G.patch.scale + G.patch.off, z * G.patch.scale + G.patch.off)) - 1);
  return patch * (1 + G.grain.amp * (2 * vn(x * G.grain.scale, z * G.grain.scale) - 1) * nk);
}
/* mean of each raw tone over the park (far: no grain), on a fixed .37 m grid out to 120 m: the shader divides by it */
export const GROUND_MEAN = (() => {
  let d = 0, g = 0, n = 0;
  for (let x = -120; x <= 120; x += .37) for (let z = -120; z <= 20; z += .37) { d += dirtToneRaw(x, z, 99); g += grassToneRaw(x, z, 99); n++; }
  return { dirt: d / n, grass: g / n };
})();
export const dirtTone = (x, z, ld) => dirtToneRaw(x, z, ld) / GROUND_MEAN.dirt;
export const grassTone = (x, z, ld) => grassToneRaw(x, z, ld) / GROUND_MEAN.grass;

/* ---- the game ground (#1420 part 6) ----
 * play.html draws the same tufts (turf_mesh.js) on its own ground, by quality tier (render/game.js gfxTier: 0 = desktop .. 3 =
 * lowest; max sits on tier 0): tier 0 the start count, tier 1 the minimum, tier 2 and lower none (today's short blades stay).
 * Phones use the phone table. No frame-time meter of its own: game.js's tier drop already cuts when frames run long. */
export const GAME_TURF_TIERS = 1;   /* the highest tier (lowest quality) that still draws real tufts */
export function gameTurfNear(tier, phone = false) {
  return gameTurf(tier, phone).near;   /* part 11: from GAME_TURF (the edge layer took most of the budget) */
}

/* ---- per-park turf on the tufts (#1420 part 7) ----
 * game.js TURF gives each park a grass colour gain and `even` (how much of the grass's light/dark variation is flattened; < 0 =
 * patchier). The ground mixes its variation toward 1 by `even`; the tufts do the same with their per-tuft tint (turf_mesh.js mirrors
 * this in TSL), floored so a patchy park never draws a black tuft. The colour gain multiplies root and tip alike. */
export const TINT_FLOOR = .3;
export const tuftTint = (tint, even = 0) => Math.max(TINT_FLOOR, tint + (1 - tint) * even);

/* ---- figure shadows on the tufts (#1420 part 8) ----
 * game.js draws each figure's #132 contact patch flat on the ground (y .02), under the tufts (up to 24 cm): the blades hid it and the
 * players looked pasted on top of the grass again. The tufts now take the same patch themselves: per figure (x, z, radius, alpha), a
 * tuft at distance d is darkened by 1 - alpha * figFall(d / radius), figFall = the patch's radial gradient (1 at the feet, .7 at .45,
 * 0 at the rim; game.js csPatch), one product over all figures. FIG_MAX covers every figure game.js has (23); a hidden figure packs
 * alpha 0. turf_mesh.js mirrors figFall in TSL (per vertex). */
export const FIG_MAX = 24, FIG_FLOATS = 4;
export const figFall = u => Math.max(0, Math.min(1 - u * .3 / .45, .7 * (1 - u) / .55));
export function figShade(x, z, figs) {
  let s = 1;
  for (let o = 0; o < figs.length; o += FIG_FLOATS) { const r = figs[o + 2]; if (r > 0) s *= 1 - figs[o + 3] * figFall(Math.hypot(x - figs[o], z - figs[o + 1]) / r); }
  return s;
}
/* list of [x, z, radius, alpha] (alpha 0 or radius 0 = hidden) -> FIG_MAX * FIG_FLOATS floats; past FIG_MAX dropped, rest hidden (r 1, a 0) */
export function packFigs(list, out = new Float32Array(FIG_MAX * FIG_FLOATS)) {
  for (let i = 0; i < FIG_MAX; i++) { const f = list[i], on = f && f[2] > 0 && f[3] > 0; out.set(on ? f : [0, 0, 1, 0], i * FIG_FLOATS); }
  return out;
}
/* #1465 B item 1: the tuft vertex shader looped over all FIG_MAX figures (a distance each, every vertex of every tuft). Now a
 * FIG_BIN.n^2 grid of FIG_BIN.cell m cells over the tuft reach holds, per cell, the indices of up to FIG_BIN.slots figures whose
 * patch box touches it (FIG_HIDDEN = empty slot: the shader's figure array has one extra always-hidden entry there). The shader reads
 * its cell (one nearest texel, RGBA8 = 4 slots) and loops over those 4 only. A full cell keeps its strongest patches (alpha, then
 * radius); a tuft outside the grid reads the nearest edge cell, which can only miss shade, never add it (the distance test stays). */
export const FIG_BIN = { cell: 4, n: 64, x0: -128, z0: -168, slots: 4 };   /* covers x -128..128, z -168..88: NEAR / FAR reach */
export const FIG_HIDDEN = FIG_MAX;
export const figCell = (x, z) => { const { cell, n, x0, z0 } = FIG_BIN, c = v => Math.max(0, Math.min(n - 1, Math.floor(v / cell)));
  return c(z - z0) * n + c(x - x0); };
export function binFigs(figs, out = new Uint8Array(FIG_BIN.n * FIG_BIN.n * FIG_BIN.slots)) {
  const { cell, n, x0, z0, slots: S } = FIG_BIN, w = i => i === FIG_HIDDEN ? -1 : figs[i * FIG_FLOATS + 3] * 1e3 + figs[i * FIG_FLOATS + 2];
  out.fill(FIG_HIDDEN);
  for (let i = 0; i < FIG_MAX; i++) {
    const o = i * FIG_FLOATS, x = figs[o], z = figs[o + 1], r = figs[o + 2];
    if (!(r > 0 && figs[o + 3] > 0)) continue;
    const ix0 = Math.max(0, Math.floor((x - r - x0) / cell)), ix1 = Math.min(n - 1, Math.floor((x + r - x0) / cell));
    const iz0 = Math.max(0, Math.floor((z - r - z0) / cell)), iz1 = Math.min(n - 1, Math.floor((z + r - z0) / cell));
    for (let j = iz0; j <= iz1; j++) for (let k = ix0; k <= ix1; k++) {
      const b = (j * n + k) * S; let lo = 0;
      for (let s = 1; s < S; s++) if (w(out[b + s]) < w(out[b + lo])) lo = s;
      if (w(i) > w(out[b + lo])) out[b + lo] = i;
    }
  }
  return out;
}
/* what the shader computes: figShade over the figures binned in (x, z)'s cell only */
export function figShadeBinned(x, z, figs, bins) {
  const S = FIG_BIN.slots, b = figCell(x, z) * S, sub = new Float32Array(S * FIG_FLOATS);
  for (let s = 0; s < S; s++) { const i = bins[b + s]; sub.set(i === FIG_HIDDEN ? [0, 0, 1, 0] : figs.subarray(i * FIG_FLOATS, i * FIG_FLOATS + FIG_FLOATS), s * FIG_FLOATS); }
  return figShade(x, z, sub);
}

/* ---- zoom-aware game ground detail (#1420 part 9) ----
 * game.js fades the ground's fine albedo/normal detail toward flat by eye distance (#132: GAME_GROUND_FADE, 40..110 m since #1614, max .85; #1624: game.js reads it, so this is the one source). By raw
 * distance the centre-field pitch camera (112 m away, 5.5 deg lens) saw only the flattened ground, the mound and plate dirt included.
 * The fade now runs on lodDist, capped at the raw distance (min(lod, 1)): telephoto shots sharpen, wide shots stay as they were. */
export const GAME_GROUND_FADE = { near: 40, far: 110, max: .85 };
export const gameGroundFade = (d, fovDeg) => GAME_GROUND_FADE.max * smooth(GAME_GROUND_FADE.near, GAME_GROUND_FADE.far, d * Math.min(1, lodDist(1, fovDeg)));

/* ---- crisp field layout on the game ground (#1420 part 10) ----
 * The game ground took its grass/dirt/chalk layout and colours from field_tex.js's 3072 px map: 8.5 cm per pixel, so the broadcast
 * lens (about 8 mm per screen pixel at the centre-field camera) magnified every edge into a ~10x blur. The shader now draws the same
 * shapes analytically (ground_vary.js fieldCrisp mirrors these): signed metres > 0 inside, antialiased over one screen pixel.
 * Every signed distance is continuous (a jump would blur over the pixel footprint). Colours are field_tex.js's (sRGB). The map stays the source of the small white marks (bases, plate, rubber, boxes). */
/* #1618: clay and grass to the broadcast reference. On the owner's night frame the dirt read ~#c7733d and the grass ~#688e42; a real
 * broadcast photo of the same shot reads ~#a96333 (watered clay under tower light: darker, less orange) and ~#5a7328 (a little darker,
 * more yellow-green). The paint below is the old one (FIELD_COL_WAS) times one linear gain per surface (CLAY_TONE, tuned on rendered
 * frames after ACES by render/tools/claytone_shot.py, not by eye on the hex); chalk is untouched. `?off=claytone` = FIELD_COL_WAS. */
export const FIELD_COL_WAS = { stripe: ['#317a36', '#27662c'], foul: '#2c6331', diamond: '#3a8440', dirt: '#9c6b42', track: '#7a5a3c', chalk: '#ffffff' };
export const CLAY_TONE = { dirt: [.67, .735, .65], grass: [.67, .63, .15] };   /* linear gain on the old paint: FIELD_COL = FIELD_COL_WAS x this, to 8 bits */
/* #1630: colours picked against the old dirt paint (props/mound.js CLAY / DRY, props/bullpens.js CLAY / DRY / WET) take the same linear
 * dirt gain, so they keep their ratio to the paint round them (no lighter orange disc on max). sRGB 0..1 in and out; `was` = unchanged. */
const toLin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, toSrgb = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;
export const toneDirt = (rgb, was) => was ? rgb.slice() : rgb.map((v, i) => toSrgb(toLin(v) * CLAY_TONE.dirt[i]));
export const toneDirtHex = (hex, was) => { const t = toneDirt([hex >> 16 & 255, hex >> 8 & 255, hex & 255].map(v => v / 255), was).map(v => Math.round(v * 255)); return t[0] << 16 | t[1] << 8 | t[2]; };
export const FIELD_COL = { stripe: ['#276211', '#1f520c'], foul: '#234f0f', diamond: '#2f6a15', dirt: '#825c35', track: '#654d30', chalk: '#ffffff' };
export const STRIPE_M = 6, STRIPE_Z0 = -150;      /* field_tex.js mowing bands: 6 m along z from z = -150 */
export const fieldTrack = (x, z) => Math.min(Math.hypot(x, z) - TRACK_R, WALL_R - Math.hypot(x, z), (-z - Math.abs(x)) * S2);
export const fieldDirt = (x, z) => Math.max(dirtIn(x, z), fieldTrack(x, z));
export const fieldChalk = (x, z) => Math.min(CHALK_HALF - Math.abs((-z - Math.abs(x)) * S2), WALL_R - (Math.abs(x) - z) * S2, (Math.abs(x) - z) * S2 - FOUL_START);   /* #1668: from the box's front line, not from the plate */
export const fieldDiamond = (x, z) => (DIAMOND_R - (Math.abs(x) + Math.abs(z - DIAMOND_Z))) * S2;
/* 'chalk' | 'track' | 'dirt' | 'diamond' | 'stripe0' | 'stripe1' | 'foul' */
export function fieldKind(x, z) {
  if (fieldChalk(x, z) > 0) return 'chalk';
  if (fieldTrack(x, z) > 0) return 'track';
  if (dirtIn(x, z) > 0) return 'dirt';
  if (fieldDiamond(x, z) > 0) return 'diamond';
  if ((-z - Math.abs(x)) >= 0 && Math.hypot(x, z) < TRACK_R) return 'stripe' + (Math.floor((z - STRIPE_Z0) / STRIPE_M) % 2);
  return 'foul';
}

/* ---- the grass/clay edge as a step (#1619 part 1) ----
 * On a real field the turf stands 2-3 cm above the infield clay. The flat ground draws that step by where the eye's ray meets the turf's
 * top: a ground point P is seen through Q = P + (eye - P) * H / eye height, the point above which the ray crosses height H.
 *   Q on grass          -> the turf top (seen from the grass side it hides a strip of clay);
 *   Q on clay, P on grass -> the cut face of the turf (dark soil and thatch; only seen from the clay side);
 *   both on clay        -> the clay floor: a dark contact seam right under the turf, then a lighter dry ridge.
 * Only the eye moves the line, no noise: the edge stays a tidy mown line (owner 2026-12-07). Clay = fieldDirt: the infield shapes and,
 * since part 3, the warning track (its grass edge at TRACK_R and along the foul lines; the wall hides the face at WALL_R). The edge tufts
 * (RIM) still follow the infield only. ground_vary.js fieldCrisp mirrors this in TSL; `?off=lip` = the flat edge. */
export const LIP = {
  H: .03,                      /* turf top above the clay, m */
  EYE_MIN: .5, SHIFT_MAX: .35, /* eye height floor (m) and the longest shift (m): a ground-level eye must not slide the edge by metres */
  SEAM: .05, RIDGE: .18,       /* clay side: contact seam within SEAM m of the turf, dry ridge over the next RIDGE m */
  SHADOW: .42, DRY: .1,        /* seam darkening, ridge lightening (linear colour factors) */
  PX: 1.25, MAX_M: .3,         /* the seam is at least PX screen pixels wide; it fades once that is wider than MAX_M of ground */
  WALL: .36, WALL_GRASS: .3,   /* cut face = clay colour times WALL, mixed WALL_GRASS toward the infield grass colour times WALL */
  ROLL: .1,                    /* turf side: the last ROLL m of turf rolls over toward the clay */
  TILT: .45, TURF_TILT: .55,   /* horizontal tilt of the normal toward the clay: ridge, turf roll-over */
  EPS: .02,                    /* finite-difference step for the edge direction, m */
};
export const fieldInfield = (x, z) => dirtIn(x, z);   /* signed metres, > 0 on the infield clay (no warning track) */
/* eye = [x, y, z]; the horizontal step from ground point (x, z) to where the eye's ray crosses the turf top */
export function lipShift(x, z, eye) {
  const k = Math.min(LIP.H / Math.max(eye[1], LIP.EYE_MIN), 1); let sx = (eye[0] - x) * k, sz = (eye[2] - z) * k;
  const l = Math.hypot(sx, sz); if (l > LIP.SHIFT_MAX) { sx *= LIP.SHIFT_MAX / l; sz *= LIP.SHIFT_MAX / l; }
  return [sx, sz];
}
/* 'grass' (turf top) | 'wall' (cut face) | 'clay' (floor) at ground point (x, z) seen from eye */
export function lipKind(x, z, eye) {
  const [sx, sz] = lipShift(x, z, eye);
  return fieldDirt(x + sx, z + sz) <= 0 ? 'grass' : fieldDirt(x, z) > 0 ? 'clay' : 'wall';
}
/* clay floor colour factor d metres from the turf (d >= 0); fw = metres of ground under one screen pixel */
export function lipFloor(d, fw = 0) {
  const w = Math.max(LIP.SEAM, LIP.PX * fw), k = Math.min(1, LIP.MAX_M / w), up = smooth(0, w, d);
  return (1 - LIP.SHADOW * (1 - up) * k) * (1 + LIP.DRY * up * (1 - smooth(w, w + LIP.RIDGE, d)) * k);
}

/* ---- the tufts take the ground's colour (#1420 part 13) ----
 * Every tuft was coloured from one grass (stripe 0, #317a36), but the ground under it is the infield square (#3a8440, ~20 % brighter),
 * the other mowing stripe or the foul grass, times the part 4 grass patches (grassTone). The dense part 11 band and the mound-to-plate
 * strip sit on the bright infield square, so they read as a darker path (part 11 shot). Per tuft: the linear luminance of the field
 * colour under it over that of stripe 0, times the far grass tone; the shader multiplies root and tip by it (not flattened by `even`). */
const linHex = hex => [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
export const lumHex = hex => { const [r, g, b] = linHex(hex); return .2126 * r + .7152 * g + .0722 * b; };
export const GROUND_LD = 1e3;   /* lod distance for the tone: patches only, no near grain (a tuft keeps one colour) */
export function tuftGround(x, z) {
  const k = fieldKind(x, z), hex = k.startsWith('stripe') ? FIELD_COL.stripe[+k.slice(6)] : FIELD_COL[k];
  const grass = k === 'diamond' || k === 'foul' || k.startsWith('stripe');
  return (grass ? lumHex(hex) / lumHex(FIELD_COL.stripe[0]) : 1) * grassTone(x, z, GROUND_LD);
}

/* ---- zoom-aware tile scale on the game ground (#1420 part 12 (a)) ----
 * Pure mirror of game.js `zs` (GROUND_ZOOM_*): the grass/dirt tile (TILE_PX texels over tileM metres) is sampled at the power-of-two scale
 * that makes one texel cover `texel` screen pixels for a pixel footprint fp (metres per pixel), two neighbouring levels blended by the
 * fraction. Returns { L, lf, t, texelPx: [px per texel at lf, at lf + 1], periodPx: on-screen tile repeat at lf, mag: drawn size over
 * real size (the blend of the two levels' scales) }.
 * #1615: the level stops at lmax 1 (game.js GROUND_ZOOM_LCAP), so nothing on the tile is drawn more than 2x its real size; past it the
 * texel goes under a pixel and the mips average the grain away. GROUND_ZOOM_UNCAPPED = part 12 as it was (`?off=zoomcap`, GROUND_ZOOM_LMAX). */
export const GROUND_ZOOM = { texel: 2, lmax: 1, tilePx: 1024 };
export const GROUND_ZOOM_UNCAPPED = { texel: 2, lmax: 8, tilePx: 1024 };
export function groundZoom(fp, tileM, Z = GROUND_ZOOM) {
  const L = Math.min(Math.max(Math.log2(fp * Z.texel * Z.tilePx / tileM), 0), Z.lmax), lf = Math.floor(L), t = L - lf;
  const texM = n => 2 ** n * tileM / Z.tilePx;
  return { L, lf, t, texelPx: [texM(lf) / fp, texM(lf + 1) / fp], periodPx: 2 ** lf * tileM / fp, mag: 2 ** lf * (1 - t) + 2 ** (lf + 1) * t };
}
/* ---- dense edge band + mound-to-plate strip (#1420 part 11) ----
 * The even scatter put 1-2 tufts per m2 on the game ground, invisible from the game cameras (owner, 12-08: 「球場還是跟之前一樣」).
 * A third tuft layer, EDGE, spends the instances where the cameras look: the hero zone first (a band round the mound and the home
 * circle plus the grass strip between them, what the centre-field pitch camera frames), then a band along every other infield
 * dirt/grass edge (base cut-outs, the infield arc, the grass square's corners). Same fine 3-blade tuft as NEAR, a little taller,
 * fading out later (the high home shot sees the mound at about 57 lod m). Order: the first HERO_N tufts are the hero zone, so any
 * count >= HERO_N keeps it at full density and phones drawing only HERO_N get just it. Same thinning over FRINGE at the dirt edge. */
export const EDGE = mown({ name: 'edge', blades: 3, segs: 2, width: .4, foot: 2.4, h: [.02, .03], fade: [70, 95, -2, -1], centre: INF_C, reach: INF_R + 4 }, { width: .12, h: [.05, .15] });
export const EDGE_BAND = .8;      /* m of grass along a dirt edge (~270 m2: ~100 per m2 at the desktop tier 0 count) */
export const HERO_BAND = 1.4;     /* m of grass round the mound and the home circle */
export const STRIP_HALF = .9;     /* half width of the mound-to-plate strip, m */
export const HERO_N = 6000;       /* hero-zone tufts, placed first (about 110 per m2 over its ~55 m2) */
export const HERO_BOX = [-HOME_R - HERO_BAND, HOME_R + HERO_BAND, MOUND_C[1] - MOUND_R - HERO_BAND, HOME_R + HERO_BAND];   /* x0, x1, z0, z1 */
/* 2 = hero zone, 1 = other edge band, 0 = elsewhere (grass only; dirt and chalk are 0) */
export function edgeZone(x, z) {
  const d = grassDist(x, z);
  if (!(d > 0)) return 0;
  const dm = Math.hypot(x - MOUND_C[0], z - MOUND_C[1]) - MOUND_R, dh = Math.hypot(x, z) - HOME_R;
  if (dm < HERO_BAND || dh < HERO_BAND || (Math.abs(x) < STRIP_HALF && z < 0 && z > INF_C[1])) return 2;
  return d < EDGE_BAND ? 1 : 0;
}
/* density share inside the zone: full in its inner part, tapering to 0 at its outer rim (EDGE_SOFT of the width), so the band and the
 * strip blend into the even grass instead of reading as dark rectangles (first swiftshader shot of part 11) */
export const EDGE_SOFT = .6;
export function edgeWeight(x, z) {
  const zn = edgeZone(x, z); if (!zn) return 0;
  const taper = (v, w) => 1 - smooth(w * (1 - EDGE_SOFT), w, v);
  if (zn === 1) return taper(grassDist(x, z), EDGE_BAND);
  const dm = Math.hypot(x - MOUND_C[0], z - MOUND_C[1]) - MOUND_R, dh = Math.hypot(x, z) - HOME_R;
  const strip = z < 0 && z > INF_C[1] ? taper(Math.abs(x), STRIP_HALF) : 0;
  return Math.max(taper(dm, HERO_BAND), taper(dh, HERO_BAND), strip);
}
/* ---- the edge tufts stand on the step and hang over it (#1619 part 2) ----
 * placeEdge thinned its tufts over FRINGE before every dirt edge and pulled the edge in by up to EDGE_WOBBLE, so the last 5 cm of turf
 * before the clay held 0.1 tufts per metre of line: the step of part 1 met bare ground colour. With `rim` (the game, while the lip draws):
 * - on the infield clay edges (dirtIn, the lip's shapes) nothing thins and nothing wobbles: the roots stop on the mown line itself
 *   (tidy, owner 2026-12-07) at full height; chalk and the park's outer grass edge keep the FRINGE thinning (rimKeep);
 * - RIM.SHARE of the tufts within RIM.REACH of the clay move straight to the last RIM.W m before it (rimPull), so the line carries a
 *   solid fringe whose blades lean out over the clay. Every tuft is still an independent draw: any prefix is an even thinning.
 * turf_mesh.js raises the layer by LIP.H, so the roots sit on the turf top the ground shader draws and the cut face shows under them.
 * rim = false (look B1, `?off=lip`) = the scatter of part 11, value for value. */
export const RIM = { W: .05, SHARE: .3, REACH: .8 };
const otherDist = (x, z) => Math.min(areaIn(x, z), -chalkIn(x, z));   /* metres to the nearest grass edge that is not infield clay */
export const rimKeep = (x, z) => grassDist(x, z) > 0 ? smooth(0, FRINGE, otherDist(x, z) - edgeWobble(x, z)) : 0;
/* the point u metres short of the infield clay on the shortest way there from grass point (x, z); null when the clay is not within
 * RIM.REACH or the walk does not end on the rim (a corner between two shapes) */
export function rimPull(x, z, u) {
  const d = -dirtIn(x, z); if (!(d > 0 && d < RIM.REACH)) return null;
  const e = LIP.EPS, gx = dirtIn(x + e, z) - dirtIn(x - e, z), gz = dirtIn(x, z + e) - dirtIn(x, z - e), l = Math.hypot(gx, gz); if (!(l > 0)) return null;
  const nx = x + gx / l * (d - u), nz = z + gz / l * (d - u), nd = -dirtIn(nx, nz);
  return nd > 0 && nd <= RIM.W + 1e-9 ? [nx, nz] : null;   /* + 1e-9: u = RIM.W lands on the rim up to rounding */
}
export function placeEdge(n, seed = 14211, rim = false) {
  const rnd = mulberry32(seed), out = new Float32Array(n * TUFT_FLOATS), [bx0, bx1, bz0, bz1] = HERO_BOX;
  let k = 0;
  const pass = (want, zone, pick) => {
    for (let guard = 0; k < want && guard < want * 60; guard++) {
      let [x, z] = pick();
      if (edgeZone(x, z) !== zone || rnd() >= (rim ? rimKeep(x, z) : edgeKeep(x, z)) * edgeWeight(x, z)) continue;
      const clump = fbm(x * CLUMP_SCALE, z * CLUMP_SCALE, 2);
      if (rnd() > .55 + clump * .8) continue;   /* lighter clumping than NEAR: the band should read as a solid fringe */
      if (rim && rnd() < RIM.SHARE) { const p = rimPull(x, z, RIM.W * rnd()); if (p && edgeZone(p[0], p[1]) === zone && rnd() < rimKeep(p[0], p[1])) [x, z] = p; }
      const q = rnd(), fringe = smooth(0, FRINGE, rim ? otherDist(x, z) : grassDist(x, z));
      out.set([x, z, rnd() * 2 * Math.PI, tuftH(EDGE, q, clump, fringe, TALL_AMP.edge),
        .72 + .5 * rnd(), smooth(.45, .8, fbm(x * DRY_SCALE + 9, z * DRY_SCALE + 9)) * (.4 + .6 * rnd()), tuftGround(x, z)], k * TUFT_FLOATS);
      k++;
    }
  };
  pass(Math.min(n, HERO_N), 2, () => [bx0 + (bx1 - bx0) * rnd(), bz0 + (bz1 - bz0) * rnd()]);
  pass(n, 1, () => { const r = EDGE.reach * Math.sqrt(rnd()), a = rnd() * 2 * Math.PI; return [INF_C[0] + Math.cos(a) * r, INF_C[1] + Math.sin(a) * r]; });
  return out.subarray(0, k * TUFT_FLOATS);
}
/* Counts on the game ground per tier, inside part 6's instance budget (near + far of that tier): the edge layer takes most of it,
 * the even near / far layers keep the rest (at 1-2 per m2 they never showed). Index = tier (0, 1); tiers above GAME_TURF_TIERS draw none. */
export const GAME_TURF = {
  desktop: [{ edge: 32000, near: 22000, far: 14000 }, { edge: 14000, near: 8000, far: 5000 }],
  phone: [{ edge: 12000, near: 7000, far: 5000 }, { edge: HERO_N, near: 2500, far: 1500 }],
};
export const EDGE_MAX = { desktop: 32000, phone: 12000 };
export function gameTurf(tier, phone = false) {
  const t = (phone ? GAME_TURF.phone : GAME_TURF.desktop)[Math.max(0, tier)];
  return tier <= GAME_TURF_TIERS && t ? { ...t } : { edge: 0, near: 0, far: 0 };
}
/* look B1 (no tier, frame-time budget on the near count): the edge count follows the near count in proportion to the desktop/phone start */
export const edgeFor = (near, c, phone = false) => Math.round(EDGE_MAX[phone ? 'phone' : 'desktop'] * Math.min(1, near / c.near[1]));
