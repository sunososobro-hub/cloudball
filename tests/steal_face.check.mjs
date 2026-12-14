/* #1673 part 6: the catcher faces the base at his steal release, and his turn from the pitcher never passes TURN_RATE.
 * Over seeds 1-400, every steal (engine e.sbGo, plan S): the catcher's yaw at the catch is toward the pitcher (game.js catcherThrow
 * a0 = atan2(-x, -z) from his spot), the target is the covering man's spot S.CV.spot; render/throw_face.js blendYaw is the shipped formula.
 * Fails when
 *   - at the release (S.t0) his yaw is more than THROW_FACE_TOL off the line to the base,
 *   - the turn between the catch and the transfer end passes TURN_RATE (sampled at 1 ms),
 *   - the engine gives less than C_XFER_BLEND between his catch and the release (the turn would be cut off).
 * Usage: node tests/steal_face.check.mjs */
import { simGame } from '../engine/index.js';
import { ARRIVE, CATCH_SNAP } from '../engine/constants.js';
import { blendYaw, yawTo, angleOff, TURN_RATE, THROW_FACE_TOL, C_XFER_BLEND } from '../render/throw_face.js';

const SEEDS = 400, problems = [], bad = s => { if (problems.length < 20) problems.push(s); };
const MITT = [0, 1.2];   /* the catcher stands behind the plate on the centre line; game.js shifts him by cShift(e), a few dm, which the 38 m target dwarfs */
let n = 0, maxTurn = 0, maxRate = 0, maxOff = 0;
for (let seed = 1; seed <= SEEDS; seed++) for (const e of simGame(seed, {}).ev) {
  const S = e.plan;
  if (e.k !== 'P' || !e.sbGo || !S || !S.CV || !S.CV.spot || !isFinite(S.t0)) continue;
  n++;
  const catchAt = ARRIVE + CATCH_SNAP, y0 = Math.atan2(-MITT[0], -MITT[1]), y1 = yawTo(MITT, S.CV.spot);
  if (S.t0 - catchAt < C_XFER_BLEND) bad(`seed ${seed} t ${e.t}: only ${(S.t0 - catchAt).toFixed(3)} s from catch to release`);
  const off = angleOff(blendYaw(y0, y1, S.t0 - catchAt), y1); maxOff = Math.max(maxOff, off);
  if (off > THROW_FACE_TOL) bad(`seed ${seed} t ${e.t}: ${(off * 180 / Math.PI).toFixed(1)} deg off the base at release`);
  maxTurn = Math.max(maxTurn, angleOff(y0, y1));
  let prev = blendYaw(y0, y1, 0);
  for (let t = 1e-3; t <= C_XFER_BLEND + 1e-3; t += 1e-3) {
    const y = blendYaw(y0, y1, t), r = angleOff(y, prev) / 1e-3; prev = y; maxRate = Math.max(maxRate, r);
    if (r > TURN_RATE) { bad(`seed ${seed} t ${e.t}: catcher turns ${r.toFixed(1)} rad/s`); break; }
  }
}
if (n < 50) problems.push(`only ${n} steals measured`);
console.log(`steal_face: ${n} steals, biggest turn ${(maxTurn * 180 / Math.PI).toFixed(1)} deg, top rate ${maxRate.toFixed(1)} rad/s (cap ${TURN_RATE}), worst yaw off at release ${(maxOff * 180 / Math.PI).toFixed(2)} deg`);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('steal_face.check: OK');
