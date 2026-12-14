/* #1673 part 8: the pitcher faces the base at his pickoff release, and his turn takes real time.
 * Over seeds 1-400, every pickoff throw (engine e.po, plan S): he starts facing the plate (game.js poField y0) and render/throw_face.js
 * poTurnW (the formula game.js uses) turns him onto the base S.CV.spot, done PO_XFER s before the release S.t0. Fails when
 *   - at the release his yaw is more than THROW_FACE_TOL off the line from the mound to the base,
 *   - the turn passes TURN_RATE (sampled at 1 ms), or would have to start before the frame (S.t0 - PO_XFER - PO_TURN < 0),
 *   - after a throw-over that does not get him (S.back) the turn back is not finished before the next pitch frame is drawn.
 * Prints the biggest turn and the top rate. Usage: node tests/pickoff_face.check.mjs */
import { simGame, FIELD_SPOTS, spotXZ } from '../engine/index.js';
import { poTurnW, PO_TURN, PO_XFER, yawTo, angleOff, TURN_RATE, THROW_FACE_TOL } from '../render/throw_face.js';

const SEEDS = 400, DT = 1e-3, problems = [], bad = s => { if (problems.length < 20) problems.push(s); };
const MOUND = spotXZ(...FIELD_SPOTS.P), PLATE = [0, 0];
let n = 0, backs = 0, maxTurn = 0, top = 0, maxOff = 0;
for (let seed = 1; seed <= SEEDS; seed++) for (const e of simGame(seed, {}).ev) {
  const S = e.plan;
  if (e.k !== 'P' || !e.po || !S || !S.CV || !S.CV.spot || !isFinite(S.t0)) continue;
  n++;
  const y0 = yawTo(MOUND, PLATE), y1 = yawTo(MOUND, S.CV.spot), ts = S.t0 - PO_XFER, back = S.safe && S.back ? S.back.arrive : null;
  const yaw = u => y0 + Math.atan2(Math.sin(y1 - y0), Math.cos(y1 - y0)) * poTurnW(u, ts, back);
  maxTurn = Math.max(maxTurn, angleOff(y0, y1));
  const off = angleOff(yaw(S.t0), y1); maxOff = Math.max(maxOff, off);
  if (off > THROW_FACE_TOL) bad(`seed ${seed} t ${e.t}: ${(off * 180 / Math.PI).toFixed(1)} deg off the base at release`);
  if (ts - PO_TURN < 0) bad(`seed ${seed} t ${e.t}: turn would start ${(ts - PO_TURN).toFixed(2)} s before the frame`);
  let prev = yaw(ts - PO_TURN);
  for (let u = ts - PO_TURN + DT; u <= S.t0 + DT; u += DT) {
    const y = yaw(u), r = angleOff(y, prev) / DT; prev = y; top = Math.max(top, r);
    if (r > TURN_RATE * 1.001) { bad(`seed ${seed} t ${e.t}: pitcher turns ${r.toFixed(1)} rad/s > ${TURN_RATE}`); break; }
  }
  if (back != null) { backs++; if (angleOff(yaw(back + PO_TURN), y0) > 1e-6) bad(`seed ${seed} t ${e.t}: not back facing the plate after the throw-over`); }
}
if (n < 30) bad(`only ${n} pickoffs in ${SEEDS} seeds`);
console.log(`pickoff_face: ${n} pickoffs (${backs} throw-overs that do not get him), biggest turn ${(maxTurn * 180 / Math.PI).toFixed(0)} deg, top ${top.toFixed(1)} rad/s (cap ${TURN_RATE}), worst yaw off at release ${(maxOff * 180 / Math.PI).toFixed(2)} deg`);
if (problems.length) { for (const s of problems) console.error(`FAIL ${s}`); process.exit(1); }
console.log('pickoff_face check: OK');
