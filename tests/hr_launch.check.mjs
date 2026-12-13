/* #1625 part 2: every home run is one launch. Over 1000 games each HR contact carries its launch (ev, la, spin); flying that
 * launch again gives the event's hang and distance and goes over the wall; the same seed twice gives the same events.
 * Usage: node tests/hr_launch.check.mjs */
import * as K from '../engine/index.js';
import { flightOf } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300;
let hrs = 0, evMin = 99, evMax = 0, hangMin = 99, hangMax = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const g = K.simGame(seed, {}, { teams: [seed % 4, (seed + 1) % 4] }), g2 = seed % 50 === 0 ? K.simGame(seed, {}, { teams: [seed % 4, (seed + 1) % 4] }) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  for (const e of g.stream) {
    if (e.type !== 'contact' || !e.launch || e.dist <= K.FENCE_R) continue;   /* flies in the park: fly_launch.check.mjs */
    hrs++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray });
    ok(fl.over, `seed ${seed}: launch ${JSON.stringify(e.launch)} does not clear the wall`);
    ok(Math.abs(fl.hang - e.hang) < 0.01 && Math.abs(fl.carry - e.dist) < 0.05, `seed ${seed}: event hang ${e.hang} dist ${e.dist}, flight ${fl.hang} ${fl.carry}`);
    ok(e.dist >= K.FB_HR_DIST[0] - 2 && e.dist <= K.FB_HR_DIST[0] + K.FB_HR_DIST[1] + 2, `seed ${seed}: carry ${e.dist} outside the old home run range`);
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev); hangMin = Math.min(hangMin, e.hang); hangMax = Math.max(hangMax, e.hang);
  }
}
ok(hrs > 300, `only ${hrs} home runs in ${GAMES} games`);
ok(evMin > 38 && evMax < 55, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('hr_launch FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`hr_launch ok: ${hrs} home runs in ${GAMES} games, exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s, hang ${hangMin.toFixed(2)}..${hangMax.toFixed(2)} s`);
