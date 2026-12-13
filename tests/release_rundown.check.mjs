/* #1673 part 3: the throws of a rundown face their target at the real release (measured, seeds 1-800).
 * Over every pickoff rundown the engine makes, the check replays game.js's rdField facing for the two throwers with the
 * engine's own times and render/rundown.js's positions, and fails when, at the release,
 *   - the first baseman (release R.r1, facing = toward the shortstop's spot at that moment, game.js `face(c, fs - f1)`)
 *     is more than THROW_FACE_TOL off the ball's first direction (his spot -> the shortstop's spot at second at R.r2),
 *   - the shortstop (release R.s0, facing = back along the base path, game.js `face(s, -LINE_DIR)`) is more than
 *     THROW_FACE_TOL off the ball's first direction (his spot -> the first baseman's spot at R.r3).
 * game.js yaw = atan2(dx, dz) (render/throw_face.js yawTo). Prints the worst angle seen for each thrower.
 * Usage: node tests/release_rundown.check.mjs */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const K = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const M = await import(pathToFileURL(path.join(ROOT, 'render/rundown.js')));
const { yawTo, angleOff, THROW_FACE_TOL } = await import(pathToFileURL(path.join(ROOT, 'render/throw_face.js')));
const SEEDS = 800, MIN_RD = 20;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const deg = r => (r * 180 / Math.PI).toFixed(1);
const ssSpot = K.FIELD_HOME.SS;
let n = 0, worst1 = 0, worstS = 0;
for (let s = 1; s <= SEEDS; s++) {
  const g = K.simGame(s, {}, { teams: [s % 4, (s + 1) % 4] });
  for (const e of g.ev) {
    const S = e.plan;
    if (e.k !== 'P' || !e.po || !S || !S.rundown || !S.rd) continue;
    n++;
    const R = S.rd, at = `seed ${s} t ${e.t}`;
    const ss = ssSpot;
    /* 1B: faces the shortstop's spot now; the ball goes to the shortstop's spot at second */
    const f1 = M.rdFirst(S, R.r1), fsNow = M.rdShort(S, R.r1, ss), tgt1 = M.rdShort(S, R.r2, ss);
    const o1 = angleOff(yawTo(f1, fsNow), yawTo(f1, tgt1));
    /* SS: faces back along the base path (-LINE_DIR); the ball goes to the first baseman's spot at R.r3 */
    const fs = M.rdShort(S, R.s0, ss), tgtS = M.rdFirst(S, R.r3), [ux, uz] = M.LINE_DIR;
    const oS = angleOff(Math.atan2(-ux, -uz), yawTo(fs, tgtS));
    worst1 = Math.max(worst1, o1); worstS = Math.max(worstS, oS);
    if (o1 > THROW_FACE_TOL) bad(`${at}: 1B faces ${deg(o1)} deg off his throw at release`);
    if (oS > THROW_FACE_TOL) bad(`${at}: SS faces ${deg(oS)} deg off his throw at release`);
  }
}
console.log(`release_rundown: ${n} rundowns, worst 1B ${deg(worst1)} deg, worst SS ${deg(worstS)} deg (tol ${deg(THROW_FACE_TOL)})`);
if (n < MIN_RD) bad(`only ${n} rundowns in ${SEEDS} seeds`);
if (errs.length) { for (const m of errs) console.error('FAIL ' + m); process.exit(1); }
console.log('OK release_rundown');
