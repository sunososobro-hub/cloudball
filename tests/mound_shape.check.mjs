/* #1670 part 1: the regulation mound (render/mound_shape.js, pure). Crown 10 in, 18 ft circle centred 18 in in front of the rubber,
 * a level 5 ft x 34 in table, and from 6 in in front of the rubber a fall of 1 in per ft toward home that ends on the infield
 * level at the circle. The sides and the back blend down with no step and nothing a man could not stand on. */
const { MOUND_REG: M, regMoundY: Y, regMoundSlope } = await import('../render/mound_shape.js');
const bad = [], fail = m => bad.push(m);
const IN = .0254, FT = .3048, near = (a, b, e) => Math.abs(a - b) <= e, mm = v => (v * 1000).toFixed(1) + ' mm';
const [rx0, rx1, rz0, rz1] = M.RUBBER, front = rz1;

/* the numbers themselves */
if (!near(M.H, .254, 1e-9)) fail(`crown ${M.H} m, want .254 (10 in)`);
if (!near(M.R * 2, 18 * FT, 1e-9)) fail(`circle ${M.R * 2} m across, want 18 ft`);
if (!near(M.SLOPE, 1 / 12, 1e-9)) fail(`front fall ${M.SLOPE}, want 1 in per ft`);
if (!near(M.C[1] - front, 18 * IN, 1e-9) || M.C[0] !== 0) fail(`centre ${M.C}, want 18 in in front of the rubber's front edge ${front}`);
if (!near(rx1 - rx0, 24 * IN, .01) || !near(rz1 - rz0, 6 * IN, .003)) fail(`rubber ${M.RUBBER} is not 24 in x 6 in`);

/* crown: the whole table is level at 10 in (the rubber, 6 in in front, 18 in each side, 22 in behind) */
for (let x = rx0 - 18 * IN; x <= rx1 + 18 * IN + 1e-9; x += .05) for (let z = rz0 - 22 * IN; z <= front + 6 * IN + 1e-9; z += .05)
  if (!near(Y(x, z), M.H, 1e-9)) fail(`table (${x.toFixed(2)}, ${z.toFixed(2)}) at ${mm(Y(x, z))}, want ${mm(M.H)}`);
if (bad.length < 4) for (let x = -M.R; x <= M.R; x += .05) for (let z = M.C[1] - M.R; z <= M.C[1] + M.R; z += .05)
  if (Y(x, z) > M.H + 1e-9 || Y(x, z) < 0) fail(`(${x.toFixed(2)}, ${z.toFixed(2)}) at ${mm(Y(x, z))}: outside 0..crown`);

/* front slope: every foot toward home loses one inch, across the rubber's width, down to the infield level at the circle */
const z0 = front + 6 * IN;
for (const x of [0, rx0, rx1, .15, -.15]) for (let k = 0; k <= 9; k++) {
  const want = M.H - k * IN, got = Y(x, z0 + k * FT);
  if (!near(got, want, 5e-4)) fail(`front slope x ${x}: ${k} ft down it ${mm(got)}, want ${mm(want)}`); }
if (!near(M.C[1] + M.R, z0 + 10 * FT, 1e-9)) fail('the ruled slope does not end at the front of the circle');
if (Y(0, z0 + 10 * FT - .01) > .002) fail(`front edge still ${mm(Y(0, z0 + 10 * FT - .01))} high 1 cm inside the circle`);
if (!near(regMoundSlope(0, z0 + 5 * FT), 1 / 12, 1e-6)) fail(`slope 5 ft down the front ${regMoundSlope(0, z0 + 5 * FT)}, want 1/12`);

/* circle: nothing outside it, the rim meets the infield (no lip), and no step or wall anywhere inside */
let steep = 0, rim = 0;
for (let a = 0; a < 360; a += 3) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180);
  if (Y(M.C[0] + c * (M.R + .001), M.C[1] + s * (M.R + .001)) !== 0) fail(`not 0 outside the circle at ${a} deg`);
  rim = Math.max(rim, Y(M.C[0] + c * (M.R - .02), M.C[1] + s * (M.R - .02)));
  for (let r = 0; r < M.R - .011; r += .02) steep = Math.max(steep, regMoundSlope(M.C[0] + c * r, M.C[1] + s * r)); }
if (rim > .004) fail(`rim: ${mm(rim)} high 2 cm inside the circle (a lip)`);
const STEEP_MAX = .3;   /* rise over run a cleat stands on; the ruled front is .083 */
if (steep > STEEP_MAX) fail(`steepest fall ${steep.toFixed(3)}, cap ${STEEP_MAX}`);
for (let x = -M.R; x <= M.R; x += .025) for (let z = M.C[1] - M.R; z <= M.C[1] + M.R; z += .025) {   /* the prop's 2.5 cm grid */
  const d = Math.max(Math.abs(Y(x + .025, z) - Y(x, z)), Math.abs(Y(x, z + .025) - Y(x, z)));
  if (d > .025 * STEEP_MAX + 1e-9) { fail(`step of ${mm(d)} at (${x.toFixed(2)}, ${z.toFixed(2)})`); break; } }

/* behind the rubber and beside it the mound really comes down (it is a mound, not a plateau out to the circle) */
if (!(Y(0, M.C[1] - M.R + .3) < M.H * .2)) fail(`back: ${mm(Y(0, M.C[1] - M.R + .3))} 30 cm inside the back edge`);
if (!(Y(M.R - .3, M.C[1]) < M.H * .2)) fail(`side: ${mm(Y(M.R - .3, M.C[1]))} 30 cm inside the side edge`);
if (Y(1.2, rz0) !== Y(-1.2, rz0)) fail('left and right sides differ');

if (bad.length) { console.error('mound_shape.check FAIL\n  ' + bad.slice(0, 12).join('\n  ')); process.exit(1); }
console.log(`mound_shape.check OK (crown ${mm(M.H)}, front 1 in / ft, steepest side ${steep.toFixed(3)})`);
