/* #1625 part 2c: a fly hit is one launch. Over 300 games every fly-hit contact (single, double, triple in the air) that carries a launch
 * gives, when that launch is flown again, the event's hang and distance and stays in the park in the air; that nobody could be under it
 * within the hang is game.js's fit (it falls in); its launch angle is inside the
 * fly band or flattened no lower than FLY_HIT_LA_MIN; same seed twice = identical events; most fly hits carry a launch.
 * Usage: node tests/fly_hit.check.mjs */
import * as K from '../engine/index.js';
import { flightOf } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300;
let hits = 0, withLaunch = 0, evMin = 99, evMax = 0, flat = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const opts = { teams: [seed % 4, (seed + 1) % 4] }, g = K.simGame(seed, {}, opts), g2 = seed % 60 === 0 ? K.simGame(seed, {}, opts) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  const s = g.stream;
  for (let i = 0; i < s.length; i++) {
    const e = s[i];
    if (e.type !== 'contact' || e.ball !== 'FB' || e.foul || e.dist > K.FENCE_R) continue;
    const end = s.slice(i + 1).find(x => x.type === 'pa_end');
    if (!end || !['single', 'double', 'triple'].includes(end.result)) continue;
    hits++;
    if (!e.launch) continue;
    withLaunch++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray });
    ok(!(fl.over && fl.overT <= fl.hang), `seed ${seed}: fly hit ${JSON.stringify(e.launch)} clears the wall in the air`);
    ok(Math.abs(fl.hang - e.hang) < 0.01 && Math.abs(fl.carry - e.dist) < 0.05, `seed ${seed}: event hang ${e.hang} dist ${e.dist}, flight ${fl.hang} ${fl.carry}`);
    ok(e.dist <= K.FLY_MAX_CARRY + 0.05, `seed ${seed}: carry ${e.dist} above FLY_MAX_CARRY`);
    ok(e.launch.la >= K.FLY_HIT_LA_MIN - 1e-9 && e.launch.la <= K.FB_LAUNCH_LA[0] + K.FB_LAUNCH_LA[1], `seed ${seed}: launch angle ${e.launch.la}`);
    if (e.launch.la < K.FB_LAUNCH_LA[0]) flat++;
    if (end.result === 'triple') ok(e.dist >= K.TRIPLE_MIN_DIST - 0.05, `seed ${seed}: a triple carries ${e.dist} m`);
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev);
  }
}
ok(hits > 300, `only ${hits} fly hits in ${GAMES} games`);
ok(withLaunch > 0.7 * hits, `only ${withLaunch} of ${hits} fly hits carry a launch`);
ok(evMin >= K.FLY_EV_LO - 0.01 && evMax <= K.FLIGHT_EV_HI, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('fly_hit FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`fly_hit ok: ${withLaunch} of ${hits} fly hits carry a launch in ${GAMES} games (${flat} flattened), exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s`);
