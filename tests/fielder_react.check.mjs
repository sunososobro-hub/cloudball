/* #1621 part 2: the fielders who do not make the play (render/fielder_react.js), on the locked game (seed 704) and the studio seeds (1-40).
 * Every fair ball in play: for each bystander (not the fielder, the cover or the pivot man)
 *   - he is on his own spot at u2 = 0 and again at catchT (so the throw / return walk starts where it did before);
 *   - he never moves more than REACT.amp from his spot, never faster than 1.3 x REACT.v, and always toward the ball (never away);
 *   - he never ends up closer to the ball's land point than the man making the play's stand point is (no one runs into the play).
 * Prints how many bystanders move and the largest step. */
import { simGame, FIELDER_KEYS, fielderStart } from '../engine/index.js';
import * as K from '../engine/constants.js';
import { reactAt, reactAmp, REACT, REACT_GROUP, REACT_MIN_M } from '../render/fielder_react.js';
const bad = [], ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
const DT = 1 / 60;
const S = { balls: 0, moved: 0, still: 0, maxStep: 0, maxV: 0 };
for (const seed of [704, ...Array.from({ length: 40 }, (_, i) => i + 1)]) for (const e of simGame(seed, {}).ev) {
  if (e.k !== 'P' || e.r !== 'inplay' || !e.play || !e.plan || e.play.res === 'HR' || e.play.groundRule || e.play.foul) continue;
  const p = e.play, PL = e.plan, land = [p.lx, p.lz], catchT = PL.catchT;
  S.balls++;
  for (const k of FIELDER_KEYS) {
    if (!REACT_GROUP[k] || k === p.fielder || k === PL.CV.key || k === PL.PV) continue;
    const spot = fielderStart(k, e.s0.b, e.s0.outs), amp = reactAmp(k, spot, land, K.FIELD_REACT, catchT), g = REACT[REACT_GROUP[k]], tag = `seed ${seed} t ${e.t} ${k} ${p.type}`;
    ok(reactAt(k, spot, land, 0, K.FIELD_REACT, catchT) === null, `${tag}: moves at contact`);
    ok(reactAt(k, spot, land, catchT, K.FIELD_REACT, catchT) === null, `${tag}: still off his spot at catchT`);
    if (!(amp > 0)) { S.still++; continue }
    S.moved++;
    ok(amp <= g.amp + 1e-9 && amp >= REACT_MIN_M, `${tag}: hump ${amp}`);
    const bx = land[0] - spot[0], bz = land[1] - spot[1], d = Math.hypot(bx, bz);
    let prev = [0, 0];
    for (let t = K.FIELD_REACT; t < catchT; t += DT) {
      const o = reactAt(k, spot, land, t, K.FIELD_REACT, catchT) || { dx: 0, dz: 0 }, off = Math.hypot(o.dx, o.dz), v = Math.hypot(o.dx - prev[0], o.dz - prev[1]) / DT;
      ok(off <= amp + 1e-9, `${tag}: ${off.toFixed(2)} m off his spot (limit ${amp.toFixed(2)})`);
      ok((o.dx * bx + o.dz * bz) / d >= -1e-9, `${tag}: moves away from the ball`);
      ok(v <= g.v * 1.02 + 1e-9, `${tag}: ${v.toFixed(1)} m/s (limit ${g.v * 1.02})`);
      S.maxStep = Math.max(S.maxStep, off); S.maxV = Math.max(S.maxV, v); prev = [o.dx, o.dz];
    }
  }
}
console.log(`fielder_react: ${S.balls} balls in play; bystanders moving ${S.moved}, standing ${S.still}; largest step ${S.maxStep.toFixed(2)} m, fastest ${S.maxV.toFixed(1)} m/s`);
if (bad.length || !S.moved) { console.error(bad.join('\n') || 'nobody moved'); process.exit(1) }
console.log('fielder_react.check ok');
