/* Portrait pitch shot (#1457 part 1, render/pitchframe.js). Plain Node, projects real field spots with the module's own camera:
 *   - on a 390 x 844 phone the auto seat becomes the portrait shot; landscape (844 x 390, 16:10) and non-auto seats are unchanged
 *   - every figure in the pitch frame is on screen: pitcher head / feet / release hand, both batter boxes (head, feet, bat at 1.7 m reach),
 *     catcher, plate umpire, and the ball's path from release to the plate
 *   - the batter-catcher-umpire group spans at least PORTRAIT_GROUP_MIN of the frame height; the pitcher is above the group's heads;
 *     nothing sits under PORTRAIT_FLOOR (the HUD band on the bottom edge)
 *   - deterministic. static.mjs runs this file. Usage: node tests/pitchframe.check.mjs */
import { pitchSeat, project, isPortrait, PORTRAIT_GROUP_MIN, PORTRAIT_FLOOR } from '../render/pitchframe.js';
import { FIELD_SPOTS, spotXZ } from '../engine/index.js';
const problems = [], bad = m => problems.push(m);
const PHONE = 390 / 844, WIDE = 844 / 390, DESK = 16 / 10;
const AUTO = { x: 1.6, y: 16, z: -112, tx: 0, ty: 1, tz: 0, fov: 5.5, cam: true, auto: true }, BACK = { x: 0, y: 5.4, z: 31.6, tx: 0, ty: 1, tz: -30, fov: 55 };
const s = pitchSeat(AUTO, PHONE);
if (s === AUTO || !s.portrait || !s.auto) bad('portrait phone should get the portrait shot');
for (const a of [WIDE, DESK, 1, 0, NaN, undefined]) if (pitchSeat(AUTO, a) !== AUTO) bad(`aspect ${a} should keep the auto seat`);
if (pitchSeat(BACK, PHONE) !== BACK) bad('a fixed seat must stay as chosen');
if (!isPortrait(PHONE) || isPortrait(WIDE)) bad('isPortrait');
const [px, pz] = spotXZ(...FIELD_SPOTS.P), [cx, cz] = spotXZ(...FIELD_SPOTS.C);
const BAT_REACH = 1.7, BOX_X = .9, UMP = [.3, 2.6];
const pts = {
  pitcherHead: [px, 2.15, pz], pitcherFeet: [px, .25, pz], release: [px + .5, 2.2, pz + 1],
  catcherHead: [cx, 1.15, cz], umpHead: [UMP[0], 1.8, UMP[1]], umpFeet: [UMP[0], 0, UMP[1]]
};
for (const side of [-1, 1]) Object.assign(pts, { ['batterHead' + side]: [side * BOX_X, 1.9, 0], ['batterFeet' + side]: [side * BOX_X, 0, 0], ['batTip' + side]: [-side * (BAT_REACH - BOX_X), 1.5, .3], ['batBack' + side]: [side * (BOX_X + BAT_REACH - BOX_X), 1.5, .3] });
for (let i = 0; i <= 10; i++) { const k = i / 10; pts['ball' + i] = [px + .5 * (1 - k), 2.2 + (.8 - 2.2) * k, (pz + 1) * (1 - k)]; }
const P = {};
for (const k in pts) { const q = project(s, PHONE, pts[k]); P[k] = q; if (!q || Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1) bad(`${k} off the portrait frame: ${q && q.map(v => v.toFixed(2))}`); }
if (!problems.length) {
  const top = Math.max(P.catcherHead[1], P.umpHead[1], P['batterHead-1'][1], P.batterHead1[1]), bot = Math.min(P.umpFeet[1], P['batterFeet-1'][1], P.batterFeet1[1]);
  const share = (top - bot) / 2;
  if (share < PORTRAIT_GROUP_MIN) bad(`plate group ${(share * 100).toFixed(0)} % of the frame height, want >= ${(PORTRAIT_GROUP_MIN * 100).toFixed(0)} %`);
  if (!(P.pitcherFeet[1] > top)) bad('pitcher should stand above the plate group');
  for (const k in P) if (P[k][1] < PORTRAIT_FLOOR) bad(`${k} at y ${P[k][1].toFixed(2)} is under the HUD band (< ${PORTRAIT_FLOOR})`);
  const old = project(AUTO, PHONE, [-BOX_X, 1.9, 0]), oldF = project(AUTO, PHONE, [-BOX_X, 0, 0]);
  console.log(`pitchframe: portrait plate group ${(share * 100).toFixed(0)} % of height (old seat batter ${((old[1] - oldF[1]) / 2 * 100).toFixed(0)} %), pitcher feet at y ${P.pitcherFeet[1].toFixed(2)}`);
}
if (JSON.stringify(project(s, PHONE, [0, 1, 0])) !== JSON.stringify(project(pitchSeat(AUTO, PHONE), PHONE, [0, 1, 0]))) bad('not deterministic');
if (problems.length) { console.error('pitchframe.check FAILED:\n' + problems.join('\n')); process.exit(1); }
console.log('pitchframe.check OK');
