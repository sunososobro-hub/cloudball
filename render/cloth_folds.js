/* #1421 part 25 (A, cloth folds from the sim): assets/cloth_folds.b64.txt holds, per pack vertex, the fold height the Blender cloth pass
 * (assets/tools/cloth_pass.py) made but the push-out-only write-back dropped (inward folds, the part above the cap), high-passed so only
 * fold-scale detail is left. Geometry carries the silhouette; this height rides on the kit's fold bump (render/folds_tsl.js) as the
 * vertex attribute `clothFold`, so the jersey and pants show where the simulated cloth creased. Pure: no three.js, no DOM.
 * Format: base64 of 'CBF1', u32 vertex count, f32 metres per step, then one int8 per vertex. ?off=simfolds = the analytic folds only. */
export const CLOTH_FOLD_ATTR = 'clothFold';
export const CLOTH_FOLD_GAIN = 1;   /* sim heights as measured (p95 1 mm, max 5.5 mm on the normal build); the analytic bands keep their own amps */
export const SIMFOLDS_OFF = (() => { try { return (new URLSearchParams(location.search).get('off') || '').split(',').includes('simfolds') } catch (e) { return false } })();

/* b64 text -> Float32Array of n heights (m), or null when the file is missing, malformed or made for another vertex count */
export function decodeClothFolds(b64, n) {
  if (typeof b64 !== 'string' || !b64.trim()) return null;
  let bin; try { bin = atob(b64.trim()) } catch (e) { return null }
  if (bin.length < 12 || bin.slice(0, 4) !== 'CBF1') return null;
  const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const dv = new DataView(u8.buffer), cnt = dv.getUint32(4, true), q = dv.getFloat32(8, true);
  if (cnt !== n || bin.length !== 12 + cnt || !(q > 0)) return null;
  const h = new Float32Array(n), s = new Int8Array(u8.buffer, 12, cnt);
  for (let i = 0; i < n; i++) h[i] = s[i] * q;
  return h;
}

/* The pack grows by UV seam copies at load (players.js joinSkinUV: vertex n0 + e copies seam[e]); a copy takes its source's height */
export function growClothFolds(h, seam, n0) {
  if (!h || !seam || !seam.length) return h;
  const g = new Float32Array(n0 + seam.length); g.set(h.subarray(0, n0));
  for (let e = 0; e < seam.length; e++) g[n0 + e] = h[seam[e]];
  return g;
}
