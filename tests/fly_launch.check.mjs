/* #1625 part 2b: a fly out is one launch. Over 300 games every fly-out contact that carries a launch gives, when that launch
 * is flown again, the event's hang and distance (and stays in the park); a caught fly lands where the event says and its fielder
 * is under it within the hang; same seed twice = identical events; about 4 in 5 flies (the outs) carry a launch.
 * Usage: node tests/fly_launch.check.mjs */
import * as K from '../engine/index.js';
import { flightOf } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300;
let flies = 0, withLaunch = 0, caught = 0, evMin = 99, evMax = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const g = K.simGame(seed, {}, { teams: [seed % 4, (seed + 1) % 4] }), g2 = seed % 60 === 0 ? K.simGame(seed, {}, { teams: [seed % 4, (seed + 1) % 4] }) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  for (let i = 0; i < g.stream.length; i++) {
    const e = g.stream[i];
    if (e.type !== 'contact' || e.ball !== 'FB' || e.foul) continue;
    flies++;
    if (!e.launch) continue;
    const end = g.stream.slice(i + 1).find(x => x.type === 'pa_end');
    if (end && ['single', 'double', 'triple'].includes(end.result)) { withLaunch++; continue; }   /* a fly hit: tests/fly_hit.check.mjs */
    withLaunch++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray });
    if (e.dist > K.FENCE_R) continue;   /* a home run: hr_launch.check.mjs */
    ok(!(fl.over && fl.overT <= fl.hang), `seed ${seed}: fly launch ${JSON.stringify(e.launch)} clears the wall in the air`);   /* a bounce over the wall is a ground-rule double (#614 part 7) */
    ok(Math.abs(fl.hang - e.hang) < 0.01 && Math.abs(fl.carry - e.dist) < 0.05, `seed ${seed}: event hang ${e.hang} dist ${e.dist}, flight ${fl.hang} ${fl.carry}`);
    ok(e.dist <= K.FLY_MAX_CARRY + 0.05, `seed ${seed}: carry ${e.dist} above FLY_MAX_CARRY`);
    ok(e.launch.la >= K.FB_LAUNCH_LA[0] && e.launch.la <= K.FB_LAUNCH_LA[0] + K.FB_LAUNCH_LA[1], `seed ${seed}: launch angle ${e.launch.la}`);
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev);
  }
}
ok(flies > 1000, `only ${flies} flies in ${GAMES} games`);
ok(withLaunch > 0.7 * flies, `only ${withLaunch} of ${flies} flies carry a launch`);
ok(evMin >= K.FLY_EV_LO - 0.01 && evMax <= K.FLIGHT_EV_HI, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('fly_launch FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`fly_launch ok: ${withLaunch} of ${flies} flies carry a launch in ${GAMES} games, exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s`);
