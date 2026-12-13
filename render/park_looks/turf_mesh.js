/* render/park_looks/turf_mesh.js (#1420 part 6): the real-grass tuft meshes, shared by look B1 (look_b1.js) and the game ground
 * (render/game.js, imported on demand). Moved out of look_b1.js unchanged except for the parameters: `phone` picks the count table,
 * `grass` is the turf's linear RGB (root = x TUFT_TONE[0], tip = x TUFT_TONE[1]). Pure placement and numbers stay in turf.js.
 * Two instanced tuft layers (near = fine 3-blade tufts, far = wide 1-triangle tufts), drawn in TSL (runs on WebGPU and the WebGL
 * fallback). Per tuft: x, z, yaw, height (aP) and tint, dry, ground (aC; part 13: turf.js tuftGround). The shader mirrors turf.js: zoom-aware distance (lodDist via
 * uLod = lodDist(1, fov)), layer fade, blade widening 3.5 % per lod metre, slow wind on t^2. Normals straight up (lit like the
 * ground); root = the turf's dark green, tip lighter, dry patches toward straw. */
import * as THREE from 'three/webgpu';
import { vec2, vec3, float, int, mix, max, min, sin, cos, smoothstep, attribute, positionLocal, uniform, uniformArray, varying, time, distance, cameraPosition, normalViewGeometry, texture } from 'three/tsl';
import { NEAR, FAR, EDGE, EDGE_MAX, placeEdge, edgeFor, placeLayer, tuftGeometry, TUFT_FLOATS, TUFT_COUNT, farFor, WIDEN, WIND, TINT_FLOOR, FIG_MAX, FIG_FLOATS, packFigs, FIG_BIN, binFigs, LIP } from './turf.js';
export { lodDist, gameTurfNear, gameTurf } from './turf.js';

export const TUFT_TONE = [.8, 1.45];   /* root = ground colour (linear) x .8, tip x 1.45 */
const DRY = [1.5, 1.15, .7], DRY_K = .45;   /* dry tips: warmer, at most this share */
/* #1465 B: one winding + DoubleSide (was both windings in the index = every blade rasterised twice). A DoubleSide back face
 * negates normalView (three negateOnBackSide) and went black; normalNode = normalViewGeometry is the up normal un-negated, so both
 * sides light like the ground. `?off=tuft1side` (dev site only, as game.js OFF) = the old doubled index, for an A/B on a real GPU. */
export const TUFT_ONE_SIDE = !(typeof window !== 'undefined' && window.SITE && window.SITE.dev && /[?&]off=[^&]*\btuft1side\b/.test(location.search));
export const FIG_BINNED = !(typeof window !== 'undefined' && window.SITE && window.SITE.dev && /[?&]off=[^&]*\bfigbin\b/.test(location.search));
const both = idx => { const o = new Uint16Array(idx.length * 2); o.set(idx); for (let i = 0; i < idx.length; i += 3) o.set([idx[i], idx[i + 2], idx[i + 1]], idx.length + i); return new THREE.BufferAttribute(o, 1); };
const oneSide = idx => new THREE.BufferAttribute(Uint16Array.from(idx), 1);
/* part 7: `gain` (vec3 node) and `even` (float node) = the park's turf uniforms (game.js turfU), so a park change recolours the tufts
 * without a recompile; tint = max(TINT_FLOOR, mix(tint, 1, even)) as turf.js tuftTint. Look B1 passes neither (gain 1, even 0). */
/* part 8: `figs(list)` = the figures' contact patches ([x, z, radius, alpha], turf.js packFigs) shade the tufts under them (figFall,
 * per vertex, shared by both layers); look B1 has no figures and never calls it (all alpha 0 = no change). */
/* #1619 part 2: `lip` (the game, while the ground draws the grass/clay step) = the edge layer stands right up to the infield clay line with
 * a dense rim (turf.js placeEdge `rim`) and is raised by LIP.H onto the turf top the ground shader draws. Look B1 passes none. */
export function realTurf({ phone = false, grass, gain = vec3(1), even = float(0), lip = false }) {
  const C = phone ? TUFT_COUNT.phone : TUFT_COUNT.desktop, uLod = uniform(1), meshes = [];
  /* uFigs has FIG_MAX + 1 entries: the last (FIG_HIDDEN) stays hidden and is what an empty bin slot points at */
  const figBuf = packFigs([]), uFigs = uniformArray(Array.from({ length: FIG_MAX + 1 }, () => new THREE.Vector4(0, 0, 1, 0)), 'vec4');
  const fall = (f, x, z) => { const u = distance(vec2(x, z), f.xy).div(f.z); return float(1).sub(f.w.mul(max(float(0), min(float(1).sub(u.mul(.3 / .45)), float(1).sub(u).mul(.7 / .55))))); };
  /* #1465 B item 1: 4 binned figures per tuft (turf.js binFigs: one nearest RGBA8 texel of the cell = 4 figure indices) instead of
   * all FIG_MAX; `?off=figbin` (dev site) = the old full loop */
  const { n: BN, cell: BC, x0: BX, z0: BZ } = FIG_BIN, binBuf = binFigs(figBuf);
  const binTex = new THREE.DataTexture(binBuf, BN, BN, THREE.RGBAFormat, THREE.UnsignedByteType);
  binTex.magFilter = binTex.minFilter = THREE.NearestFilter; binTex.generateMipmaps = false; binTex.needsUpdate = true;
  const figShade = (x, z) => {
    let s = float(1);
    if (!FIG_BINNED) { for (let i = 0; i < FIG_MAX; i++) s = s.mul(fall(uFigs.element(i), x, z)); return s; }
    const id = texture(binTex, vec2(x.sub(BX), z.sub(BZ)).div(BC * BN)).level(0).mul(255).round();
    for (const c of ['x', 'y', 'z', 'w']) s = s.mul(fall(uFigs.element(int(id[c])), x, z));
    return s; };
  /* part 11: a third layer, EDGE (turf.js placeEdge: the hero zone first, then the dirt-edge band), same shader */
  for (const L of [NEAR, FAR, EDGE]) {
    const T = L === EDGE ? placeEdge(EDGE_MAX[phone ? 'phone' : 'desktop'], undefined, lip) : placeLayer(L, (L === NEAR ? C.near : C.far)[2]), n = T.length / TUFT_FLOATS, P = new Float32Array(n * 4), A = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const o = i * TUFT_FLOATS; P.set([T[o], T[o + 1], T[o + 2], T[o + 3]], i * 4); A.set([T[o + 4], T[o + 5], T[o + 6]], i * 3); }
    const g = tuftGeometry(L), geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); geo.setAttribute('tt', new THREE.BufferAttribute(g.t, 1));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.pos.map((v, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setIndex(TUFT_ONE_SIDE ? oneSide(g.idx) : both(g.idx));
    geo.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(A, 3)); geo.instanceCount = n;
    const aP = attribute('aP', 'vec4'), aC = attribute('aC', 'vec3'), t = attribute('tt', 'float'), p = positionLocal, c = cos(aP.z), s = sin(aP.z);
    const ld = distance(cameraPosition, vec3(aP.x, 0, aP.y)).mul(uLod), [o0, o1, i0, i1] = L.fade;
    const k = aP.w.mul(float(1).sub(smoothstep(o0, o1, ld))).mul(smoothstep(i0, i1, ld)), wide = float(1).add(ld.mul(WIDEN));
    const wv = sin(time.mul(WIND.f[0]).add(aP.x.mul(.35)).add(aP.y.mul(.27))).add(sin(time.mul(WIND.f[1]).add(aP.x.mul(1.1)).sub(aP.y.mul(.8))).mul(.5)).mul(t.mul(t)).mul(aP.w).mul(WIND.amp);
    const rx = p.x.mul(c).sub(p.z.mul(s)).mul(wide).mul(k), rz = p.x.mul(s).add(p.z.mul(c)).mul(wide).mul(k);
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    if (TUFT_ONE_SIDE) { m.side = THREE.DoubleSide; m.normalNode = normalViewGeometry; }
    m.positionNode = vec3(rx.add(aP.x).add(wv.mul(WIND.dir[0])), p.y.mul(k), rz.add(aP.y).add(wv.mul(WIND.dir[1])));
    m.colorNode = mix(vec3(...grass).mul(TUFT_TONE[0]), vec3(...grass).mul(TUFT_TONE[1]), t).mul(mix(vec3(1), vec3(...DRY), aC.y.mul(t).mul(DRY_K))).mul(max(float(TINT_FLOOR), mix(aC.x, float(1), even))).mul(aC.z).mul(gain).mul(varying(figShade(aP.x, aP.y)));
    const mesh = new THREE.Mesh(geo, m); if (lip && L === EDGE) mesh.position.y = LIP.H; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; meshes.push({ mesh, geo, n });
  }
  /* look B1: set(near) (far and edge follow); the game: set(near, far, edge) from turf.js gameTurf */
  const set = (near, far = farFor(near, C), edge = edgeFor(near, C, phone)) => [near, far, edge].forEach((v, i) => { meshes[i].geo.instanceCount = Math.max(0, Math.min(meshes[i].n, v)); });
  const figs = list => { packFigs(list, figBuf); for (let i = 0; i < FIG_MAX; i++) uFigs.array[i].fromArray(figBuf, i * FIG_FLOATS);
    if (!FIG_BINNED) return; const prev = binBuf.slice(); binFigs(figBuf, binBuf); if (binBuf.some((v, i) => v !== prev[i])) binTex.needsUpdate = true; };
  return { group: new THREE.Group().add(...meshes.map(o => o.mesh)), set, figs, uLod, min: C.near[0], start: C.near[1], max: C.near[2], far: () => meshes[1].geo.instanceCount, edge: () => meshes[2].geo.instanceCount };
}

