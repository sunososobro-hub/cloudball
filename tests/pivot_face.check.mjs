/* #1673 part 4: the double-play pivot man faces first base at his release, and the turn takes real time.
 * Over seeds 1-800, every double play (PL.dp, not the 5-4-3 touch) with the engine's own a1 (the catch at the pivot), pxfer
 * (catch to release), stand (where the first throw came from), PVspot and CV.spot (first base): render/throw_face.js turns him
 * from facing the thrower (game.js `face(pv, stand - pv)` before a1) onto first. Fails when
 *   - at the release (a1 + pxfer) his body yaw is more than THROW_FACE_TOL off the line from PVspot to first,
 *   - the turn ever passes TURN_RATE (sampled at 1 ms), or the plan changes an engine time (the turn never moves an event).
 * Prints the old one-frame snap (largest turn at the catch) against the new top speed.
 * Usage: node tests/pivot_face.check.mjs */
import { simGame } from '../engine/index.js';
import { turnPlan, turnYaw, yawTo, angleOff, TURN_RATE, THROW_FACE_TOL } from '../render/throw_face.js';

const SEEDS = 800, DT = 1e-3, problems = [], bad = s => { if (problems.length < 20) problems.push(s); };
let n = 0, snap = 0, top = 0;
for (let seed = 1; seed <= SEEDS; seed++) for (const e of simGame(seed, {}).ev) {
  const PL = e.plan;
  if (e.k !== 'P' || !PL || !PL.dp || PL.touch3 != null || PL.tp || !(PL.pxfer > 0) || !PL.PVspot || !PL.CV || !PL.CV.spot || !PL.stand || !isFinite(PL.a1)) continue;
  const before = JSON.stringify(PL), rel = PL.a1 + PL.pxfer;
  const y0 = yawTo(PL.PVspot, PL.stand), y1 = yawTo(PL.PVspot, PL.CV.spot);
  const T = turnPlan(y0, y1, PL.a1, rel); n++;
  if (JSON.stringify(PL) !== before) bad(`seed ${seed} t ${e.t}: turn changed the engine plan`);
  snap = Math.max(snap, angleOff(y0, y1));
  const off = angleOff(turnYaw(T, rel), y1);
  if (off > THROW_FACE_TOL) bad(`seed ${seed} t ${e.t}: pivot ${(off * 180 / Math.PI).toFixed(1)} deg off first at release`);
  for (let t = T.start; t < rel; t += DT) {
    const w = angleOff(turnYaw(T, t + DT), turnYaw(T, t)) / DT; top = Math.max(top, w);
    if (w > TURN_RATE * 1.001) { bad(`seed ${seed} t ${e.t}: turns at ${w.toFixed(1)} rad/s > ${TURN_RATE}`); break; }
  }
}
console.log(`pivot_face: ${n} double plays, old snap up to ${(snap * 180 / Math.PI).toFixed(0)} deg in one frame, now top ${top.toFixed(1)} rad/s (cap ${TURN_RATE})`);
if (n < 20) bad(`only ${n} double plays in ${SEEDS} seeds`);
if (problems.length) { for (const s of problems) console.error(`FAIL ${s}`); process.exit(1); }
console.log('pivot_face check: OK');
