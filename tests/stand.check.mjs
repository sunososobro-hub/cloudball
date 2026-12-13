/* #1670 part 2: everyone stands on the drawn mound (render/stand.js, pure). A figure on the rubber is raised by the surface under it,
 * one off the mound is not, a hidden one or one parented elsewhere is not; the undo takes off exactly what was added (the poses see
 * their own y again); the ball in the air keeps its height and a ball rolling over the mound rides on it. Runs against the regulation
 * surface (render/mound_shape.js) the drawn mound moves to next, so the numbers are the real ones. */
const { liftFigures, ballFloor } = await import('../render/stand.js');
const { MOUND_REG: M, regMoundY: Y } = await import('../render/mound_shape.js');
const bad = [], fail = m => bad.push(m), near = (a, b, e = 1e-12) => Math.abs(a - b) <= e;
const root = { name: 'scene' }, other = { name: 'dugout' };
const fig = (x, y, z, o = {}) => ({ g: { position: { x, y, z }, visible: o.visible !== false, parent: o.parent || root } });

const rubberZ = (M.RUBBER[2] + M.RUBBER[3]) / 2;
const P = fig(0, 0, rubberZ), crouch = fig(.2, -.31, rubberZ + .1), C = fig(0, 0, -.6), SS = fig(-6, 0, -26),
  far = fig(0, 0, M.C[1] + M.R + .01), hid = fig(0, 0, rubberZ, { visible: false }), nested = fig(0, 0, rubberZ, { parent: other }),
  slope = fig(.1, 0, M.C[1] + M.R / 2);
const all = [P, crouch, C, SS, far, hid, nested, slope, null, {}];
const before = all.map(f => f && f.g ? f.g.position.y : null);
const undo = liftFigures(all, Y, root);

if (!near(P.g.position.y, M.H)) fail(`pitcher on the rubber at ${P.g.position.y}, want the crown ${M.H}`);
if (!near(crouch.g.position.y, -.31 + Y(.2, rubberZ + .1))) fail(`a crouch keeps its own drop on top of the surface: ${crouch.g.position.y}`);
for (const [n, f] of [['catcher', C], ['shortstop', SS], ['just outside the circle', far]]) if (f.g.position.y !== 0) fail(`${n} lifted to ${f.g.position.y}`);
if (hid.g.position.y !== 0) fail('a hidden figure was lifted');
if (nested.g.position.y !== 0) fail('a figure in another group (local position) was lifted');
const sy = Y(.1, M.C[1] + M.R / 2);
if (!(sy > 0 && sy < M.H) || !near(slope.g.position.y, sy)) fail(`a fielder crossing the front slope at ${slope.g.position.y}, want ${sy} (between 0 and the crown)`);

undo();
all.forEach((f, i) => { if (f && f.g && f.g.position.y !== before[i]) fail(`undo left figure ${i} at ${f.g.position.y}, was ${before[i]}`); });
undo();   /* a second call is harmless */
if (P.g.position.y !== 0) fail('a second undo moved the pitcher again');

/* the ball: R = ball radius */
const R = .042;
if (ballFloor(1.8, 0, rubberZ + 1, R, Y) !== 0) fail('a pitched ball in the air over the mound was moved');
if (ballFloor(R, -6, -26, R, Y) !== 0) fail('a ball rolling on the infield was moved');
const roll = ballFloor(R, 0, M.C[1], R, Y);
if (!near(R + roll, Y(0, M.C[1]) + R, 1e-12)) fail(`a ball rolling over the mound centre sits at ${R + roll}, want ${Y(0, M.C[1]) + R}`);
if (ballFloor(M.H + R + .01, 0, rubberZ, R, Y) !== 0) fail('a ball just above the crown was moved');

if (bad.length) { console.error(`stand: ${bad.length} wrong\n  ` + bad.slice(0, 12).join('\n  ')); process.exit(1); }
console.log(`stand ok: pitcher +${(M.H * 1000).toFixed(0)} mm on the crown, slope ${(sy * 1000).toFixed(0)} mm, off-mound 0, undo exact, ball rides the mound only when low`);
