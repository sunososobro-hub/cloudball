/* #1421 part 16 (A, cloth folds): render/folds.js foldHeight as a TSL node, applied to the jersey and pants materials as a bump on the normal.
 * Same bands and constants as folds.js (FOLD), evaluated per pixel on positionGeometry (the bind-pose position, so the folds ride the skinned
 * body), then the normal is tilted by the screen-space slope of that height (Mikkelsen bump: dFdx/dFdy of height and view position, no UVs).
 * The bump sits on top of the material's own normal (fabric weave normalMap when present). It fades out once a pixel covers more than a few
 * millimetres, so the broadcast shot never shimmers. ?off=folds keeps today's materials.
 * #1678 part 11: with the baked map loaded the kit uses applyKitBake (end of this file) instead; the bands are the fallback (?off=kitbake). */
import * as THREE from 'three/webgpu';
import { FOLD } from './folds.js';
import { CLOTH_FOLD_ATTR, CLOTH_FOLD_GAIN, SIMFOLDS_OFF } from './cloth_folds.js';
import { KIT_AO_ATTR, KIT_AO_STRENGTH, KITAO_OFF } from './kit_ao.js';

export const FOLD_FADE = { from: .003, to: .009 };   /* metres per pixel: full bump below `from`, none above `to` (shortest fold wave .028 m) */
const OFF = (() => { try { return (new URLSearchParams(location.search).get('off') || '').split(',').includes('folds') } catch (e) { return false } })();
const TAU = 2 * Math.PI, DONE = new WeakSet();   /* a WeakSet, not userData: clones copy userData but not the node */

/* bump(d, half) of folds.js: (1 - u^2)^2 inside |u| < 1, else 0 */
const bumpN = (T, d, half) => { const u = T.div(d, half), w = T.max(T.sub(1, u.mul(u)), 0); return w.mul(w) };
const side = (T, x, J, k) => T.select(x.lessThan(0), T.vec3(...J[k + 'L']), T.vec3(...J[k + 'R']));

export function foldHeightNode(T, p, kind, J, sel) {
  /* #1465 D1(b) step 3: one draw for jersey + pants; sel (0 jersey, 1 pants per vertex, players.js slot channel 3) picks the bands */
  if (kind === 'jersey+pants') return T.mix(foldHeightNode(T, p, 'jersey', J), foldHeightNode(T, p, 'pants', J), sel || T.float(0));
  const x = p.x, y = p.y, z = p.z;
  if (kind === 'pants') {
    const K = FOLD.knee, B = FOLD.brk, kn = side(T, x, J, 'kn'), a = T.atan(z.sub(kn.z), x.sub(kn.x)), ck = kn.y.add(K.up);
    /* #1421 part 21: ring() of folds.js: depth varies around the leg, second harmonic, right leg phase-shifted */
    const ring = (R, d, tw) => bumpN(T, d, R.half).mul(R.amp).mul(T.sub(1, T.sub(1, T.cos(a.sub(R.face))).mul(R.deep / 2)))
      .mul(T.sin(d.mul(TAU / R.wave).add(tw.mul(R.twist)).add(T.sin(a.mul(2)).mul(R.h2)).add(T.select(x.lessThan(0), T.float(0), T.float(R.lr)))));
    return ring(K, y.sub(ck), T.sin(a)).add(ring(B, y.sub(B.y), T.cos(a)));
  }
  if (kind !== 'jersey') return T.float(0);
  const W = FOLD.waist, P = FOLD.pit, S = FOLD.sleeve, pel = J.pelvis;
  const y0 = pel[1] + W.from, y1 = pel[1] + W.to, mid = (y0 + y1) / 2, half = (y1 - y0) / 2;
  const a = T.atan(z.sub(pel[2]), x.sub(pel[0])), rel = T.clamp(y.sub(y0).div(y1 - y0), 0, 1);
  const hw = bumpN(T, y.sub(mid), half).mul(T.sub(1, rel.mul(.5))).mul(W.amp).mul(T.sin(a.mul(W.n).add(y.sub(y0).mul(W.skew))));
  const sh = side(T, x, J, 'sh'), el = side(T, x, J, 'el'), ax = el.sub(sh), L2 = ax.dot(ax), t = p.sub(sh).dot(ax).div(L2);
  const tm = (S.from + S.to) / 2, hs = bumpN(T, t.sub(tm), (S.to - S.from) / 2).mul(S.amp).mul(T.sin(t.mul(L2.sqrt()).mul(TAU / S.wave)));
  const shx = T.abs(sh.x), ax0 = T.abs(x), ym = sh.y.sub((P.below - P.above) / 2), ih = (P.below + P.above) / 2;
  const hp = bumpN(T, y.sub(ym), ih).mul(bumpN(T, shx.sub(ax0), shx.sub(P.inner))).mul(P.amp).mul(T.sin(y.add(ax0.mul(P.slope)).mul(TAU / P.wave)));
  return hw.add(T.select(ax0.greaterThan(shx), hs, hp));
}

/* Normal (view space) = the material's own normal tilted by the fold height's screen-space slope */
export function foldNormalNode(T, kind, J, sel) {
  /* #1421 part 25: plus the cloth sim's own folds, per vertex (render/cloth_folds.js; meshes without the attribute read 0) */
  const ha = foldHeightNode(T, T.positionGeometry, kind, J, sel), h = SIMFOLDS_OFF ? ha : ha.add(T.attribute(CLOTH_FOLD_ATTR, 'float').mul(CLOTH_FOLD_GAIN));
  const n = T.materialNormal, pos = T.positionView;
  const dpx = T.dFdx(pos), dpy = T.dFdy(pos), mpp = T.max(T.length(dpx), T.length(dpy));
  const hf = h.mul(T.sub(1, T.smoothstep(FOLD_FADE.from, FOLD_FADE.to, mpp)));
  const r1 = T.cross(dpy, n), r2 = T.cross(n, dpx), det = T.dot(dpx, r1).mul(T.faceDirection);
  const grad = T.sign(det).mul(r1.mul(T.dFdx(hf)).add(r2.mul(T.dFdy(hf))));
  return T.normalize(T.abs(det).mul(n).sub(grad));
}

/* #1421 part 20: three r186 keys a program by the material's plain values only; a node property (normalNode) counts as '{}' whatever it holds.
 * kit.pants is a clone of kit.jersey with the same values, so on the body mesh (same geometry, same skeleton) both got one cache key and the
 * pants drew with the jersey's program: no knee rings, no break. The fold kind joins the material's program key, so each kind compiles its own. */
export const foldCacheKey = (base, kind) => base + '|folds:' + kind;

/* applyFolds(material, kind, J): once per material; later calls (or ?off=folds) do nothing. Returns true when the bump was added. */
export function applyFolds(m, kind, J, sel) {
  if (OFF || !m || !J || DONE.has(m)) return false;
  const base = m.customProgramCacheKey.bind(m);
  DONE.add(m); m.normalNode = foldNormalNode(THREE.TSL, kind, J, sel); m.customProgramCacheKey = () => foldCacheKey(base(), kind); m.needsUpdate = true; return true;
}

/* #1678 part 1: the uniform's baked occlusion (render/kit_ao.js) dims the material's ambient light; once per material, independent of
 * ?off=folds. A mesh without the attribute reads 0 = open. Joins the program key like the folds do (a node property is not in three's key). */
const AO_DONE = new WeakSet(), AO_NODES = new WeakSet();   /* a clone carries the node but not the key: it is keyed again, a foreign aoNode is left alone */
export function applyKitAO(m) {
  if (KITAO_OFF || !m || AO_DONE.has(m) || (m.aoNode && !AO_NODES.has(m.aoNode))) return false;
  const T = THREE.TSL, base = m.customProgramCacheKey.bind(m);
  if (!m.aoNode) { m.aoNode = T.sub(1, T.clamp(T.attribute(KIT_AO_ATTR, 'float'), 0, 1).mul(KIT_AO_STRENGTH)); AO_NODES.add(m.aoNode) }
  AO_DONE.add(m); m.customProgramCacheKey = () => base() + '|kitao'; m.needsUpdate = true; return true;
}

/* #1678 part 11: the baked uniform (assets/tools/kit_bake.py, one texture over the kit UVs): R, G = the fold normal in tangent space (+y up), B = occlusion
 * (1 = open, ambient light only). It takes the place of applyFolds + applyKitAO on a material, never on top of them. The fabric weave (the material's own
 * normalMap) is added at KIT_BAKE.weave tiles per UV unit; mip maps fade both with distance. Vertices off the kit sit at uv (0, 0), a flat, open texel. */
export const KIT_BAKE = { gain: 1, weave: 14 };
const xyOf = (T, c) => c.xy.mul(2).sub(1);
export function applyKitBake(m, tex, kind = 'kit') {   /* kind: materials whose other nodes differ (pairMat's slot channel) need their own program key, see foldCacheKey */
  if (OFF || !m || !tex || DONE.has(m)) return false;
  const T = THREE.TSL, base = m.customProgramCacheKey.bind(m), uv = T.uv(), t = T.texture(tex, uv), f = xyOf(T, t).mul(KIT_BAKE.gain);
  const z = T.sqrt(T.max(T.sub(1, f.dot(f)), .05)), xy = m.normalMap ? f.add(xyOf(T, T.texture(m.normalMap, uv.mul(KIT_BAKE.weave))).mul(m.normalScale.x)) : f;
  DONE.add(m); m.normalNode = T.normalMap(T.vec3(xy, z).normalize().mul(.5).add(.5)); m.aoNode = t.z; AO_DONE.add(m); AO_NODES.add(m.aoNode);
  m.customProgramCacheKey = () => base() + '|kitbake:' + kind; m.needsUpdate = true; return true;
}
