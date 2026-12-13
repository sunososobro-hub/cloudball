/* Bounce and roll of a batted ball (render/roll.js): a ball dropped from height N bounces with falling apexes and comes to rest;
 * restitution differs by surface; a grounder slows down over a plausible distance; positions depend only on t (frame-rate independent).
 * Usage: node tests/ball_bounce.check.mjs */
import { rollPlan, rollAt, rollSpeed, hopsOf, hopY, ROLL_E, ROLL_G, ROLL_Y } from '../render/roll.js';
const bad = []; const ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
for (const N of [1, 5, 20]) for (const s of ['grass', 'dirt', 'track']) {
  const vin = Math.sqrt(2 * ROLL_G * N), hops = hopsOf(vin, ROLL_E[s], 99), apex = hops.map(h => h.vy * h.vy / (2 * ROLL_G));
  ok(hops.length >= 1, `${s} N=${N}: no bounce`);
  ok(apex.length === 0 || apex[0] < N, `${s} N=${N}: first rebound ${apex[0]} not below the drop`);
  for (let i = 1; i < apex.length; i++) ok(Math.abs(apex[i] / apex[i - 1] - ROLL_E[s] ** 2) < 1e-9 && apex[i] < apex[i - 1], `${s} N=${N}: apex ${i} does not fall by e^2`);
  const end = hops.length ? hops[hops.length - 1].t0 + hops[hops.length - 1].d : 0;
  ok(hopY(hops, end + .01) === 0 && hopY(hops, 1e3) === 0, `${s} N=${N}: not at rest`);
  for (let t = 0; t < end; t += .003) ok(hopY(hops, t) >= 0, `${s} N=${N}: under the ground`);
}
/* a drop through rollPlan: a roll with hops ends on the ground at rollEnd */
const L = [30, ROLL_Y, 40], E = [48, ROLL_Y, 62], r = rollPlan(L, E, 99, false, 20);
ok(r.hops.length >= 2, `fly landing makes ${r.hops.length} hops`);
ok(Math.max(...[...Array(200).keys()].map(i => rollAt(r, L, E, r.dur * i / 200)[1])) > ROLL_Y + 1, 'first hop under 1 m for a 20 m/s landing');
ok(rollAt(r, L, E, r.dur)[1] === ROLL_Y, 'not on the ground at the end');
ok(rollPlan(L, E, 99, true, 20).hops[0].vy > r.hops[0].vy, 'dirt not bouncier than grass');
ok(rollPlan([0, ROLL_Y, 108], [0, ROLL_Y, 109.5], 99, false, 20).surf === 'track', 'no warning track');
/* frame-rate independence: the same instant gives the same point whatever the stepping */
const a = rollAt(r, L, E, 1.234); let t = 0; for (let i = 0; i < 37; i++) t += 1.234 / 37;
ok(Math.hypot(...rollAt(r, L, E, t).map((v, i) => v - a[i])) < 1e-9, 'depends on frame steps');
/* a grounder (about 28 m/s off the bat, ~25 m/s at the first touch) on grass slows to a stop over a plausible distance */
const g = rollPlan([0, ROLL_Y, 0], [0, ROLL_Y, 40], 99, false, 0);
ok(g.dur > 2 && g.dur < 8 && g.d === 40, `ground roll ${g.dur} s`);
let pv = Infinity; for (let i = 0; i <= 50; i++) { const v = rollSpeed(g, g.dur * i / 50); ok(v <= pv + 1e-9, 'speeds up'); pv = v }
ok(rollSpeed(g, g.dur) < .01, 'still moving at the end');
if (bad.length) { console.error('ball_bounce FAIL\n' + bad.join('\n')); process.exit(1) }
console.log('ball_bounce ok');
