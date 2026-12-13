/* #1670 part 3: the painted mound clay circle is the regulation one (render/mound_shape.js MOUND_REG: 18 ft circle centred 18 in in front of
 * the rubber), on every layout that paints it: park_looks/tour.js groundAt (look B1, tuft and pebble masks), turf.js fieldKind / fieldDirt
 * (the crisp ground of every tier), and the edge-zone hero band round it. Runs the code at points on and off the circle (no source grep). */
import { MOUND_REG, regMoundY } from '../render/mound_shape.js';
import { groundAt, MOUND_C, MOUND_R, INF_C } from '../render/park_looks/tour.js';
import { fieldKind, fieldDirt, edgeZone } from '../render/park_looks/turf.js';
const bad = [], b = m => bad.push(m), E = .02;
if (MOUND_C[0] !== MOUND_REG.C[0] || MOUND_C[1] !== MOUND_REG.C[1] || MOUND_R !== MOUND_REG.R) b(`tour.js mound circle (${MOUND_C}, ${MOUND_R}) is not MOUND_REG (${MOUND_REG.C}, ${MOUND_REG.R})`);
/* every way out of the centre: clay E inside the regulation circle, grass E outside it (the infield arc and the grass square are far off
   except toward second base, where the skin is clay anyway: only the front half and the sides are tested for grass) */
for (let a = 0; a < 360; a += 15) {
  const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), [cx, cz] = MOUND_REG.C, R = MOUND_REG.R;
  const ix = cx + c * (R - E), iz = cz + s * (R - E), ox = cx + c * (R + E), oz = cz + s * (R + E);
  if (groundAt(ix, iz) !== 'dirt' || fieldKind(ix, iz) !== 'dirt' || !(fieldDirt(ix, iz) > 0)) b(`not clay ${E} m inside the circle at ${a} deg`);
  if (s >= -.2) {
    if (groundAt(ox, oz) !== 'grass' || fieldKind(ox, oz) === 'dirt' || !(fieldDirt(ox, oz) < 0)) b(`clay ${E} m outside the circle at ${a} deg`);
    if (edgeZone(ox, oz) !== 2) b(`no hero band just outside the circle at ${a} deg`);
  }
}
/* the raised mound (part 1's shape) lies on the painted clay: height 0 on and outside the painted edge, > 0 just inside on the front */
if (regMoundY(MOUND_C[0], MOUND_C[1] + MOUND_R + E) !== 0) b('mound height outside the painted circle');
if (!(regMoundY(MOUND_C[0], MOUND_C[1] + MOUND_R - .3) > 0)) b('no mound height inside the painted front edge');
/* the old painted centre (the infield arc's INF_C) is .51 m behind: its front edge is now clay, grass was there before */
const oldFront = INF_C[1] + 2.7 + .1;
if (fieldKind(0, oldFront) !== 'dirt') b(`the old circle's front edge (z ${oldFront.toFixed(2)}) is not clay`);
if (bad.length) { console.log('mound_paint.check FAILED\n' + bad.join('\n')); process.exit(1); }
console.log(`mound_paint.check ok (circle centre z ${MOUND_C[1].toFixed(3)}, r ${MOUND_R.toFixed(3)} m; was ${INF_C[1]} / 2.7)`);
