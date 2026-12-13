/* #1056 B3: the crowd seat list (render/park_looks/crowd_seats.js, plain Node). Same list every call; no fan inside the field or above the stand it sits on;
 * about EMPTY of the seats are left empty; every fan faces the front of its stand (jitter <= .15 rad); the thin crowd (step 2)
 * is a subset of the full one. static.mjs runs this file. Usage: node tests/park_crowd.check.mjs */
import { seatCrowd, EMPTY, SHIRTS } from '../render/park_looks/crowd_seats.js';
import { STANDS, ROW_RISE, FRONT_H } from '../render/park_looks/layout.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
const A = seatCrowd(1), A2 = seatCrowd(1), H = seatCrowd(2), N = A.length / 6;
if (A.length % 6 || A.length !== A2.length || A.some((v, i) => v !== A2[i])) b('crowd not deterministic');
if (N < 5000 || N > 12000) b(`${N} fans`);
if (!(H.length / 6 > N * .4 && H.length / 6 < N * .6)) b(`step 2 keeps ${H.length / 6} of ${N}`);
const key = (a, i) => a.slice(i * 6, i * 6 + 6).join(','), full = new Set(Array.from({ length: N }, (_, i) => key(A, i)));
for (let i = 0; i < H.length / 6; i++) if (!full.has(key(H, i))) { b('thin crowd is not a subset of the full one'); break; }
let seats = 0; for (const [, , , len, rows] of STANDS) seats += rows * Math.floor((len - .7) / .55 + 1);
if (Math.abs(1 - N / seats - EMPTY) > .02) b(`empty share ${(1 - N / seats).toFixed(3)} not ~${EMPTY}`);
for (let i = 0; i < N; i++) {
  const [x, y, z, yaw, sh, sc] = A.subarray(i * 6, i * 6 + 6), d = Math.hypot(x, z);
  if (y < FRONT_H || y > 40 * ROW_RISE) b(`fan ${i} height ${y}`);
  if (!(SHIRTS[sh] >= 0) || sc < .9 || sc > 1.1) b(`fan ${i} shirt ${sh} scale ${sc}`);
  const dy = Math.min(...STANDS.map(st => Math.abs(Math.atan2(Math.sin(yaw - st[2] - Math.PI), Math.cos(yaw - st[2] - Math.PI)))));
  if (dy > .16) b(`fan ${i} at (${x.toFixed(0)}, ${z.toFixed(0)}) is ${dy.toFixed(2)} rad off every stand's front`);
  if (Math.hypot(x, z + 19) < 25) b(`fan ${i} inside the diamond (${x.toFixed(0)}, ${z.toFixed(0)})`);
}
if (bad.length) { console.error('park_crowd.check FAILED:\n' + bad.join('\n')); process.exit(1); }
console.log(`park_crowd.check ok: ${N} fans, thin ${H.length / 6}`);
