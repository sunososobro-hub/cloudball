/* #1673 part 2: a fielder's body is on the target at the release. Plain Node; render/release_face.js is the rule game.js `throwPose` runs.
 * Checked: for every thrower yaw (all 360 deg in 5 deg steps) and every throw line of the park (the real rundown / pickoff / catcher / pitcher
 * spots, plus a ring of targets), the turn is finished by REL_TURN_END of the transfer: hips within REL_FACE_TOL of the ball's first direction at the release;
 * the turn takes the short way, never more than 180 deg, never backwards; before the transfer starts the body is where it was; and the old behaviour
 * (no turn) fails the same measure (the owner's "throw from behind the back"). */
import { REL_TURN_END, REL_FACE_TOL, relYaw, faceErr, turnArc } from '../render/release_face.js';
const bad = [], deg = r => r * 180 / Math.PI, ease = x => x * x * (3 - 2 * x), sat = x => Math.min(1, Math.max(0, x));
/* throwers and targets in metres (engine field, +z toward the outfield from home at 0,0): 1B / SS rundown, catcher to 2B / 3B, pitcher pickoff, outfield relay */
const SPOTS = [[19.4, 19.4], [-8, 27], [0, 1], [0, 18.4], [27.4, 27.4], [-27.4, 27.4], [0, 38.8], [0, 60], [-30, 70], [30, 70], [0, 0]];
let n = 0, worst = 0, oldWorst = 0;
for (const a of SPOTS) for (const b of SPOTS) {
  if (a[0] === b[0] && a[1] === b[1]) continue;
  const want = relYaw(a, b);
  for (let d = -180; d < 180; d += 5) {
    const cur = want + d * Math.PI / 180;
    const rel = turnArc(cur, want, ease(sat(1 / REL_TURN_END)));
    const e = faceErr(rel, want), e0 = faceErr(cur, want);
    n++; worst = Math.max(worst, e); oldWorst = Math.max(oldWorst, e0);
    if (e > REL_FACE_TOL) bad.push(`from ${a} to ${b} cur ${d} deg: ${deg(e).toFixed(1)} deg off at the release`);
    if (Math.abs(turnArc(cur, want, 0) - cur) > 1e-9) bad.push(`turn moved before the transfer (${a} -> ${b}, ${d})`);
    let prev = 0;
    for (let k = 0; k <= 10; k++) { const m = Math.abs(turnArc(cur, want, ease(k / 10)) - cur); if (m + 1e-9 < prev || m > Math.PI + 1e-9) bad.push(`turn not monotone / over 180 deg (${a} -> ${b}, ${d})`); prev = m }
  }
}
if (!(oldWorst > Math.PI * .9)) bad.push('the no-turn case should fail the measure (worst ' + deg(oldWorst).toFixed(0) + ' deg)');
if (bad.length) { console.error('release_face.check FAILED\n' + bad.slice(0, 20).join('\n')); process.exit(1) }
console.log(`release_face.check OK: ${n} throws, worst ${deg(worst).toFixed(1)} deg at the release (tol ${deg(REL_FACE_TOL).toFixed(0)}), without the turn ${deg(oldWorst).toFixed(0)}`);
