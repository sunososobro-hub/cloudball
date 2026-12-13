/* render/park_looks/ground_stile.js (#1617): stochastic tiling of the ground tiles in the shader, so the tile repeat (and the soft lattice the
 * roll-and-blend of assets/tools/make_ground_tex.py leaves in the owner tiles) is not on screen as a grid.
 * Hex tiling (Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT 11(3), 2022): the tile UV plane is cut into equilateral triangles of
 * STILE.CELL tiles; every lattice vertex shifts the tile by its own hashed offset; a pixel blends the three taps of its triangle by its
 * barycentric weights (sharpened by STILE.SHARP). Offsets only, no rotation: tangent-space normal maps stay valid and the grain keeps its
 * direction. The blend is variance preserving (Heitz & Neyret, "High-Performance By-Example Noise using a Histogram-Preserving Blending
 * Operator", HPG 2018, eq. 6 without the Gaussian transform): c = mean + sum(w_i (c_i - mean)) / sqrt(sum(w_i^2)), mean = the tile's top
 * mip, so the blended borders do not wash out to the mean colour. The three taps use the gradients of the unshifted UV (the per-tap UV
 * jumps at triangle edges; implicit derivatives would draw the lattice as mip seams).
 * Low tier (#1617 part 2), 2 taps: no lattice at all. A smooth value noise over the tile UV (cells of STILE.BAND_CELL tiles) is cut into
 * STILE.BANDS index bands; band i shifts the tile by the i-th point of the R2 sequence; a pixel blends the shifts of band i and i + 1 by its
 * place inside the band (Quilez, "Texture repetition", technique 3, https://iquilezles.org/articles/texturerepetition/, with the same
 * variance-preserving blend). On a band border all the weight is on the shift both sides share, so there is no seam, and two taps suffice
 * because the bands of one scalar field never cross (two lattices would).
 * The TSL builder takes the TSL namespace, so this file loads in plain Node (tests/ground_stile.check.mjs runs the plain JS half, which
 * is the same arithmetic). Nothing random, nothing downloaded. `?off=stile` = the plain repeat. */
const SQ3 = Math.sqrt(3);
export const STILE = {
  CELL: .75,          /* triangle edge in tiles: under one tile, so no patch shows a whole repeat of the tile */
  SHARP: 3,           /* exponent on the barycentric weights: narrower blend borders */
  TAPS: [3, 3, 2, 0], /* taps per sample by quality tier 0..3 (3 = hex, 2 = bands, 0 = plain repeat: the floor tier stays the cheapest, so the frame guard always has a step down); touch screens always 0 until a phone frame time is measured */
  MEAN_LOD: 16,       /* mip level asked for the tile mean (clamped by the GPU to the 1x1 top mip) */
  BAND_CELL: .75,     /* 2 taps: noise cell in tiles (a band is about a third of it wide: ~0.6 m of the 2.6 m grass tile) */
  BANDS: 8,           /* 2 taps: index bands over the noise range 0..1 */
  BAND_EDGE: [.2, .8],/* 2 taps: the part of a band (0..1 across it) over which it blends into the next shift */
  R2: [.7548776662466927, .5698402909980532], /* 2 taps: R2 sequence steps (Roberts 2018, 1/g and 1/g^2, g = plastic number): band i shifts by fract(i * R2) */
};

/* taps for a tier: 3 = hex tiling, 2 = noise bands, 0 = off */
export const stileTaps = (tier, mobile) => mobile ? 0 : STILE.TAPS[Math.max(0, Math.min(STILE.TAPS.length - 1, tier | 0))] || 0;

/* ---- plain JS (the same arithmetic as the TSL below; the check runs these) ---- */
const fr = x => x - Math.floor(x);
/* Dave Hoskins' hash22 (https://www.shadertoy.com/view/4djSRW, MIT): lattice vertex (i, j) -> offset in 0..1 on both axes */
export function hash22(i, j) {
  let a = fr(i * .1031), b = fr(j * .1030), c = fr(i * .0973);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return [fr((a + b) * c), fr((a + c) * b)];
}
/* tile UV (u, v) -> the three lattice vertices of its triangle and their sharpened, normalised weights */
export function hexTaps(u, v) {
  const sx = (u - v / SQ3) / STILE.CELL, sy = (v * 2 / SQ3) / STILE.CELL, bx = Math.floor(sx), by = Math.floor(sy), fx = sx - bx, fy = sy - by;
  const t = 1 - fx - fy, up = t <= 0 ? 1 : 0;
  const verts = [[bx + up, by + up], [bx + 1, by], [bx, by + 1]];
  const w0 = [Math.abs(t), up ? 1 - fy : fx, up ? 1 - fx : fy].map(x => Math.pow(x, STILE.SHARP)), sum = w0[0] + w0[1] + w0[2];
  return { verts, w: w0.map(x => x / sum) };
}
/* variance-preserving blend of the tap values around the tile mean, clamped to 0..1 */
export function stileBlend(vals, w, mean) {
  let ww = 0, s = 0; for (let i = 0; i < w.length; i++) { ww += w[i] * w[i]; s += vals[i] * w[i]; }/* weights sum to 1 */
  return Math.max(0, Math.min(1, mean + (s - mean) / Math.sqrt(ww)));
}
/* the shifted UVs the three taps read at tile UV (u, v) */
export const stileUVs = (u, v) => hexTaps(u, v).verts.map(([i, j]) => { const o = hash22(i, j); return [u + o[0], v + o[1]]; });

/* 2 taps: smooth value noise 0..1 over the tile UV (bilinear with a smoothstep fade between the hashed corners of its cell) */
const fade = t => t * t * (3 - 2 * t);
export function bandNoise(u, v) {
  const x = u / STILE.BAND_CELL, y = v / STILE.BAND_CELL, i = Math.floor(x), j = Math.floor(y), fx = fade(x - i), fy = fade(y - j), h = (a, b) => hash22(a, b)[0];
  return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fy) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fy;
}
/* the shift of band i */
export const bandShift = i => [fr(i * STILE.R2[0]), fr(i * STILE.R2[1])];
/* tile UV (u, v) -> its band i, the next one, and their weights */
export function bandTaps(u, v) {
  const k = bandNoise(u, v) * STILE.BANDS, i = Math.floor(k), [e0, e1] = STILE.BAND_EDGE, t = fade(Math.max(0, Math.min(1, (k - i - e0) / (e1 - e0))));
  return { idx: [i, i + 1], w: [1 - t, t] };
}
/* the shifted UVs the two taps read at tile UV (u, v) */
export const bandUVs = (u, v) => bandTaps(u, v).idx.map(i => { const o = bandShift(i); return [u + o[0], v + o[1]]; });

/* ---- TSL ---- */
/* Dave Hoskins' hash22 on a vec2 node (the same as hash22 above) */
const hashT = ({ vec3, fract, dot }) => p => { const a = fract(vec3(p.x, p.y, p.x).mul(vec3(.1031, .1030, .0973))), q = a.add(dot(a, a.yzx.add(33.33))); return fract(q.xx.add(q.yz).mul(q.zy)); };
/* the variance-preserving read of `tex` at the shifted UVs with weights w (nodes), around the tile mean */
const blendT = ({ float, sqrt, clamp, texture }, uv, dx, dy, uvs, w) => {
  const gain = float(1).div(sqrt(w.map(x => x.mul(x)).reduce((a, b) => a.add(b))));
  return tex => {
    const mean = texture(tex, uv).level(STILE.MEAN_LOD);
    return clamp(uvs.map((p, i) => texture(tex, p).grad(dx, dy).mul(w[i])).reduce((a, b) => a.add(b)).sub(mean).mul(gain).add(mean), 0, 1);
  };
};
/* 2 taps: the noise-band read (bandTaps / bandUVs above) */
function bandSampler(T, uv, dx, dy) {
  const { vec2, float, floor, fract, mix, smoothstep } = T, hash = hashT(T), h = p => hash(p).x;
  const p = uv.div(STILE.BAND_CELL), b = floor(p), f0 = fract(p), f = f0.mul(f0).mul(f0.mul(-2).add(3));
  const n = mix(mix(h(b), h(b.add(vec2(1, 0))), f.x), mix(h(b.add(vec2(0, 1))), h(b.add(vec2(1, 1))), f.x), f.y);
  const k = n.mul(STILE.BANDS), i = floor(k), t = smoothstep(STILE.BAND_EDGE[0], STILE.BAND_EDGE[1], fract(k));
  const shift = j => fract(vec2(j, j).mul(vec2(STILE.R2[0], STILE.R2[1])));
  return blendT(T, uv, dx, dy, [uv.add(shift(i)), uv.add(shift(i.add(1)))], [float(1).sub(t), t]);
}
/* T = three/tsl namespace; uv = tile UV node (vec2); dx, dy = screen gradients of that UV (dFdx / dFdy of the unshifted UV).
   taps = 3 (hex, the default) or 2 (noise bands), as stileTaps gives it.
   Returns sample(tex) -> vec4 node: the stochastic-tiled, variance-preserving read of a THREE.Texture. The lattice maths is built once
   and shared by every map sampled with the same uv (colour, normal, orm stay registered to each other). */
export function stileSampler(T, uv, dx, dy, taps = 3) {
  if (taps === 2) return bandSampler(T, uv, dx, dy);
  const { vec2, float, floor, fract, abs, step, mix, pow } = T, hash = hashT(T);
  const s = vec2(uv.x.sub(uv.y.div(SQ3)), uv.y.mul(2 / SQ3)).div(STILE.CELL), b = floor(s), f = fract(s);
  const t = float(1).sub(f.x).sub(f.y), up = step(t, 0);/* 1 in the upper triangle of the cell */
  const uvs = [b.add(up), b.add(vec2(1, 0)), b.add(vec2(0, 1))].map(p => uv.add(hash(p)));
  const w0 = [abs(t), mix(f.x, float(1).sub(f.y), up), mix(f.y, float(1).sub(f.x), up)].map(x => pow(x, STILE.SHARP)), sum = w0[0].add(w0[1]).add(w0[2]);
  return blendT(T, uv, dx, dy, uvs, w0.map(x => x.div(sum)));
}
