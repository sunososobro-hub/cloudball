/* #1673 part 2: fielder throws after a catch face the target at the release, and the turn there takes real time.
 * Over seeds 1-40, every in-play throw after a catch (not solo, not the 5-4-3 touch, not the line-drive triple play), with the
 * engine's own catchT, xfer, stand and target, runs render/throw_face.js and fails when
 *   - at the release (catchT + xfer) the body yaw is more than THROW_FACE_TOL off the line from his spot to the target,
 *   - the chest (body yaw + the throw clip's torso yaw at the release, game.js THR_YAW_FT[0]) is more than THROW_FACE_TOL off,
 *   - the turn ever goes faster than TURN_RATE (sampled at 1 ms), or starts after the catch while not done by the release,
 *   - the engine times differ between the plan given and the plan after the turn (the turn never moves an event).
 * The yaw at the catch is the worst case for this check: facing the plate (game.js's face when there is no chase heading).
 * Prints the old one-frame snap (largest turn at the catch) against the new top turn speed and how many turns start before the catch.
 * Usage: node tests/throw_face.check.mjs */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simGame } from '../engine/index.js';
import { turnPlan, turnYaw, yawTo, angleOff, TURN_RATE, THROW_FACE_TOL } from '../render/throw_face.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(ROOT, 'render/game.js'), 'utf8'), m = src.match(/THR_YAW_FT=\[\[0,(-?[\d.]+)\]/);
if (!m) { console.error('FAIL throw_face: THR_YAW_FT not found in render/game.js'); process.exit(1); }
const CHEST_AT_RELEASE = Number(m[1]), DT = 1e-3;
const problems = [], bad = s => problems.push(s);
let n = 0, early = 0, snap = 0, top = 0;
for (let seed = 1; seed <= 40; seed++) for (const e of simGame(seed, {}).ev) {
  const PL = e.plan, p = e.play;
  if (e.k !== 'P' || !PL || !p || PL.solo || PL.touch3 != null || PL.ldTp || !(PL.xfer > 0) || !isFinite(PL.t0) || !PL.stand || !PL.CV) continue;
  const tgt = PL.dp ? PL.PVspot : PL.CV.spot;
  if (!tgt) continue;
  const before = JSON.stringify(PL), rel = PL.catchT + PL.xfer, y0 = Math.atan2(-p.lx, -p.lz), y1 = yawTo(PL.stand, tgt);
  const T = turnPlan(y0, y1, PL.catchT, rel); n++;
  if (JSON.stringify(PL) !== before) bad(`seed ${seed} t ${e.t}: turn changed the engine plan`);
  snap = Math.max(snap, angleOff(y0, y1));
  if (T.start < PL.catchT - 1e-9) early++;
  const yr = turnYaw(T, rel), off = angleOff(yr, y1), chest = angleOff(yr + CHEST_AT_RELEASE, y1);
  if (off > THROW_FACE_TOL) bad(`seed ${seed} t ${e.t} ${PL.fielder}: hips ${(off * 180 / Math.PI).toFixed(1)} deg off the throw at release`);
  if (chest > THROW_FACE_TOL) bad(`seed ${seed} t ${e.t} ${PL.fielder}: chest ${(chest * 180 / Math.PI).toFixed(1)} deg off the throw at release`);
  for (let t = T.start; t < rel; t += DT) {
    const w = angleOff(turnYaw(T, t + DT), turnYaw(T, t)) / DT; top = Math.max(top, w);
    if (w > TURN_RATE * 1.001) { bad(`seed ${seed} t ${e.t} ${PL.fielder}: turns at ${w.toFixed(1)} rad/s > ${TURN_RATE}`); break; }
  }
}
const deg = r => (r * 180 / Math.PI).toFixed(0);
console.log(`throw_face: ${n} throws after a catch, old snap up to ${deg(snap)} deg in one frame, now top ${top.toFixed(1)} rad/s (cap ${TURN_RATE}), ${early} turns start before the catch`);
if (n < 100) bad(`only ${n} throws after a catch in 40 seeds`);
if (problems.length) { for (const s of problems.slice(0, 20)) console.error(`FAIL ${s}`); process.exit(1); }
console.log('throw_face check: OK');
