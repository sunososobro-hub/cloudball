/* #1678 part 7: render/helmet_shape.js, the batting helmet shell (vent recesses, back flare), as fitCapGeometry samples it.
 * Fails when
 *   - the deepest recess on a 13.5 cm shell spends more than half of HELMET_GAP (render/players.js): the shell could reach the scalp;
 *   - the shape is not zero on the front half of the band (the brim and the ear-flap joint would move);
 *   - a vent covers fewer than 2 shell columns x 2 rings (CAP_SEG around, the 18 rings of fitCapGeometry) or is shallower than 3 mm
 *     at its deepest shell vertex (it would not show), or two vents overlap (one long gouge instead of separate openings);
 *   - the vents are not left/right mirrored (a lopsided helmet);
 *   - the back flare at the band is outside 4..10 mm, is not the widest point behind the ears, or reaches the front half.
 * Deterministic. Usage: node tests/helmet_shape.check.mjs */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {HSHELL, helmetPuff, ventAt, flareAt} from '../render/helmet_shape.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), bad = [];
const src = readFileSync(path.join(ROOT, 'render/players.js'), 'utf8');
const SEG = +(/const CAP_SEG = (\d+);/.exec(src) || [])[1], GAP = +(/HELMET_GAP = ([\d.]+)/.exec(src) || [])[1];
if (!(SEG > 0) || !(GAP > 0)) bad.push(`could not read CAP_SEG (${SEG}) / HELMET_GAP (${GAP}) from render/players.js`);
const R = .135, RING = 18, rows = [], cols = [];   /* shell radius of a helmet, ring heights and columns as in fitCapGeometry */
for (let r = 0; r <= RING; r++) rows.push(Math.sin(r / RING * Math.PI / 2) * .985);
for (let j = 0; j < SEG; j++) cols.push(j / SEG * 2 * Math.PI);
let lo = 0;
for (const h of rows) for (const th of cols) lo = Math.min(lo, helmetPuff(th, h));
if (-lo * R > GAP / 2) bad.push(`deepest recess ${(-lo * R * 1000).toFixed(1)} mm spends more than half of HELMET_GAP ${GAP * 1000} mm`);
for (let th = -Math.PI / 2; th <= Math.PI / 2; th += .01) if (helmetPuff(th, 0) !== 0) { bad.push(`shape not zero on the front band at th ${th.toFixed(2)}`); break }
/* Vents on the shell grid */
HSHELL.vents.forEach((V, i) => {
  const hitC = new Set(), hitR = new Set(); let deep = 0;
  rows.forEach((h, ri) => cols.forEach((th, ci) => { const v = ventAt(V, th, h); if (v < 0) { hitC.add(ci); hitR.add(ri); deep = Math.min(deep, v) } }));
  if (hitC.size < 2 || hitR.size < 2) bad.push(`vent ${i} covers ${hitC.size} columns x ${hitR.size} rings, want >= 2 x 2`);
  if (-deep * R < .003) bad.push(`vent ${i} only ${(-deep * R * 1000).toFixed(1)} mm deep at its deepest shell vertex, want >= 3 mm`);
  if (!HSHELL.vents.some(W => Math.abs(W.th + V.th) < 1e-9 && W.h === V.h && W.rt === V.rt && W.rh === V.rh)) bad.push(`vent ${i} (th ${V.th}) has no mirror twin`);
  HSHELL.vents.forEach((W, k) => { if (k > i) for (const h of rows) for (const th of cols) if (ventAt(V, th, h) < 0 && ventAt(W, th, h) < 0) { bad.push(`vents ${i} and ${k} overlap`); return } });
});
/* Back flare */
const flareMM = flareAt(Math.PI, 0) * R * 1000;
if (flareMM < 4 || flareMM > 10) bad.push(`back flare ${flareMM.toFixed(1)} mm at the band, want 4..10`);
for (const th of cols) if (Math.cos(th) >= 0 && flareAt(th, 0) !== 0) { bad.push(`flare reaches the front half at th ${th.toFixed(2)}`); break }
for (const th of cols) if (flareAt(th, 0) > flareAt(Math.PI, 0) + 1e-12) { bad.push('the flare is not widest straight back'); break }
if (bad.length) { console.error(bad.map(p => '  - ' + p).join('\n')); console.error(`helmet_shape.check: FAIL (${bad.length})`); process.exit(1) }
console.log(`helmet_shape.check: ok (${HSHELL.vents.length} vents, deepest ${(-lo * R * 1000).toFixed(1)} mm of ${GAP * 1000} mm gap, back flare ${flareMM.toFixed(1)} mm)`);
