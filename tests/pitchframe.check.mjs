/* Portrait pitch shot (#1457 part 1, render/pitchframe.js). Plain Node, projects real field spots with the module's own camera:
 *   - on a 390 x 844 phone the auto seat becomes the portrait shot; non-auto seats are unchanged
 *   - part 4: landscape (844 x 390, 16:10, 4:3, square) gets the tighter telecast lens: same eye, every figure between LANDSCAPE_FLOOR and LANDSCAPE_TOP,
 *     the batter at least 1.3 x as tall on screen as on the old lens; `wide` false keeps the old seat
 *   - every figure in the pitch frame is on screen: pitcher head / feet / release hand, both batter boxes (head, feet, bat at 1.7 m reach),
 *     catcher, plate umpire, and the ball's path from release to the plate
 *   - the batter-catcher-umpire group spans at least PORTRAIT_GROUP_MIN of the frame height; the pitcher is above the group's heads;
 *     nothing sits under PORTRAIT_FLOOR (the HUD band on the bottom edge)
 *   - deterministic. static.mjs runs this file. Usage: node tests/pitchframe.check.mjs */
import { pitchSeat, entryWeight, portraitEntry, project, isPortrait, PORTRAIT_GROUP_MIN, PORTRAIT_FLOOR, LANDSCAPE_FLOOR, LANDSCAPE_TOP } from '../render/pitchframe.js';
import { FIELD_SPOTS, spotXZ } from '../engine/index.js';
const problems = [], bad = m => problems.push(m);
const PHONE = 390 / 844, WIDE = 844 / 390, DESK = 16 / 10;
const AUTO = { x: 1.6, y: 16, z: -112, tx: 0, ty: 1, tz: 0, fov: 5.5, cam: true, auto: true }, BACK = { x: 0, y: 5.4, z: 31.6, tx: 0, ty: 1, tz: -30, fov: 55 };
const s = pitchSeat(AUTO, PHONE);
if (s === AUTO || !s.portrait || !s.auto) bad('portrait phone should get the portrait shot');
for (const a of [0, NaN, undefined]) if (pitchSeat(AUTO, a) !== AUTO) bad(`aspect ${a} should keep the auto seat`);
for (const a of [WIDE, DESK, 4 / 3, 1]) {
  const w = pitchSeat(AUTO, a);
  if (w === AUTO || w.portrait || !w.auto || !w.cam || w.x !== AUTO.x || w.y !== AUTO.y || w.z !== AUTO.z || !(w.fov < AUTO.fov)) bad(`aspect ${a}: landscape should keep the telecast eye on a tighter lens`);
  if (pitchSeat(AUTO, a) !== w) bad(`aspect ${a}: landscape seat should be the same object every frame`);
  if (pitchSeat(AUTO, a, false) !== AUTO) bad(`aspect ${a}: wide off should keep the auto seat`);
}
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
/* part 4: the landscape telecast lens */
for (const a of [WIDE, DESK, 4 / 3, 1]) {
  const w = pitchSeat(AUTO, a), L = {};
  for (const k in pts) { const q = project(w, a, pts[k]); L[k] = q; if (!q || Math.abs(q[0]) > .95 || q[1] < LANDSCAPE_FLOOR || q[1] > LANDSCAPE_TOP) bad(`${k} outside the landscape frame (HUD bands) at aspect ${a.toFixed(2)}: ${q && q.map(v => v.toFixed(2))}`); }
  if (problems.length) break;
  const h = (L['batterHead-1'][1] - L['batterFeet-1'][1]) / 2, o = project(AUTO, a, [-BOX_X, 1.9, 0]), of = project(AUTO, a, [-BOX_X, 0, 0]), h0 = (o[1] - of[1]) / 2;
  if (!(h >= 1.3 * h0)) bad(`aspect ${a.toFixed(2)}: batter ${(h * 100).toFixed(0)} % of the height, old lens ${(h0 * 100).toFixed(0)} %; want >= 1.3 x`);
  if (a === WIDE && !problems.length) console.log(`pitchframe: landscape batter ${(h * 100).toFixed(0)} % of height (old lens ${(h0 * 100).toFixed(0)} %), pitcher feet y ${L.pitcherFeet[1].toFixed(2)}, umpire head y ${L.umpHead[1].toFixed(2)}`);
}
if (JSON.stringify(project(s, PHONE, [0, 1, 0])) !== JSON.stringify(project(pitchSeat(AUTO, PHONE), PHONE, [0, 1, 0]))) bad('not deterministic');
/* A hitter crossing behind the umpire is closer than one standing in the box. */
for (const a of [.44, PHONE, 390/753, .6, .75, .95]) for (const side of [-1,1]) {
  if (portraitEntry(a,0) || portraitEntry(WIDE,side)) throw Error('entry leaked into pitch/landscape');
  if (entryWeight(side*.9,0)!==side || entryWeight(side*.9,12)!==0) throw Error('entry hand-off');
  for (let i=0; i<=100; i++) {
    const t=i/100;
    for (const [x,z,w] of [[3*t,4.2,entryWeight(.9,6.23-3*t)], [3-.4*t,4.2-3.2*t,entryWeight(.9,3.23*(1-t))], [2.6-1.7*t,1-.85*t,1-t]]) {
      const cam={...pitchSeat(AUTO,a),...portraitEntry(a,side*w,z)};
      if (cam.z>=20) throw Error('crossed backstop');
      for (const p of [[side*(x+.55),1.9,z+.15],[side*x,0,z],[-side*.7,0,2.6],[0,2.2,-18.4]]) {
        const [u,v]=project(cam,a,p);
        if (!Number.isFinite(u+v) || Math.abs(u)>1 || v<PORTRAIT_FLOOR || v>.8) throw Error('walk-up off screen '+[a,side,t,p,u,v]);
      }
    }
  }
}
if (problems.length) { console.error('pitchframe.check FAILED:\n' + problems.join('\n')); process.exit(1); }
console.log('pitchframe.check OK');
