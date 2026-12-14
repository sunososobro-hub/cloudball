/* #1625 part 8: a pop-up hit (bloop single) is one launch. Over 500 games every pop-up hit that carries a launch gives, when that launch
 * is flown again, the event's hang and distance and lands where the event says; its angle is in PU_LAUNCH_LA or flattened no lower than
 * PU_HIT_LA_MIN; its spin is in PU_LAUNCH_SPIN; that nobody could be under it is game.js's fit (it falls in); same seed twice = identical
 * events; most pop-up hits carry a launch.
 * Usage: node tests/pu_hit.check.mjs */
import * as K from '../engine/index.js';
import { flightOf } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 500;
let hits = 0, withLaunch = 0, flat = 0, dMin = 999, dMax = 0, hMin = 99, hMax = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const opts = { teams: [seed % 4, (seed + 1) % 4] }, g = K.simGame(seed, {}, opts), g2 = seed % 250 === 0 ? K.simGame(seed, {}, opts) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  const s = g.stream;
  for (let i = 0; i < s.length; i++) {
    const e = s[i];
    if (e.type !== 'contact' || e.ball !== 'PU' || e.foul) continue;
    const end = s.slice(i + 1).find(x => x.type === 'pa_end');
    if (!end || end.result !== 'single') continue;
    hits++;
    if (!e.launch) continue;
    withLaunch++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray });
    ok(Math.abs(fl.hang - e.hang) < 0.01 && Math.abs(fl.carry - e.dist) < 0.05, `seed ${seed}: event hang ${e.hang} dist ${e.dist}, flight ${fl.hang} ${fl.carry}`);
    ok(Math.abs(Math.hypot(e.land[0], e.land[1]) - e.dist) < 0.05, `seed ${seed}: lands away from its carry ${e.dist}`);
    ok(e.launch.la >= K.PU_HIT_LA_MIN - 1e-9 && e.launch.la <= K.PU_LAUNCH_LA[0] + K.PU_LAUNCH_LA[1], `seed ${seed}: launch angle ${e.launch.la}`);
    ok(e.launch.spin >= K.PU_LAUNCH_SPIN[0] && e.launch.spin <= K.PU_LAUNCH_SPIN[0] + K.PU_LAUNCH_SPIN[1], `seed ${seed}: backspin ${e.launch.spin}`);
    ok(e.dist <= K.FLY_MAX_CARRY + 0.05, `seed ${seed}: carry ${e.dist} above FLY_MAX_CARRY`);
    if (e.launch.la < K.PU_LAUNCH_LA[0]) flat++;
    dMin = Math.min(dMin, e.dist); dMax = Math.max(dMax, e.dist); hMin = Math.min(hMin, e.hang); hMax = Math.max(hMax, e.hang);
  }
}
ok(hits > 25, `only ${hits} pop-up hits in ${GAMES} games`);
ok(withLaunch > 0.7 * hits, `only ${withLaunch} of ${hits} pop-up hits carry a launch`);
if (bad.length) { console.error('pu_hit FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`pu_hit ok: ${withLaunch} of ${hits} pop-up hits carry a launch in ${GAMES} games (${flat} flattened), carry ${dMin.toFixed(1)}..${dMax.toFixed(1)} m, hang ${hMin.toFixed(2)}..${hMax.toFixed(2)} s`);
