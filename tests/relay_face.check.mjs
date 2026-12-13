/* #1673 part 5: the relay man faces the pitcher at his release, and the turn there takes real time.
 * Over seeds 1-800, every outfielder's throw in to the cutoff man who returns it to the mound (engine plan.rb): with the engine's own
 * arrive (his catch), rb.t0 (his release), stand (where the outfielder threw from), CV.spot (his spot) and rb.to (the pitcher),
 * render/throw_face.js turns him from facing the outfielder (game.js `face(c, from - c)` while receiving) onto the pitcher. Fails when
 *   - at the release (rb.t0) his body yaw is more than THROW_FACE_TOL off the line from his spot to the pitcher,
 *   - the turn ever passes TURN_RATE (sampled at 1 ms), or the plan changes an engine time (the turn never moves an event).
 * Prints the old snap (game.js faced the pitcher in one frame at catch + .25 s) against the new top speed.
 * Usage: node tests/relay_face.check.mjs */
import { simGame } from '../engine/index.js';
import { turnPlan, turnYaw, yawTo, angleOff, TURN_RATE, THROW_FACE_TOL } from '../render/throw_face.js';

const SEEDS = 800, DT = 1e-3, problems = [], bad = s => { if (problems.length < 20) problems.push(s); };
let n = 0, snap = 0, top = 0, early = 0;
for (let seed = 1; seed <= SEEDS; seed++) for (const e of simGame(seed, {}).ev) {
  const PL = e.plan, RB = PL && PL.rb;
  if (e.k !== 'P' || !RB || !(RB.xfer > 0) || !PL.stand || !PL.CV || !PL.CV.spot || PL.CV.key !== RB.key || !isFinite(PL.arrive)) continue;
  const before = JSON.stringify(PL), spot = PL.CV.spot;
  const y0 = yawTo(spot, PL.stand), y1 = yawTo(spot, RB.to);
  const T = turnPlan(y0, y1, PL.arrive, RB.t0); n++;
  if (T.start < PL.arrive) early++;
  if (JSON.stringify(PL) !== before) bad(`seed ${seed} t ${e.t}: turn changed the engine plan`);
  snap = Math.max(snap, angleOff(y0, y1));
  const off = angleOff(turnYaw(T, RB.t0), y1);
  if (off > THROW_FACE_TOL) bad(`seed ${seed} t ${e.t}: relay ${(off * 180 / Math.PI).toFixed(1)} deg off the pitcher at release`);
  for (let t = T.start; t < RB.t0; t += DT) {
    const w = angleOff(turnYaw(T, t + DT), turnYaw(T, t)) / DT; top = Math.max(top, w);
    if (w > TURN_RATE * 1.001) { bad(`seed ${seed} t ${e.t}: turns at ${w.toFixed(1)} rad/s > ${TURN_RATE}`); break; }
  }
}
console.log(`relay_face: ${n} relays, old snap up to ${(snap * 180 / Math.PI).toFixed(0)} deg in one frame, now top ${top.toFixed(1)} rad/s (cap ${TURN_RATE}), ${early} start before the catch`);
if (n < 20) bad(`only ${n} relays in ${SEEDS} seeds`);
if (problems.length) { for (const s of problems) console.error(`FAIL ${s}`); process.exit(1); }
console.log('relay_face check: OK');
