/* #1625 part 1: the flight of a batted ball (engine/rules/flight.js). Every flight of 1000 seeded launches is a valid one: energy
 * never rises, the ball never goes under the ground, it comes to rest, and carry / hang / peak / land are the integrated ones; the
 * same launch twice gives the same samples; spin, speed and the wall act the right way; the engine's surface map is the picture's.
 * Usage: node tests/flight.check.mjs */
import * as K from '../engine/constants.js';
import { mulberry32, spotXZ } from '../engine/index.js';
import { flightOf, flightAt, surfaceAt, flightForCarry } from '../engine/rules/flight.js';
import { onDirt, TRACK_R0, TRACK_R1 } from '../render/dust.js';
import { ROLL_E, ROLL_DECEL_GRASS, ROLL_DECEL_DIRT } from '../render/roll.js';

const bad = []; const ok = (c, m) => { if (!c && bad.length < 20) bad.push(m); };
const EPS = 1e-9, E_TOL = 1e-6, yG = K.BALL_R;
const energy = (f, i) => (f.VH[i] * f.VH[i] + f.VY[i] * f.VY[i]) / 2 + K.FLIGHT_G * f.Y[i];

const R = mulberry32(1625); let overs = 0, hopped = 0, walls = 0, rolls = 0;
for (let k = 0; k < 1000; k++) {
  const L = { ev: 15 + R() * 40, la: -20 + R() * 90, spray: -60 + R() * 120, spin: -1500 + R() * 4500 }, tag = `#${k} ${JSON.stringify(L)}`;
  const f = flightOf(L);
  ok(JSON.stringify(flightOf(L)) === JSON.stringify(f), `${tag}: the same launch gives another flight`);
  ok(f.n === f.T.length && f.n > 2 && f.T[0] === 0 && f.H[0] === 0 && f.Y[0] === K.FLIGHT_CONTACT_H, `${tag}: does not start at the bat`);
  let top = -1, topI = 0, first = -1;
  for (let i = 0; i < f.n; i++) {
    if (i) {
      ok(f.T[i] >= f.T[i - 1] && f.T[i] - f.T[i - 1] <= K.FLIGHT_DT + EPS, `${tag}: time step ${f.T[i] - f.T[i - 1]} at sample ${i}`);
      ok(energy(f, i) <= energy(f, i - 1) + E_TOL, `${tag}: energy rises at t=${f.T[i]} (${energy(f, i - 1)} -> ${energy(f, i)})`);
    }
    ok(f.Y[i] >= yG - EPS, `${tag}: under the ground at t=${f.T[i]} (y=${f.Y[i]})`);
    ok(Number.isFinite(f.H[i] + f.Y[i] + f.VH[i] + f.VY[i]), `${tag}: not a number at sample ${i}`);
    if (f.Y[i] > top) { top = f.Y[i]; topI = i; }
    if (first < 0 && i && f.Y[i] <= yG + EPS) first = i;
    if (Math.abs(L.spray) <= K.FAIR_DEG && !f.over) ok(f.H[i] <= K.FENCE_R + EPS, `${tag}: through the wall (h=${f.H[i]})`);
  }
  /* the numbers the event will carry are the integrated ones */
  ok(Math.abs(f.peak - top) < EPS && Math.abs(f.peakT - f.T[topI]) < EPS, `${tag}: peak ${f.peak} at ${f.peakT}, samples say ${top} at ${f.T[topI]}`);
  ok(first > 0 && f.hang === f.T[first] && f.carry === f.H[first], `${tag}: hang / carry are not the first touch`);
  const a = flightAt(f, f.hang), [lx, lz] = spotXZ(L.spray, f.carry);
  ok(Math.abs(a.y - yG) < EPS && Math.abs(a.h - f.carry) < EPS && Math.abs(a.x - lx) < EPS && Math.abs(a.z - lz) < EPS && f.land[0] === lx && f.land[1] === lz, `${tag}: the ball is not at land at hang`);
  ok(Math.abs(flightAt(f, f.peakT).y - f.peak) < EPS, `${tag}: not at peak at peakT`);
  ok(f.touches.length >= 1 && f.touches[0].t === f.hang && f.touches[0].surf === surfaceAt(lx, lz, L.spray), `${tag}: first touch`);
  /* it ends at rest, on the ground, and stays there */
  const last = f.n - 1, end = flightAt(f, f.dur + 5);
  ok(f.dur < K.FLIGHT_MAX_T && f.VH[last] === 0 && f.VY[last] === 0 && Math.abs(f.Y[last] - yG) < EPS, `${tag}: not at rest at the end (t=${f.dur})`);
  ok(end.h === f.rest.h && end.vh === 0 && f.rest.t === f.dur && end.x === f.rest.x && end.z === f.rest.z, `${tag}: moves after rest`);
  ok(flightAt(f, -1).h === 0 && flightAt(f, -1).y === K.FLIGHT_CONTACT_H, `${tag}: not at the bat before contact`);
  /* a point between two samples lies between them */
  const tm = f.dur * R(), m = flightAt(f, tm), j = f.T.findIndex(t => t > tm), lo = Math.min(f.H[j - 1], f.H[j]), hi = Math.max(f.H[j - 1], f.H[j]);
  ok(j > 0 && m.h >= lo - EPS && m.h <= hi + EPS, `${tag}: flightAt(${tm}) is outside its samples`);
  /* each bounce is lower than the last one */
  let prev = Infinity;
  for (let b = 0; b + 1 < f.touches.length; b++) {
    let apex = 0; for (let i = 0; i < f.n; i++) if (f.T[i] > f.touches[b].t && f.T[i] < f.touches[b + 1].t && f.Y[i] > apex) apex = f.Y[i];
    ok(apex < prev + EPS, `${tag}: bounce ${b + 1} is higher than the one before`); prev = apex;
  }
  /* the wall */
  if (f.over) {
    overs++; if (f.touches.length > 1) hopped++;
    const w = flightAt(f, f.overT), n = f.touches.length;
    ok(f.wallY > K.FLIGHT_WALL_H && Math.abs(w.h - K.FENCE_R) < 1e-6 && Math.abs(w.y - f.wallY) < EPS && Math.abs(L.spray) <= K.FAIR_DEG, `${tag}: over the wall at ${f.wallY} m`);
    ok(f.rest.h > K.FENCE_R && f.rest.t === f.touches[n - 1].t && (f.carry > K.FENCE_R) === (n === 1) && f.rollT === null, `${tag}: over the wall but down at ${f.rest.h} m after ${n} touches`);
  } else ok(f.overT === null && f.wallY === null, `${tag}: wall height without going over`);
  if (f.wallT !== null) { walls++; const w = flightAt(f, f.wallT); ok(Math.abs(w.h - K.FENCE_R) < 1e-6 && w.y <= K.FLIGHT_WALL_H + EPS, `${tag}: wall hit away from the wall`); }
  if (f.rollT !== null) { rolls++; ok(f.rollT >= f.hang && f.rollT <= f.dur, `${tag}: roll starts at ${f.rollT}`); }
}
ok(overs > 20 && hopped > 3 && walls > 20 && rolls > 500, `the 1000 launches do not cover the cases: ${overs} over the wall (${hopped} on a bounce), ${walls} wall hits, ${rolls} rolls`);

/* physics acts the right way. 100 mph at 28 degrees with 1800 rpm of backspin carries about 400 ft (122 m) in the tracked game:
 * a band, not a fit. Without air it would be v^2 sin(2a) / g. */
const MPH = 0.44704, std = flightOf({ ev: 100 * MPH, la: 28, spin: 1800 });
ok(std.carry > 115 && std.carry < 130, `100 mph at 28 deg carries ${std.carry} m (about 122 in the tracked game)`);
ok(std.hang > 4.5 && std.hang < 6.5 && std.peak > 20 && std.peak < 35, `100 mph at 28 deg: hang ${std.hang} s, peak ${std.peak} m`);
const noSpin = flightOf({ ev: 100 * MPH, la: 28, spin: 0 }), top = flightOf({ ev: 100 * MPH, la: 28, spin: -1800 });
ok(top.carry < noSpin.carry && noSpin.carry < std.carry && top.hang < noSpin.hang && noSpin.hang < std.hang, 'backspin does not carry farther than no spin, or topspin not shorter');
const vac = (100 * MPH) ** 2 * Math.sin(56 * Math.PI / 180) / K.FLIGHT_G;
ok(noSpin.carry < vac * 0.75 && noSpin.carry > vac * 0.4, `no spin: ${noSpin.carry} m against ${vac} m without air`);
let pc = 0; for (let ev = 20; ev <= 54; ev += 2) { const c = flightOf({ ev, la: 20, spray: 80 }).carry; ok(c > pc, `a faster ball (${ev} m/s) does not carry farther`); pc = c; }
const pop = flightOf({ ev: 35, la: 75 }), gb = flightOf({ ev: 40, la: -6, spin: -600 });
ok(pop.hang > 4.5 && pop.carry < 45, `pop-up: hang ${pop.hang} s, ${pop.carry} m`);
ok(gb.hang < 0.4 && gb.peak === K.FLIGHT_CONTACT_H && gb.touches.length >= 2 && gb.rest.h > 40, `grounder: first touch ${gb.hang} s, rest at ${gb.rest.h} m`);
/* the same line drive: over a 3 m wall or off it */
const off = flightOf({ ev: 42, la: 12, spin: 1200 }), foul = flightOf({ ev: 42, la: 12, spin: 1200, spray: 60 });
ok(off.wallT !== null && off.rest.h < K.FENCE_R && foul.wallT === null && foul.rest.h > K.FENCE_R, 'the wall stands only between the foul lines');

/* one field map: the engine's surfaces are the picture's dirt (render/dust.js), the bounce and roll numbers those of render/roll.js */
let cells = 0;
for (let x = -119.83; x < 120; x += 1.37) for (let z = -119.71; z < 20; z += 1.37) {
  const s = surfaceAt(x, z, Math.atan2(x, -z) * 180 / Math.PI), d = Math.hypot(x, z); cells++;
  ok((s !== 'grass') === onDirt(x, z), `surface at ${x}, ${z}: engine ${s}, picture ${onDirt(x, z) ? 'dirt' : 'grass'}`);
  ok((s === 'track') === (d >= TRACK_R0 && d < TRACK_R1 && Math.abs(Math.atan2(x, -z)) * 180 / Math.PI <= K.FAIR_DEG && s !== 'dirt'), `track at ${x}, ${z}: ${s}`);
}
ok(cells > 10000, 'surface grid too small');
ok(K.FENCE_R - K.FIELD_TRACK_W === TRACK_R0 && K.FENCE_R === TRACK_R1, 'warning track ring differs from render/dust.js');
for (const s of ['grass', 'dirt', 'track']) ok(K.FLIGHT_BOUNCE_E[s] === ROLL_E[s], `restitution on ${s} differs from render/roll.js`);
ok(K.FLIGHT_ROLL_DECEL.grass === ROLL_DECEL_GRASS && K.FLIGHT_ROLL_DECEL.dirt === ROLL_DECEL_DIRT, 'roll friction differs from render/roll.js');

/* #1818: the short forms are the same numbers. flightOf with samples: false = the full flight without T..VY past the first sample;
 * flightForCarry landOnly (clear: false, as the engine's fly solves) = the full solve's launch, carry, hang, peak, land, landV (not over: a
 * ball can bounce over the wall after its first touch, and the engine reads no over from a fly solve) */
{ const R2 = mulberry32(1818); let same = 0;
  const pick = f => JSON.stringify([f.launch, f.carry, f.hang, f.land, f.peak, f.peakT, f.landV]);
  for (let k = 0; k < 300; k++) {
    const L = { ev: 15 + R2() * 40, la: -20 + R2() * 90, spray: -60 + R2() * 120, spin: -1500 + R2() * 4500 }, f = flightOf(L), q = flightOf({ ...L, samples: false });
    ok(q.n === 1 && JSON.stringify({ ...f, n: 1, T: f.T.slice(0, 1), H: f.H.slice(0, 1), Y: f.Y.slice(0, 1), VH: f.VH.slice(0, 1), VY: f.VY.slice(0, 1) }) === JSON.stringify(q), `#${k}: samples: false changes the flight`);
    const S = { la: 5 + R2() * 50, spin: R2() * 3000, spray: -45 + R2() * 90, carry: 20 + R2() * 110, clear: false };
    ok(pick(flightForCarry(S)) === pick(flightForCarry({ ...S, landOnly: true })), `#${k} ${JSON.stringify(S)}: landOnly solve differs`);
    const H = { ...S, clear: true }; ok(JSON.stringify(flightForCarry(H)) === JSON.stringify(flightForCarry({ ...H, landOnly: true })), `#${k}: clear solve changed by landOnly`);
    same++;
  }
  ok(same === 300, 'short-form cases did not all run'); }

/* #1818: until = the flight stops at its first sample at or after that time; flightAt at any time up to it is the full flight's */
{ const R3 = mulberry32(18181); let cut = 0;
  for (let k = 0; k < 300; k++) {
    const L = { ev: 15 + R3() * 40, la: -20 + R3() * 90, spray: -60 + R3() * 120, spin: -1500 + R3() * 4500, landOnly: R3() < 0.5 }, f = flightOf(L);
    const u = R3() * f.dur * 1.2, q = flightOf({ ...L, until: u });
    if (q.n < f.n) cut++;
    for (const tt of [0, u * 0.3, u * 0.77, u]) ok(JSON.stringify(flightAt(q, tt)) === JSON.stringify(flightAt(f, tt)), `#${k} ${JSON.stringify(L)}: until ${u} moves the ball at ${tt}`);
    ok(q.T[q.n - 1] >= u || q.n === f.n, `#${k}: until ${u} stops before its time`);
  }
  ok(cut > 100, `until cut only ${cut} of 300 flights`); }

if (bad.length) { console.error('flight FAIL\n' + bad.join('\n')); process.exit(1); }
console.log(`flight ok: 1000 launches (${overs} over the wall, ${hopped} of them on a bounce, ${walls} off it, ${rolls} rolled to rest), 100 mph at 28 deg = ${std.carry.toFixed(1)} m, hang ${std.hang.toFixed(2)} s, peak ${std.peak.toFixed(1)} m`);
