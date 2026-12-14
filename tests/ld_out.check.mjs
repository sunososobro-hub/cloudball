/* #1625 part 2e: a liner out is one launch caught on the way. Over 300 games every liner-out contact that carries a launch passes, when
 * that launch is flown again, the event's catch spot at the event's hang, at a catchable height (LD_CATCH_Y) and before it touches the
 * ground; its exit speed is inside the solver bounds; energy never rises up to the catch; same seed twice = identical events; most
 * liner outs carry a launch. Usage: node tests/ld_out.check.mjs */
import * as K from '../engine/index.js';
import { flightOf, flightAt } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300, G = 9.80665, TOL = 0.15;
let outs = 0, withLaunch = 0, evMin = 99, evMax = 0, laMin = 99, laMax = -99;
for (let seed = 1; seed <= GAMES; seed++) {
  const opts = { teams: [seed % 4, (seed + 1) % 4] }, g = K.simGame(seed, {}, opts), g2 = seed % 60 === 0 ? K.simGame(seed, {}, opts) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  const s = g.stream;
  for (let i = 0; i < s.length; i++) {
    const e = s[i];
    if (e.type !== 'contact' || e.ball !== 'LD' || e.foul || e.bunt) continue;
    const end = s.slice(i + 1).find(x => x.type === 'pa_end');
    if (!end || ['single', 'double', 'triple', 'home_run'].includes(end.result)) continue;
    outs++;
    if (!e.launch) continue;
    withLaunch++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray }), at = flightAt(fl, e.hang);
    ok(Math.abs(at.x - e.land[0]) < TOL && Math.abs(at.z - e.land[1]) < TOL, `seed ${seed}: catch at [${e.land}] t ${e.hang}, flight at [${at.x.toFixed(2)}, ${at.z.toFixed(2)}]`);
    ok(at.y >= K.LD_CATCH_Y[0] - TOL && at.y <= K.LD_CATCH_Y[0] + K.LD_CATCH_Y[1] + TOL, `seed ${seed}: caught ${at.y.toFixed(2)} m high`);
    ok(fl.hang > e.hang, `seed ${seed}: touches the ground at ${fl.hang} before the catch at ${e.hang}`);
    ok(e.launch.spin === K.LD_LAUNCH_SPIN, `seed ${seed}: backspin ${e.launch.spin}`);
    let prev = Infinity;
    for (let t = 0; t <= e.hang; t += 0.02) {
      const a = flightAt(fl, t), en = (a.vh * a.vh + a.vy * a.vy) / 2 + G * a.y;
      ok(en <= prev + 1e-6, `seed ${seed}: energy rises at t ${t.toFixed(2)}`); prev = en;
    }
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev); laMin = Math.min(laMin, e.launch.la); laMax = Math.max(laMax, e.launch.la);
  }
}
ok(outs > 300, `only ${outs} liner outs in ${GAMES} games`);
ok(withLaunch > 0.7 * outs, `only ${withLaunch} of ${outs} liner outs carry a launch`);
ok(evMin >= K.FLIGHT_EV_LO - 0.01 && evMax <= K.FLIGHT_EV_HI + 0.01, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('ld_out FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`ld_out ok: ${withLaunch} of ${outs} liner outs carry a launch in ${GAMES} games, exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s, angle ${laMin.toFixed(1)}..${laMax.toFixed(1)} deg`);
