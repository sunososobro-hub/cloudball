/* #1678 part 1 (F, baked uniform occlusion): assets/kit_ao.b64.txt holds, per pack vertex, how much of the sky the jersey / pants surface
 * cannot see (assets/tools/kit_ao.py: short rays over the body with the cloth sim's folds put into the shape). It rides on the kit materials
 * as the vertex attribute `kitOcc` and dims their ambient light only (aoNode), so crease valleys, the blouse over the belt, the crotch and
 * armpit seams stop glowing like the open cloth next to them; direct sun is untouched. Pure: no three.js, no DOM.
 * Format: base64 of 'KAO1', u32 vertex count, then one u8 per vertex (occlusion x 255, 0 off the kit). ?off=kitao = today's materials. */
export const KIT_AO_ATTR = 'kitOcc';
export const KIT_AO_STRENGTH = 1;   /* share of the baked occlusion taken off the ambient light (1 = as baked) */
export const KITAO_OFF = (() => { try { return (new URLSearchParams(location.search).get('off') || '').split(',').includes('kitao') } catch (e) { return false } })();

/* b64 text -> Float32Array of n occlusions (0 open .. 1 shut), or null when the file is missing, malformed or made for another vertex count */
export function decodeKitAO(b64, n) {
  if (typeof b64 !== 'string' || !b64.trim()) return null;
  let bin; try { bin = atob(b64.trim()) } catch (e) { return null }
  if (bin.length < 8 || bin.slice(0, 4) !== 'KAO1') return null;
  let cnt = 0; for (let k = 0; k < 4; k++) cnt += bin.charCodeAt(4 + k) * 2 ** (8 * k);
  if (cnt !== n || bin.length !== 8 + cnt) return null;
  const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = bin.charCodeAt(8 + i) / 255;
  return o;
}

/* Ambient factor for one occlusion value: 1 = open, down to 1 - strength when shut (the shader does the same, folds_tsl.js applyKitAO) */
export const kitAmbient = (occ, strength = KIT_AO_STRENGTH) => 1 - Math.min(Math.max(occ, 0), 1) * strength;
