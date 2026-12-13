/* render/park_looks/ground_stile.js (#1617): stochastic tiling of the ground tiles in the shader, so the tile repeat (and the soft lattice the
 * roll-and-blend of assets/tools/make_ground_tex.py leaves in the owner tiles) is not on screen as a grid.
 * Hex tiling (Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT 11(3), 2022): the tile UV plane is cut into equilateral triangles of
 * STILE.CELL tiles; every lattice vertex shifts the tile by its own hashed offset; a pixel blends the three taps of its triangle by its
 * barycentric weights (sharpened by STILE.SHARP). Offsets only, no rotation: tangent-space normal maps stay valid and the grain keeps its
 * direction. The blend is variance preserving (Heitz & Neyret, "High-Performance By-Example Noise using a Histogram-Preserving Blending
 * Operator", HPG 2018, eq. 6 without the Gaussian transform): c = mean + sum(w_i (c_i - mean)) / sqrt(sum(w_i^2)), mean = the tile's top
 * mip, so the blended borders do not wash out to the mean colour. The three taps use the gradients of the unshifted UV (the per-tap UV
 * jumps at triangle edges; implicit derivatives would draw the lattice as mip seams).
 * The TSL builder takes the TSL namespace, so this file loads in plain Node (tests/ground_stile.check.mjs runs the plain JS half, which
 * is the same arithmetic). Nothing random, nothing downloaded. `?off=stile` = the plain repeat. */
const SQ3 = Math.sqrt(3);
export const STILE = {
  CELL: .75,          /* triangle edge in tiles: under one tile, so no patch shows a whole repeat of the tile */
  SHARP: 3,           /* exponent on the barycentric weights: narrower blend borders */
  TAPS: [3, 3, 0, 0], /* taps per sample by quality tier 0..3 (0 = plain repeat); touch screens always 0 */
  MEAN_LOD: 16,       /* mip level asked for the tile mean (clamped by the GPU to the 1x1 top mip) */
};

/* taps for a tier: 3 = hex tiling, 0 = off (the 2-tap variant for the low tiers is not built yet) */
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
  const g = 1 / Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]);
  return Math.max(0, Math.min(1, mean + (vals[0] * w[0] + vals[1] * w[1] + vals[2] * w[2] - mean) * g));
}
/* the shifted UVs the three taps read at tile UV (u, v) */
export const stileUVs = (u, v) => hexTaps(u, v).verts.map(([i, j]) => { const o = hash22(i, j); return [u + o[0], v + o[1]]; });

/* ---- TSL ---- */
/* T = three/tsl namespace; uv = tile UV node (vec2); dx, dy = screen gradients of that UV (dFdx / dFdy of the unshifted UV).
   Returns sample(tex) -> vec4 node: the stochastic-tiled, variance-preserving read of a THREE.Texture. The lattice maths is built once
   and shared by every map sampled with the same uv (colour, normal, orm stay registered to each other). */
export function stileSampler(T, uv, dx, dy) {
  const { vec2, vec3, float, floor, fract, abs, step, mix, dot, pow, sqrt, clamp, texture } = T;
  const s = vec2(uv.x.sub(uv.y.div(SQ3)), uv.y.mul(2 / SQ3)).div(STILE.CELL), b = floor(s), f = fract(s);
  const t = float(1).sub(f.x).sub(f.y), up = step(t, 0);/* 1 in the upper triangle of the cell */
  const hash = p => { const a = fract(vec3(p.x, p.y, p.x).mul(vec3(.1031, .1030, .0973))), q = a.add(dot(a, a.yzx.add(33.33))); return fract(q.xx.add(q.yz).mul(q.zy)); };
  const uvs = [b.add(up), b.add(vec2(1, 0)), b.add(vec2(0, 1))].map(p => uv.add(hash(p)));
  const w0 = [abs(t), mix(f.x, float(1).sub(f.y), up), mix(f.y, float(1).sub(f.x), up)].map(x => pow(x, STILE.SHARP)), sum = w0[0].add(w0[1]).add(w0[2]);
  const w = w0.map(x => x.div(sum)), gain = float(1).div(sqrt(w[0].mul(w[0]).add(w[1].mul(w[1])).add(w[2].mul(w[2]))));
  return tex => {
    const mean = texture(tex, uv).level(STILE.MEAN_LOD), tap = i => texture(tex, uvs[i]).grad(dx, dy).mul(w[i]);
    return clamp(tap(0).add(tap(1)).add(tap(2)).sub(mean).mul(gain).add(mean), 0, 1);
  };
}
