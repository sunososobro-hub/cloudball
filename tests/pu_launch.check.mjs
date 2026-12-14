/* #1625 part 2f: a caught fair pop-up is one launch. Over 300 games every caught pop-up that carries a launch gives, when that launch
 * is flown again, the event's hang and distance; its angle and backspin stay in PU_LAUNCH_LA / PU_LAUNCH_SPIN; its fielder is under it
 * within the hang (lands where the event says); same seed twice = identical events; most caught pop-ups carry a launch.
 * Usage: node tests/pu_launch.check.mjs */
import * as K from '../engine/index.js';
import { flightOf } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300;
let pops = 0, withLaunch = 0, hMin = 99, hMax = 0, pMin = 999, pMax = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const g = K.simGame(seed, {}, { teams: [seed % 4, (seed + 1) % 4] }), g2 = seed % 60 === 0 ? K.simGame(seed, {}, { teams: [seed % 4, (seed + 1) % 4] }) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  for (let i = 0; i < g.stream.length; i++) {
    const e = g.stream[i];
    if (e.type !== 'contact' || e.ball !== 'PU' || e.foul) continue;
    const end = g.stream.slice(i + 1).find(x => x.type === 'pa_end');
    if (end && end.result === 'single') { ok(!e.launch, `seed ${seed}: a pop-up hit carries a launch (not in part 2f)`); continue; }
    pops++;
    if (!e.launch) continue;
    withLaunch++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray });
    ok(Math.abs(fl.hang - e.hang) < 0.01 && Math.abs(fl.carry - e.dist) < 0.05, `seed ${seed}: event hang ${e.hang} dist ${e.dist}, flight ${fl.hang} ${fl.carry}`);
    ok(e.launch.la >= K.PU_LAUNCH_LA[0] && e.launch.la <= K.PU_LAUNCH_LA[0] + K.PU_LAUNCH_LA[1], `seed ${seed}: launch angle ${e.launch.la}`);
    ok(e.launch.spin >= K.PU_LAUNCH_SPIN[0] && e.launch.spin <= K.PU_LAUNCH_SPIN[0] + K.PU_LAUNCH_SPIN[1], `seed ${seed}: backspin ${e.launch.spin}`);
    const lh = Math.hypot(e.land[0], e.land[1]);
    ok(Math.abs(lh - e.dist) < 0.05, `seed ${seed}: lands ${lh.toFixed(2)} m from home, carry ${e.dist}`);
    ok(e.launch.ev <= K.PU_EV_MAX || e.launch.la - K.PU_LA_STEP < K.PU_LAUNCH_LA[0], `seed ${seed}: exit speed ${e.launch.ev} above PU_EV_MAX at ${e.launch.la} deg`);
    ok(fl.peak < 60, `seed ${seed}: apex ${fl.peak.toFixed(1)} m`);
    hMin = Math.min(hMin, e.hang); hMax = Math.max(hMax, e.hang); pMin = Math.min(pMin, fl.peak); pMax = Math.max(pMax, fl.peak);
  }
}
ok(pops > 300, `only ${pops} caught pop-ups in ${GAMES} games`);
ok(withLaunch > 0.9 * pops, `only ${withLaunch} of ${pops} caught pop-ups carry a launch`);
if (bad.length) { console.error('pu_launch FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`pu_launch ok: ${withLaunch} of ${pops} caught pop-ups carry a launch in ${GAMES} games, hang ${hMin.toFixed(2)}..${hMax.toFixed(2)} s, peak ${pMin.toFixed(1)}..${pMax.toFixed(1)} m`);
