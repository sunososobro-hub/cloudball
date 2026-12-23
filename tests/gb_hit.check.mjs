/* #1625 part 10: a grounder HIT is one launch. Over 300 games every grounder hit (single or double, not a bunt) that the defence did
 * not field in the infield carries a launch with its pickup time `launch.t`; flown again, that launch is at the event's pickup spot
 * (`land`) at `launch.t`, after touching the ground; `launch.t` is when its fielder's `field` action happens (less OF_BOBBLE_TIME on a
 * bobbled single) and never before the old `hang`; its exit speed is inside GB_EV_LO..GB_EV_HI; energy never rises up to the pickup;
 * same seed twice = identical events. Usage: node tests/gb_hit.check.mjs */
import * as K from '../engine/index.js';
import { flightOf, flightAt } from '../engine/rules/flight.js';
const bad = [];
const ok = (c, m) => { if (!c && bad.length < 12) bad.push(m); };
const GAMES = 300, G = 9.80665, TOL = 0.15, T_TOL = 0.002;
let n = 0, withLaunch = 0, evMin = 99, evMax = 0, bobbled = 0;
for (let seed = 1; seed <= GAMES; seed++) {
  const opts = { teams: [seed % 4, (seed + 1) % 4] }, g = K.simGame(seed, {}, opts), g2 = seed % 60 === 0 ? K.simGame(seed, {}, opts) : null;
  if (g2) ok(JSON.stringify(g2.stream) === JSON.stringify(g.stream), `seed ${seed} replays differently`);
  const s = g.stream;
  for (let i = 0; i < s.length; i++) {
    const e = s[i];
    if (e.type !== 'contact' || e.ball !== 'GB' || e.foul || e.bunt) continue;
    const endAt = s.findIndex((x, j) => j > i && x.type === 'pa_end'), end = s[endAt];
    if (!end || !['single', 'double'].includes(end.result)) continue;
    /* an infield hit on a fielded grounder (a slow roller the throw does not beat) is part 9's: its launch has no `t` */
    const field = s.slice(i + 1).find(x => x.type === 'contact' || (x.type === 'fielder_action' && x.action === 'field' && x.fielder === e.fielder));   /* the stream is in time order: the pickup can come after pa_end */
    if (e.launch && e.launch.t === undefined) continue;
    n++;
    if (!e.launch) continue;
    withLaunch++;
    ok(e.launch.la === K.GB_LAUNCH_LA && e.launch.spin === K.GB_LAUNCH_SPIN && e.launch.spray === undefined, `seed ${seed}: launch ${JSON.stringify(e.launch)}`);
    ok(e.launch.t >= e.hang, `seed ${seed}: picked up at ${e.launch.t}, before the old hang ${e.hang}`);
    const late = field && field.type === 'fielder_action' ? field.t - e.t - e.launch.t : NaN, bob = Math.abs(late - K.OF_BOBBLE_TIME) < T_TOL;
    ok(Math.abs(late) < T_TOL || bob, `seed ${seed}: field action ${late} s after launch.t`);
    if (bob) bobbled++;
    const fl = flightOf({ ev: e.launch.ev, la: e.launch.la, spin: e.launch.spin, spray: e.spray }), at = flightAt(fl, e.launch.t);
    ok(Math.abs(at.x - e.land[0]) < TOL && Math.abs(at.z - e.land[1]) < TOL, `seed ${seed}: picked up at [${e.land}] t ${e.launch.t}, flight at [${at.x.toFixed(2)}, ${at.z.toFixed(2)}]`);
    ok(fl.touches.length > 0 && fl.touches[0].t <= e.launch.t, `seed ${seed}: still in the air at the pickup ${e.launch.t}`);
    let prev = Infinity;
    for (let t = 0; t <= e.launch.t; t += 0.02) {
      const a = flightAt(fl, t), en = (a.vh * a.vh + a.vy * a.vy) / 2 + G * a.y;
      ok(en <= prev + 1e-6, `seed ${seed}: energy rises at t ${t.toFixed(2)}`); prev = en;
    }
    evMin = Math.min(evMin, e.launch.ev); evMax = Math.max(evMax, e.launch.ev);
  }
}
ok(n > 900, `only ${n} grounder hits in ${GAMES} games`);
ok(withLaunch > 0.95 * n, `only ${withLaunch} of ${n} grounder hits carry a launch`);
ok(evMin >= K.GB_EV_LO - 0.01 && evMax <= K.GB_EV_HI + 0.01, `exit speed ${evMin}..${evMax} m/s`);
if (bad.length) { console.error('gb_hit FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`gb_hit ok: ${withLaunch} of ${n} grounder hits carry a launch in ${GAMES} games (${bobbled} bobbled), exit speed ${evMin.toFixed(1)}..${evMax.toFixed(1)} m/s`);
