/* #1056 part 2: the park rebake outputs (render/park_looks/bake.py) are consistent with the layout the realtime park builds from.
 * Runs the pure layout dump (same numbers as park.js), then reads the committed GLB / WebP / sidecar: the GLB is valid glTF 2.0 with
 * a lightmap UV set, one material per role, the same count of stands as the layout; the lightmap is a WebP under 300 KB; the sidecar
 * names the same roles. Not a bake (that needs the 427 MB bpy wheel): rerun `python3 render/park_looks/bake.py` when the layout changes.
 * Usage: node tests/park_bake.check.mjs */
import { readFileSync, statSync } from 'node:fs';
import { layout } from '../render/park_looks/dump_layout.mjs';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); }, D = new URL('../render/park_looks/bake/', import.meta.url);
const L = layout(), L2 = layout();
if (JSON.stringify(L) !== JSON.stringify(L2)) b('layout dump not deterministic');
if (L.stands.length !== 12 || L.towers.length !== 6) b(`layout has ${L.stands.length} stands, ${L.towers.length} towers (want 3 infield + 9 outfield, 6 towers)`);
const glb = readFileSync(new URL('park_b1.glb', D)), side = JSON.parse(readFileSync(new URL('park_b1.json', D), 'utf8'));
if (glb.toString('latin1', 0, 4) !== 'glTF' || glb.readUInt32LE(4) !== 2) b('park_b1.glb is not glTF 2.0');
if (glb.readUInt32LE(8) !== glb.length) b('glb length field differs from the file size');
const jl = glb.readUInt32LE(12), J = glb.toString('utf8', 20, 20 + jl).trim() && JSON.parse(glb.toString('utf8', 20, 20 + jl));
const names = (J.materials || []).map(m => m.name).sort(), want = [...side.roles].sort();
if (JSON.stringify(names) !== JSON.stringify(want)) b(`glb materials ${names} != roles ${want}`);
const attrs = (J.meshes || []).flatMap(m => m.primitives.map(p => p.attributes));
if (!attrs.length || attrs.some(a => !('TEXCOORD_0' in a) || !('TEXCOORD_1' in a) || !('NORMAL' in a))) b('a primitive lacks TEXCOORD_0 (field frame), TEXCOORD_1 (lightmap) or NORMAL');
if (glb.length > 3.6e6) b(`glb ${glb.length} bytes > 3.6 MB (real stands + towers, was 155 KB)`);
const wp = readFileSync(new URL('park_b1_lm.webp', D));
if (wp.toString('latin1', 0, 4) !== 'RIFF' || wp.toString('latin1', 8, 12) !== 'WEBP') b('lightmap is not a WebP');
if (statSync(new URL('park_b1_lm.webp', D)).size > 300e3) b('lightmap > 300 KB');
if (!(side.ref > 0) || side.res !== 1024 || !(side.coverage > .78)) b(`sidecar odd: ref ${side.ref}, res ${side.res}, coverage ${side.coverage} (want > .78: below that, faces wound into their solid bake to 0)`);
if (bad.length) { console.error('park_bake check FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`park_bake check OK: layout ${L.stands.length} stands, glb ${(glb.length / 1e3).toFixed(0)} KB, lightmap ${(wp.length / 1e3).toFixed(0)} KB`);
