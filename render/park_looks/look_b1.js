/* render/park_looks/look_b1.js: look B1 混合 (#1056, owner 2026-11-30 09:02: hybrid, realistic broadcast look, not cartoon).
 * Part 1 = the realtime half: a day-game sun with soft shadows, a code-generated sky environment for image-based light, turf shader
 * (CC0 grass detail + view-dependent mowing checkerboard), textured infield dirt (CC0), code-drawn ad boards on the padded wall,
 * concrete stands, short instanced turf blades near the cameras (count adapted to the frame time), trees and far ridges in light haze.
 * Part 3: the static park (ground, wall, poles, stands, roofs, towers, scoreboard) is the baked GLB of bake.py, lit by its lightmap (sun shadow + sky AO,
 * TEXCOORD_1) instead of the shadow map; `&bake=0` or a failed load falls back to the part 1 realtime park. Players and crowd are not part of this look yet. */
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { texture, uv, positionWorld, normalWorld, cameraPosition, vec2, vec3, float, mix, dot, sin, cos, sign, abs, max, pow, normalize, smoothstep, length, attribute, positionLocal, uniform, time, distance, Fn, fract, floor, mod } from 'three/tsl';
import { mulberry32 } from '../../engine/rng.js';
import { placeTufts, nextBudget, wallU, WALL_R } from './tour.js';
import { WALL_H, NET } from './layout.js';
import { buildPark, paintField, startPage, PHONE } from './park.js';
import { seatCrowd, SHIRTS } from './crowd_seats.js';
import { NEAR, FAR, placeLayer, tuftGeometry, lodDist, TUFT_FLOATS, TUFT_COUNT, farFor, WIDEN, WIND, placePebbles, PEBBLE, PEBBLE_FLOATS, GROUND, GROUND_MEAN, HASH_P } from './turf.js';

/* field map colours (sRGB): one grass colour, the stripes come from the shader */
const PAL = { grass: '#3f7a2e', grass2: '#3f7a2e', dirt: '#a0683f', track: '#8c5c3a', chalk: '#f4f4ee' };
const COL = { surround: 0x2f5a26, pad: '#1e4630', trim: 0xe6c440, seats: 0x3d6aa8, roof: 0x8d939b, steel: 0x6b7178, board: 0x4a5058,
  skyTop: [.16, .36, .82], skyLow: [.62, .74, .92], haze: 0xb8c8dc, root: [.07, .16, .04], tip: [.22, .4, .12], leaf: [0x2f5a2a, 0x3b6630, 0x284f2a, 0x46703a], trunk: 0x4a3a2c };
const SUN_DIR = [.45, .62, .64], SUN_C = 0xfff2dd, SUN_I = 3.6, HEMI_I = .35, ENV_I = .7, HAZE = .0011, EXPOSURE = .9;
const MOW_W = 7.5, MOW_K = .055, MOW_VIEW = .5;       /* checkerboard cell m, stripe contrast, share of it that turns with the view */
const DETAIL = { grass: [.25, .399], dirt: [.35, .419] }; /* CC0 detail: tiles per m, sRGB mean luma of the image (assets/tex, measured) */
const LM_FLOOR = .12;   /* radiance floor under the lightmap: after the winding fix only hidden faces (undersides, wall ends) bake to 0; real shade still gets some sky light */
const BAKE = new URL('./bake/', import.meta.url).href, ROLE_C = { trim: COL.trim, roof: COL.roof, steel: COL.steel, board: COL.board };
const TRACK_AO = [WALL_R - 6, WALL_R, .32];           /* stand-in for the baked AO: darken the track toward the wall foot */
const TUFTS = PHONE ? [2000, 5000, 10000] : [4000, 14000, 30000], BLADES = 3, VPB = 6, BLADE_W = .012, TUFT_K = .45;  /* turf is short: tuft heights x TUFT_K */
const TREES = PHONE ? 140 : 260, SEED = 1056, ADS = ['雲端職棒', 'CLOUD BASEBALL', '雲端看台', 'CLOUDBALL.ORG'], AD_C = ['#f4f4ee', '#0d2a52', '#b3202a', '#f2c230'];
const tex = (n, rep, srgb) => { const t = new THREE.TextureLoader().load(new URL(`../../assets/tex/${n}.jpg`, import.meta.url).href); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(rep, rep); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };  /* detail maps stay raw (luma vs the measured sRGB mean) */

/* #1420 part 4: ground variation, the TSL mirror of turf.js dirtToneRaw / grassToneRaw (same hash, noise, constants; divided by
 * GROUND_MEAN). Off with &turf=0 (today's ground). ld = zoom-aware camera distance (uGroundLod = lodDist(1, fov), set per frame). */
const uGroundLod = uniform(1);
const tH21 = Fn(([q]) => { const p = fract(mod(q, HASH_P).mul(vec2(123.34, 456.21))).toVar(); p.addAssign(dot(p, p.add(45.32))); return fract(p.x.mul(p.y)); });
const tVn = Fn(([q]) => {
  const i = floor(q), f = fract(q), u = f.mul(f).mul(float(3).sub(f.mul(2)));
  const a = tH21(i), b = tH21(i.add(vec2(1, 0))), c = tH21(i.add(vec2(0, 1))), d = tH21(i.add(vec2(1, 1)));
  return a.add(b.sub(a).mul(u.x)).add(c.sub(a).mul(u.y)).add(a.sub(b).sub(c).add(d).mul(u.x).mul(u.y));
});
const tFbm = q0 => { let q = q0, s = float(0), a = .5; for (let i = 0; i < 4; i++) { s = s.add(tVn(q).mul(a)); q = q.mul(2.03).add(17); a *= .5; } return s.div(.9375); };
const swing = (amp, v) => float(1).add(v.mul(2).sub(1).mul(amp));   /* 1 + amp * (2v - 1) */
function groundVary(p) {
  const D = GROUND.dirt, G = GROUND.grass, nk = float(1).sub(smoothstep(GROUND.near[0], GROUND.near[1], distance(cameraPosition, positionWorld).mul(uGroundLod)));
  const fb = (o, sc) => tFbm(p.mul(sc).add(o));
  const dirt = swing(D.patch.amp, smoothstep(.25, .75, fb(D.patch.off, D.patch.scale)))
    .mul(float(1).sub(smoothstep(.55, .85, fb(D.damp.off, D.damp.scale)).mul(D.damp.amp)))
    .mul(swing(D.streak.amp, tFbm(vec2(p.x.mul(D.streak.scale[0]), p.y.mul(D.streak.scale[1])))))
    .mul(swing(nk.mul(D.grain.amp), tVn(p.mul(D.grain.scale[0])).mul(.5).add(tVn(p.mul(D.grain.scale[1])).mul(.5))));
  const grass = swing(G.patch.amp, smoothstep(.3, .7, fb(G.patch.off, G.patch.scale))).mul(swing(nk.mul(G.grain.amp), tVn(p.mul(G.grain.scale))));
  return { dirt: dirt.div(GROUND_MEAN.dirt), grass: grass.div(GROUND_MEAN.grass) };
}

/* ground: the field map x CC0 detail (grass or dirt by the map's own colour) x mowing checkerboard on the grass x track AO
 * (x the part 4 ground variation when `vary`) */
function groundMat(map, lm, vary) {
  const f = texture(map, uv()), p = positionWorld.xz, isG = smoothstep(.0, .05, f.g.sub(f.r));
  const LUMA = vec3(.2126, .7152, .0722), dG = dot(texture(tex('grass_c'), p.mul(DETAIL.grass[0])).rgb, LUMA).div(DETAIL.grass[1]);
  const dD = dot(texture(tex('dirt_c'), p.mul(DETAIL.dirt[0])).rgb, LUMA).div(DETAIL.dirt[1]);
  const cell = sign(sin(p.x.add(p.y).mul(Math.PI / MOW_W / Math.SQRT2))).mul(sign(sin(p.x.sub(p.y).mul(Math.PI / MOW_W / Math.SQRT2))));
  const view = abs(dot(normalize(cameraPosition.xz.sub(p)), vec2(Math.SQRT1_2, Math.SQRT1_2)));
  const mow = float(1).add(cell.mul(MOW_K).mul(float(1 - MOW_VIEW).add(view.mul(MOW_VIEW))));
  const ao = lm || float(1).sub(smoothstep(TRACK_AO[0], TRACK_AO[1], length(p)).mul(TRACK_AO[2]));   /* baked: the lightmap carries the track AO */
  const m = lm ? new THREE.MeshBasicNodeMaterial() : new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  const v = vary ? groundVary(p) : { dirt: float(1), grass: float(1) };
  m.colorNode = f.rgb.mul(mix(dD.mul(v.dirt), dG.mul(mow).mul(v.grass), isG)).mul(ao); return m;
}

/* padded wall with ad boards (code-drawn; mirrored because the arc is seen from inside) */
function wallMat(lm) {
  const c = document.createElement('canvas'); c.width = 4096; c.height = 72; const g = c.getContext('2d');
  g.fillStyle = COL.pad; g.fillRect(0, 0, c.width, c.height);
  for (let x = 0; x < c.width; x += 32) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, 0, 2, c.height); }   /* pad seams every 1.35 m */
  for (let i = 0, x = 60; x < c.width - 300; i++, x += 340) {
    g.fillStyle = AD_C[i % 4]; g.fillRect(x, 10, 250, 40); g.fillStyle = AD_C[(i + 1) % 4];
    g.font = 'bold 26px "Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ADS[i % 4], x + 125, 31, 236);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (lm) { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = texture(t, uv()).rgb.mul(lm); return m; }   /* baked: u is rewritten per vertex (wallU), already mirrored */
  t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; return new THREE.MeshStandardMaterial({ map: t, roughness: .8 });
}

/* baked static park: the GLB's materials are named by role; each is swapped for the look's own, lit by the lightmap (TEXCOORD_1 = uv1).
 * The bake holds irradiance / ref as sRGB grey (park_b1.json): radiance = lightmap x ref, albedo x radiance = the lit colour (diffuse, no sun light on top). */
async function bakedPark(map, vary) {
  const side = await (await fetch(BAKE + 'park_b1.json')).json(), lmTex = await new THREE.TextureLoader().loadAsync(BAKE + 'park_b1_lm.webp');
  lmTex.colorSpace = THREE.SRGBColorSpace; lmTex.flipY = false; lmTex.generateMipmaps = true; lmTex.anisotropy = 4;   /* glTF UVs run from the top-left */
  const lm = max(texture(lmTex, uv(1)).rgb.mul(side.ref), LM_FLOOR), glb = await new GLTFLoader().loadAsync(BAKE + 'park_b1.glb');
  const conc = tex('concrete_c', 0, 1), n = normalWorld.abs(), p = positionWorld, sum = n.x.add(n.y).add(n.z);   /* concrete: world-space triplanar, .5 tile/m */
  const tri = texture(conc, p.xz.mul(.5)).rgb.mul(n.y).add(texture(conc, p.xy.mul(.5)).rgb.mul(n.z)).add(texture(conc, p.zy.mul(.5)).rgb.mul(n.x)).div(sum);
  const MAT = { ground: groundMat(map, lm, vary), wall: wallMat(lm), stand: Object.assign(new THREE.MeshBasicNodeMaterial(), { colorNode: tri.mul(vec3(...new THREE.Color(COL.seats).toArray())).mul(lm) }) };
  for (const [r, c] of Object.entries(ROLE_C)) MAT[r] = Object.assign(new THREE.MeshBasicNodeMaterial(), { colorNode: vec3(...new THREE.Color(c).toArray()).mul(lm) });
  const root = new THREE.Group(); root.add(glb.scene);
  glb.scene.traverse(o => {
    if (!o.isMesh) return;
    const role = o.material.name, m = MAT[role]; if (!m) throw new Error('bake: unknown role ' + role);
    o.material = m; o.castShadow = true; o.receiveShadow = false;
    if (role === 'wall') { const P = o.geometry.attributes.position, U = o.geometry.attributes.uv;   /* ad boards: u from the arc, v from the height */
      for (let i = 0; i < P.count; i++) U.setXY(i, wallU(P.getX(i), P.getZ(i)), Math.min(1, P.getY(i) / WALL_H)); U.needsUpdate = true; }
  });
  return root;
}

/* code-generated equirect sky for image-based light: zenith blue, bright horizon, dark ground, a hot sun spot */
/* B3 crowd (#1056): seated fans from crowd_seats.js, two instanced meshes (bodies coloured per shirt, heads in a few skin tones), ~7k fans (half on phones). &crowd=0 = empty stands. */
function crowd() {
  const A = seatCrowd(PHONE ? 2 : 1, SEED), n = A.length / 6, g = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(.17, .14, .58, 6).translate(0, .6, -.04), M0(0xffffff), n), head = new THREE.InstancedMesh(new THREE.SphereGeometry(.11, 6, 5).translate(0, 1.04, 0), M0(0xffffff), n);
  for (let i = 0; i < n; i++) {
    const [x, y, z, yaw, sh, sc] = A.subarray(i * 6, i * 6 + 6);
    m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(sc, sc, sc)); body.setMatrixAt(i, m4); head.setMatrixAt(i, m4);
    body.setColorAt(i, c.setHex(SHIRTS[sh])); head.setColorAt(i, c.setHex(SKIN[(i * 7 + sh) % SKIN.length]));
  }
  g.add(body, head); g.traverse(o => { o.frustumCulled = false; o.castShadow = false; }); return g;
}
const M0 = col => new THREE.MeshStandardMaterial({ color: col, roughness: .9 }), SKIN = [0xf1c9a5, 0xd9a27a, 0xb8825a, 0x8a5a3c, 0x5e3b27];

function envTex() {
  const W = 128, H = 64, d = new Float32Array(W * H * 4), s = new THREE.Vector3(...SUN_DIR).normalize();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = (i / W) * Math.PI * 2, ph = (.5 - j / H) * Math.PI, v = new THREE.Vector3(Math.cos(ph) * Math.sin(th), Math.sin(ph), Math.cos(ph) * Math.cos(th)), k = (j * W + i) * 4;
    const up = Math.max(v.y, 0), c = v.y < 0 ? [.08, .1, .06] : COL.skyLow.map((a, n) => a + (COL.skyTop[n] - a) * Math.sqrt(up)), sun = Math.max(v.dot(s), 0) ** 400 * 60;
    d.set([c[0] + sun, c[1] + sun * .95, c[2] + sun * .85, 1], k);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true; return t;
}

/* short turf blades near the plate: one merged mesh, both windings with normals up (a DoubleSide back face goes black, as game.js found) */
function turf() {
  const T = placeTufts(TUFTS[2]), n = TUFTS[2] * BLADES * VPB, P = new Float32Array(n * 3), C = new Float32Array(n * 3), N = new Float32Array(n * 3);
  let v = 0;
  for (let t = 0; t < TUFTS[2]; t++) {
    const [x, z, yaw, h0, tint] = T.subarray(t * 5, t * 5 + 5), h = h0 * TUFT_K;
    for (let b = 0; b < BLADES; b++) {
      const a = yaw + b * 2.1, ca = Math.cos(a) * BLADE_W, sa = Math.sin(a) * BLADE_W, k = .8 + .4 * tint, A = [x - ca, 0, z - sa, 0], B = [x + ca, 0, z + sa, 0], Tp = [x + sa * 2, h, z - ca * 2, 1];
      for (const [px, py, pz, s] of [A, B, Tp, B, A, Tp]) { P.set([px, py, pz], v * 3); N.set([0, 1, 0], v * 3); C.set(COL.root.map((r, i) => (r + (COL.tip[i] - r) * s) * k), v * 3); v++; }
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); mesh.receiveShadow = true; mesh.frustumCulled = false;
  return { mesh, set: k => geo.setDrawRange(0, k * BLADES * VPB) };
}

/* #1420 part 2: real grass. Two instanced tuft layers from turf.js (near = fine 3-blade tufts, far = wide 1-triangle tufts), drawn in
 * TSL (runs on WebGPU and the WebGL fallback). Per tuft: x, z, yaw, height (aP) and tint, dry (aC). The shader mirrors turf.js:
 * zoom-aware distance (lodDist via uLod = lodDist(1, fov)), layer fade, blade widening 3.5 % per lod metre, slow wind on t^2.
 * Normals straight up (lit like the ground); root = the turf's dark green, tip lighter, dry patches toward straw. &turf=0 = the old short blades. */
const GRASS_LIN = new THREE.Color(PAL.grass).toArray(), TUFT_TONE = [.8, 1.45];   /* root = ground colour (linear) x .8, tip x 1.45 */
const DRY = [1.5, 1.15, .7], DRY_K = .45;   /* dry tips: warmer, at most this share */
/* both windings instead of DoubleSide: a DoubleSide back face flips the up normal and goes black (as game.js found) */
const both = idx => { const o = new Uint16Array(idx.length * 2); o.set(idx); for (let i = 0; i < idx.length; i += 3) o.set([idx[i], idx[i + 2], idx[i + 1]], idx.length + i); return new THREE.BufferAttribute(o, 1); };
function realTurf() {
  const C = PHONE ? TUFT_COUNT.phone : TUFT_COUNT.desktop, uLod = uniform(1), meshes = [];
  for (const L of [NEAR, FAR]) {
    const max = (L === NEAR ? C.near : C.far)[2], T = placeLayer(L, max), n = T.length / TUFT_FLOATS, P = new Float32Array(n * 4), A = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const o = i * TUFT_FLOATS; P.set([T[o], T[o + 1], T[o + 2], T[o + 3]], i * 4); A.set([T[o + 4], T[o + 5]], i * 2); }
    const g = tuftGeometry(L), geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3)); geo.setAttribute('tt', new THREE.BufferAttribute(g.t, 1));
    geo.setAttribute('normal', new THREE.BufferAttribute(g.pos.map((v, i) => i % 3 === 1 ? 1 : 0), 3)); geo.setIndex(both(g.idx));
    geo.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(A, 2)); geo.instanceCount = n;
    const aP = attribute('aP', 'vec4'), aC = attribute('aC', 'vec2'), t = attribute('tt', 'float'), p = positionLocal, c = cos(aP.z), s = sin(aP.z);
    const ld = distance(cameraPosition, vec3(aP.x, 0, aP.y)).mul(uLod), [o0, o1, i0, i1] = L.fade;
    const k = aP.w.mul(float(1).sub(smoothstep(o0, o1, ld))).mul(smoothstep(i0, i1, ld)), wide = float(1).add(ld.mul(WIDEN));
    const wv = sin(time.mul(WIND.f[0]).add(aP.x.mul(.35)).add(aP.y.mul(.27))).add(sin(time.mul(WIND.f[1]).add(aP.x.mul(1.1)).sub(aP.y.mul(.8))).mul(.5)).mul(t.mul(t)).mul(aP.w).mul(WIND.amp);
    const rx = p.x.mul(c).sub(p.z.mul(s)).mul(wide).mul(k), rz = p.x.mul(s).add(p.z.mul(c)).mul(wide).mul(k);
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    m.positionNode = vec3(rx.add(aP.x).add(wv.mul(WIND.dir[0])), p.y.mul(k), rz.add(aP.y).add(wv.mul(WIND.dir[1])));
    m.colorNode = mix(vec3(...GRASS_LIN).mul(TUFT_TONE[0]), vec3(...GRASS_LIN).mul(TUFT_TONE[1]), t).mul(mix(vec3(1), vec3(...DRY), aC.y.mul(t).mul(DRY_K))).mul(aC.x);
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; meshes.push({ mesh, geo, n });
  }
  const set = near => { meshes[0].geo.instanceCount = Math.min(meshes[0].n, near); meshes[1].geo.instanceCount = Math.min(meshes[1].n, farFor(near, C)); };
  return { group: new THREE.Group().add(...meshes.map(o => o.mesh)), set, uLod, min: C.near[0], start: C.near[1], max: C.near[2], far: () => meshes[1].geo.instanceCount };
}

/* #1420 part 3: a few thousand instanced pebbles on the infield dirt (turf.js placePebbles), squashed low-poly stones in red-brown
 * greys, receiving the sun shadow. On with the real turf (&turf=0 drops them too). */
const PEBBLE_TINT = [1.15, .85, .75], PEBBLE_FLAT = .7;
function pebbles() {
  const T = placePebbles(PHONE ? PEBBLE.count.phone : PEBBLE.count.desktop), n = T.length / PEBBLE_FLOATS, o = new THREE.Object3D(), c = new THREE.Color();
  const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: .95 }), n);
  for (let i = 0; i < n; i++) {
    const [x, z, yaw, s, st, v] = T.subarray(i * PEBBLE_FLOATS, (i + 1) * PEBBLE_FLOATS);
    o.position.set(x, s * PEBBLE_FLAT * .4, z); o.rotation.set(0, yaw, 0); o.scale.set(s * st, s * PEBBLE_FLAT, s * (3 - st)); o.updateMatrix();
    m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setRGB(v * PEBBLE_TINT[0], v * PEBBLE_TINT[1], v * PEBBLE_TINT[2]));
  }
  m.receiveShadow = true; m.castShadow = false; m.frustumCulled = false; return m;
}

/* trees beyond the outfield (trunk + three leaf blobs, merged, instanced with a tint) and a far ridge in the haze */
function trees() {
  const parts = [new THREE.CylinderGeometry(.3, .5, 4, 6).translate(0, 2, 0)], o = new THREE.Object3D(), rnd = mulberry32(SEED + 1), c = new THREE.Color(), pos = [], nrm = [], cols = [];
  for (const [x, y, z, r] of [[0, 5.4, 0, 2.6], [1.3, 4.6, .6, 1.8], [-1.1, 4.8, -.5, 2]]) parts.push(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
  parts.forEach((g, i) => { const q = g.toNonIndexed(), k = new THREE.Color(i ? 0xffffff : COL.trunk); pos.push(...q.attributes.position.array); nrm.push(...q.attributes.normal.array); for (let j = 0; j < q.attributes.position.count; j++) cols.push(k.r, k.g, k.b); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), TREES);
  for (let i = 0; i < TREES; i++) {
    const a = (rnd() - .5) * Math.PI * (i < TREES * .7 ? .9 : 2), r = 128 + rnd() ** 1.5 * 110;
    o.position.set(Math.sin(a) * r, 0, -Math.cos(a) * r); o.scale.setScalar(1 + rnd() * 1.2); o.rotation.y = rnd() * 6; o.updateMatrix();
    m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setHex(COL.leaf[i % 4]).multiplyScalar(.85 + rnd() * .3));
  }
  m.castShadow = m.receiveShadow = true; return m;
}
function ridge(r, h0, h1, seed, cLow, cTop) {   /* closed strip: foot at r, crest at r + 50, back down at r + 110; normals up (no facets) */
  const rnd = mulberry32(seed), N = 120, hs = [], pos = [], col = [], lo = new THREE.Color(cLow), hi = new THREE.Color(cTop);
  for (let i = 0; i < N; i++) hs.push(h0 + (h1 - h0) * rnd());
  const hAt = i => (2 * hs[(i + N) % N] + hs[(i + 1) % N] + hs[(i - 1 + N) % N]) / 4, pt = (i, rr, y) => { const t = i / N * Math.PI * 2; return [Math.sin(t) * rr, y, -Math.cos(t) * rr]; };
  for (let i = 0; i < N; i++) for (const [ra, rb, ka] of [[r, r + 50, 0], [r + 50, r + 110, 1]]) {
    const ya = j => ka ? hAt(j) : -2, yb = j => ka ? -2 : hAt(j), q = [pt(i, ra, ya(i)), pt(i + 1, ra, ya(i + 1)), pt(i, rb, yb(i)), pt(i + 1, rb, yb(i + 1))];
    for (const j of [0, 2, 1, 1, 2, 3]) { pos.push(...q[j]); const c = lo.clone().lerp(hi, (j < 2) === !ka ? 0 : 1); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => i % 3 === 1 ? 1 : 0), 3));
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
}

export async function start(hud) {
  const scene = new THREE.Scene(), map = paintField(PAL), M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .85, ...o });
  const real = new URLSearchParams(location.search).get('turf') !== '0';
  let baked = null; if (new URLSearchParams(location.search).get('bake') !== '0') try { baked = await bakedPark(map, real); } catch (e) { console.warn('baked park failed, realtime park:', e); }
  const out = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), M(COL.surround, { roughness: 1, map: tex('grass_c', 400, 1) }));   /* the surround beyond the field map */
  out.rotation.x = -Math.PI / 2; out.position.y = -.05; out.receiveShadow = true;
  const net = new THREE.Mesh(new THREE.PlaneGeometry(NET[0], NET[1]), new THREE.MeshBasicMaterial({ color: 0xdde2ea, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide })); net.position.set(0, NET[1] / 2, NET[2]);
  if (baked) scene.add(baked, out, net); else scene.add(buildPark({ ground: groundMat(map, null, real), surround: M(COL.surround, { roughness: 1, map: tex('grass_c', 400, 1) }), wall: wallMat(), trim: M(COL.trim, { roughness: .5 }),
    stand: M(COL.seats, { map: tex('concrete_c', .5, 1) }), roof: M(COL.roof, { metalness: .5, roughness: .55 }), steel: M(COL.steel, { metalness: .6, roughness: .5 }), board: M(COL.board),
    net: new THREE.MeshBasicMaterial({ color: 0xdde2ea, transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }) }));
  const G = real ? realTurf() : turf();
  const [bMin, bMax] = real ? [G.min, G.max] : [TUFTS[0], TUFTS[2]]; let budget = real ? G.start : TUFTS[1], cam = null; G.set(budget);
  if (new URLSearchParams(location.search).get('crowd') !== '0') scene.add(crowd());
  if (real) scene.add(pebbles());
  scene.add(real ? G.group : G.mesh, trees(), ridge(320, 25, 60, SEED + 2, 0x4c6a50, 0x6f8aa0), ridge(480, 60, 130, SEED + 3, 0x7e93ab, 0x9fb1c6));
  const sd = normalize(vec3(...SUN_DIR)), dir = normalize(positionWorld), skyM = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false });
  skyM.colorNode = mix(vec3(...COL.skyLow), vec3(...COL.skyTop), pow(max(dir.y, 0), .5)).add(vec3(1, .95, .85).mul(pow(max(dot(dir, sd), 0), 64)));
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyM));
  scene.environment = envTex(); scene.environmentIntensity = ENV_I; scene.fog = new THREE.FogExp2(COL.haze, HAZE);
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x3a4a2a, HEMI_I));
  const sun = new THREE.DirectionalLight(SUN_C, SUN_I); sun.position.set(...SUN_DIR.map(v => v * 260)); sun.castShadow = true;
  const sc = sun.shadow.camera; sc.left = sc.bottom = -170; sc.right = sc.top = 170; sc.near = 20; sc.far = 600;
  sun.shadow.mapSize.setScalar(baked ? 1024 : PHONE ? 1024 : 2048);   /* baked: the map only shades blades and trees */ sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 3; scene.add(sun, sun.target);
  const page = await startPage(scene, { exposure: EXPOSURE, shadowType: THREE.PCFSoftShadowMap,
    tick: () => { if (real && cam) G.uLod.value = uGroundLod.value = lodDist(1, cam.fov); },
    adapt: ms => { budget = nextBudget(budget, ms, bMin, bMax); G.set(budget); },
    hud: m => hud(real ? `每格 ${m.ms.toFixed(1)} ms・草叢 近 ${(budget / 1000).toFixed(0)}k 遠 ${(G.far() / 1000).toFixed(0)}k` : `每格 ${m.ms.toFixed(1)} ms・草 ${(budget * BLADES / 1000).toFixed(0)}k 片`) });
  cam = page.cam; return page;
}
