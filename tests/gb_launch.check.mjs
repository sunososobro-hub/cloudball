/* #1625 part 9: a fielded grounder is one launch. Over 300 games every fielded grounder (out or error, not a bunt) that carries a launch
 * is, when that launch is flown again (in its own direction, launch.spray: a spot pulled toward the fielder), at the event's fielding spot at the event's hang, after touching the ground; its exit speed is
 * inside GB_EV_LO..GB_EV_HI; energy never rises up to the pickup; same seed twice = identical events; most fielded grounders carry a
 * launch. Usage: node tests/gb_launch.check.mjs */
import * as K from '../engine/index.js';
import { flightOf, flightAt } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300, G = 9.80665, TOL = 0.15;
let n = 0, withLaunch = 0, evMin = 99, evMax = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const opts = { teams: [seed % 4, (seed + 1) % 4] }, g = K.simGame(seed, {}, opts), g2 = seed % 60 === 0 ? K.simGame(seed, {}, opts) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  const s = g.stream;
  for (let i = 0; i < s.length; i++) {
    const e = s[i];
    if (e.type !== 'contact' || e.ball !== 'GB' || e.foul || e.bunt) continue;
    const end = s.slice(i + 1).find(x => x.type === 'pa_end');
    if (!end || ['single', 'double', 'triple', 'home_run'].includes(end.result)) continue;
    n++;
    if (!e.launch) continue;
    withLaunch++;
    ok(typeof e.launch.spray === 'number' && e.launch.la === K.GB_LAUNCH_LA && e.launch.spin === K.GB_LAUNCH_SPIN, `seed ${seed}: launch ${JSON.stringify(e.launch)}`);
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.launch.spray }), at = flightAt(fl, e.hang);
    ok(Math.abs(at.x - e.land[0]) < TOL && Math.abs(at.z - e.land[1]) < TOL, `seed ${seed}: fielded at [${e.land}] t ${e.hang}, flight at [${at.x.toFixed(2)}, ${at.z.toFixed(2)}]`);
    ok(fl.touches.length > 0 && fl.touches[0].t <= e.hang, `seed ${seed}: still in the air at the pickup ${e.hang}`);
    let prev = Infinity;
    for (let t = 0; t <= e.hang; t += 0.02) {
      const a = flightAt(fl, t), en = (a.vh * a.vh + a.vy * a.vy) / 2 + G * a.y;
      ok(en <= prev + 1e-6, `seed ${seed}: energy rises at t ${t.toFixed(2)}`); prev = en;
    }
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev);
  }
}
ok(n > 1500, `only ${n} fielded grounders in ${GAMES} games`);
ok(withLaunch > 0.9 * n, `only ${withLaunch} of ${n} fielded grounders carry a launch`);
ok(evMin >= K.GB_EV_LO - 0.01 && evMax <= K.GB_EV_HI + 0.01, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('gb_launch FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`gb_launch ok: ${withLaunch} of ${n} fielded grounders carry a launch in ${GAMES} games, exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s`);
