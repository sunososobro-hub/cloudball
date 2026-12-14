/* #1625 part 2d: a liner hit is one launch. Over 300 games every liner-hit contact (single, double, triple) that carries a launch
 * gives, when that launch is flown again, the event's hang, apex and distance and stays in the park in the air; its launch angle is
 * inside the line-drive band (LD_LAUNCH_LA), its backspin LD_LAUNCH_SPIN; energy never rises along the flight; same seed twice =
 * identical events; most liner hits carry a launch. Usage: node tests/ld_hit.check.mjs */
import * as K from '../engine/index.js';
import { flightOf, flightAt } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300, G = 9.80665;
let hits = 0, withLaunch = 0, evMin = 99, evMax = 0, laMin = 99, laMax = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const opts = { teams: [seed % 4, (seed + 1) % 4] }, g = K.simGame(seed, {}, opts), g2 = seed % 60 === 0 ? K.simGame(seed, {}, opts) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  const s = g.stream;
  for (let i = 0; i < s.length; i++) {
    const e = s[i];
    if (e.type !== 'contact' || e.ball !== 'LD' || e.foul || e.bunt) continue;
    const end = s.slice(i + 1).find(x => x.type === 'pa_end');
    if (!end || !['single', 'double', 'triple'].includes(end.result)) continue;
    hits++;
    if (!e.launch) continue;
    withLaunch++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray });
    ok(!(fl.over && fl.overT <= fl.hang), `seed ${seed}: liner hit ${JSON.stringify(e.launch)} clears the wall in the air`);
    ok(Math.abs(fl.hang - e.hang) < 0.01 && Math.abs(fl.carry - e.dist) < 0.05, `seed ${seed}: event hang ${e.hang} dist ${e.dist}, flight ${fl.hang} ${fl.carry}`);
    ok(e.launch.la >= K.LD_LAUNCH_LA[0] - 1e-9 && e.launch.la <= K.LD_LAUNCH_LA[0] + K.LD_LAUNCH_LA[1] + 1e-9, `seed ${seed}: launch angle ${e.launch.la}`);
    ok(e.launch.spin === K.LD_LAUNCH_SPIN, `seed ${seed}: backspin ${e.launch.spin}`);
    if (end.result === 'triple') ok(e.dist >= K.TRIPLE_MIN_DIST - 0.05, `seed ${seed}: a triple carries ${e.dist} m`);
    /* energy per unit mass never rises in the air (drag only takes energy away; lift is perpendicular to the velocity) */
    let prev = Infinity;
    for (let t = 0; t <= fl.hang; t += 0.02) {
      const a = flightAt(fl, t), en = (a.vh * a.vh + a.vy * a.vy) / 2 + G * a.y;
      ok(en <= prev + 1e-6, `seed ${seed}: energy rises at t ${t.toFixed(2)} (${prev.toFixed(1)} -> ${en.toFixed(1)})`); prev = en;
    }
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev); laMin = Math.min(laMin, e.launch.la); laMax = Math.max(laMax, e.launch.la);
  }
}
ok(hits > 300, `only ${hits} liner hits in ${GAMES} games`);
ok(withLaunch > 0.7 * hits, `only ${withLaunch} of ${hits} liner hits carry a launch`);
ok(evMin >= K.FLY_EV_LO - 0.01 && evMax <= K.FLIGHT_EV_HI, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('ld_hit FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`ld_hit ok: ${withLaunch} of ${hits} liner hits carry a launch in ${GAMES} games, exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s, angle ${laMin}..${laMax} deg`);
