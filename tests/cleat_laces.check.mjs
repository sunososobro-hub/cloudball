/* #1678 part 8: render/cleat_laces.js on the shipped pack (assets/players.b64.txt). The shoe upper is the 'dark' group below BELT_MIN_Y
   (players.js cutKitGroups: above it is the belt), split per foot by the sign of x, for every build (normal + slim / power / heavy).
   Fails when
     - a foot does not get LACE.rows bars, or the bars are not in order from the toe back, inside the shoe's length;
     - a bar sits off the instep: below 3 cm or above 12 cm, or more than 2 cm from the shoe's middle across x;
     - the upper's top surface (ray cast on its triangles, 11 x 11 grid) reaches a bar's tilted underside (the lace would sink into the
       shoe), or the bar floats more than 6 mm above the surface under it (it would hover);
     - the instep pitch is not toward the toe (rx > 0 on the front bars) or steeper than 60 degrees;
     - the left and right feet are not mirrored within 2 mm.
   Also: no shoe -> no laces. Deterministic. Usage: node tests/cleat_laces.check.mjs */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {cleatLaces, topAt, LACE} from '../render/cleat_laces.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), bad = [];
const raw = Buffer.from(readFileSync(path.join(ROOT, 'assets/players.b64.txt'), 'utf8').trim(), 'base64');
if (raw.toString('latin1', 0, 4) !== 'YDPL') bad.push('players.b64.txt: bad magic');
const hl = raw.readUInt32LE(4), H = JSON.parse(raw.toString('utf8', 8, 8 + hl)), n = H.n;
let o = 8 + hl; const take = (T, len) => { const a = new T(raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + o + len * T.BYTES_PER_ELEMENT)); o += len * T.BYTES_PER_ELEMENT; return a };
const Pq = take(Uint16Array, n * 3), Dl = {}; for (const k of H.kinds.slice(1)) Dl[k] = take(Int16Array, n * 3);
o += n * 8; const IX = take(Uint16Array, H.ni);
const src = readFileSync(path.join(ROOT, 'render/players.js'), 'utf8');
const BELT_MIN_Y = +(/BELT_MIN_Y = ([.\d]+)/.exec(src) || [])[1];
if (!(BELT_MIN_Y > 0)) bad.push('could not read BELT_MIN_Y from render/players.js');
const [ds, dc] = (H.groups.find(g => g[2] === 'dark') || [0, 0]);
let shown = '';
for (const kind of H.kinds) {
  const P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = H.lo[i % 3] + Pq[i] * H.ps[i % 3] + (Dl[kind] ? Dl[kind][i] * H.ds : 0);
  const feet = { L: [], R: [] };
  for (let k = ds; k < ds + dc; k += 3) { const t = [IX[k], IX[k + 1], IX[k + 2]]; if (t.some(v => P[v * 3 + 1] >= BELT_MIN_Y)) continue;
    const side = t.reduce((a, v) => a + P[v * 3], 0) < 0 ? 'L' : 'R'; for (const v of t) feet[side].push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) }
  const got = {};
  for (const side of ['L', 'R']) {
    const pts = feet[side], m = pts.length / 3, L = cleatLaces(pts), tag = `${kind} ${side}:`; got[side] = L;
    if (L.length !== LACE.rows) { bad.push(`${tag} ${L.length} lace bars, want ${LACE.rows} (${m / 3} upper triangles)`); continue }
    let z0 = 1e9, z1 = -1e9; for (let i = 0; i < m; i++) { z0 = Math.min(z0, pts[i * 3 + 2]); z1 = Math.max(z1, pts[i * 3 + 2]) }
    L.forEach((b, i) => {
      const t = `${tag} bar ${i}`;
      if (b.z <= z0 || b.z >= z1) bad.push(`${t} at z ${b.z.toFixed(3)} outside the shoe ${z0.toFixed(3)}..${z1.toFixed(3)}`);
      if (i && b.z >= L[i - 1].z) bad.push(`${t} not behind bar ${i - 1} (toe first)`);
      if (b.y < .03 || b.y > .12) bad.push(`${t} at height ${b.y.toFixed(3)} m, not on an instep`);
      let x0 = 1e9, x1 = -1e9; for (let k = 0; k < m; k++) if (Math.abs(pts[k * 3 + 2] - b.z) < .01) { x0 = Math.min(x0, pts[k * 3]); x1 = Math.max(x1, pts[k * 3]) }
      if (Math.abs(b.x - (x0 + x1) / 2) > .02) bad.push(`${t} ${((b.x - (x0 + x1) / 2) * 1000).toFixed(1)} mm off the shoe's middle`);
      if (!(Math.abs(b.rx) < Math.PI / 3)) bad.push(`${t} pitch ${(b.rx * 180 / Math.PI).toFixed(1)} deg, want under 60`);
      if (i < 2 && !(b.rx > 0)) bad.push(`${t} pitch ${(b.rx * 180 / Math.PI).toFixed(1)} deg, the instep should fall toward the toe`);
      /* Surface under the bar on a fine grid: the bar's underside plane (tilted by rx) must clear it, and must not float far above it */
      const c = Math.cos(b.rx), s = Math.sin(b.rx), G = 11; let worst = -1e9, hits = 0;
      for (let a = 0; a < G; a++) for (let q = 0; q < G; q++) {
        const x = b.x - b.w / 2 + b.w * a / (G - 1), al = -b.d / 2 + b.d * q / (G - 1);
        const z = b.z + al * c, under = b.y - al * s - b.h / 2 / c, top = topAt(pts, x, z);   /* underside height at that x-z */
        if (Number.isFinite(top)) { hits++; worst = Math.max(worst, top - under) }
      }
      if (!hits) bad.push(`${t} has no upper under it (off the shoe)`);
      else if (worst > -LACE.gap * .5) bad.push(`${t} sinks into the upper by ${((worst + LACE.gap) * 1000).toFixed(2)} mm past the gap`);
      else if (-worst > .006) bad.push(`${t} hovers ${(-worst * 1000).toFixed(1)} mm above the upper`);
    });
  }
  if (got.L.length === got.R.length) got.L.forEach((b, i) => { const r = got.R[i];
    if (Math.abs(b.x + r.x) > .002 || Math.abs(b.y - r.y) > .002 || Math.abs(b.z - r.z) > .002) bad.push(`${kind}: bar ${i} left/right not mirrored within 2 mm`) });
  if (kind === 'normal' && got.R.length) shown = got.R.map(b => `${(b.y * 1000).toFixed(0)}mm/${(b.rx * 180 / Math.PI).toFixed(0)}deg`).join(' ');
}
if (cleatLaces([]).length || cleatLaces(new Float32Array(30)).length) bad.push('no shoe should give no laces');
if (bad.length) { console.error(bad.map(p => '  - ' + p).join('\n')); console.error(`cleat_laces.check: FAIL (${bad.length})`); process.exit(1) }
console.log(`cleat_laces.check: ok (${H.kinds.length} builds x 2 feet x ${LACE.rows} bars; normal right foot ${shown})`);
