/* #1625 part 1: the flight of a batted ball from one launch. Pure: + - * / and Math.sqrt only (#7), no draw, no clock.
 * The ball flies in the vertical plane of its spray angle: h = metres from home along the ground, y = height of its centre.
 * Air: gravity, drag against the velocity, lift at a right angle to it (backspin lifts, topspin pushes down). Ground: bounces by
 * surface, then a roll with constant friction until rest. The wall: see FLIGHT_WALL_H. Every step is FLIGHT_DT long (a touch
 * splits one), so the same launch gives the same samples on every machine, and the picture reads them at any frame rate. */
import * as K from '../constants.js';
import { sinCosDeg } from './field.js';

const AREA = Math.PI * K.BALL_R * K.BALL_R, AIR_K = K.AIR_RHO * AREA / (2 * K.BALL_MASS);   /* 1/m: acceleration = AIR_K x coefficient x speed^2 */
const RAD_PER_REV = 2 * Math.PI;
const d2 = (x, z, cx, cz) => (x - cx) * (x - cx) + (z - cz) * (z - cz);
const abs = v => (v < 0 ? -v : v);

/* 'grass' | 'dirt' | 'track' at a point of the field (the map of render/dust.js onDirt, with the track told apart). */
export function surfaceAt(x, z, sprayDeg) {
  for (const [cx, cz, r] of K.FIELD_DIRT_CUTS) if (d2(x, z, cx, cz) < r * r) return 'dirt';
  const r0 = K.FENCE_R - K.FIELD_TRACK_W, dd = x * x + z * z;
  if (dd >= r0 * r0 && dd < K.FENCE_R * K.FENCE_R && abs(sprayDeg) <= K.FAIR_DEG) return 'track';
  const [sx, sz, sr] = K.FIELD_SKIN, [gx, gz, gh] = K.FIELD_INFIELD_GRASS;
  if (d2(x, z, sx, sz) >= sr * sr) return 'grass';
  return abs(x - gx) + abs(z - gz) >= gh ? 'dirt' : 'grass';
}

/* launch: { ev: exit speed m/s, la: launch angle in degrees above the ground, spray: degrees from the centre-field line
 * (+ = first-base side, as spotXZ), spin: backspin rpm (default FLIGHT_BACKSPIN_RPM, negative = topspin), y0: contact height m }.
 * Returns the flight: carry / hang / land = the first touch of the ground (distance from home, seconds, [x, z]); peak (m) at peakT;
 * landV = [horizontal, vertical] speed at that touch; touches = [{ t, h, surf }]; rollT = when it starts to roll; rest = { t, h, x, z };
 * over = it went over the wall at overT, wallY high, and the flight ends where it comes down behind it (on the fly when carry >
 * FENCE_R, else on a bounce: a ground-rule double); wallT = when it last hit the wall (else null); n samples in T (s), H, Y (m), VH, VY (m/s): read them with flightAt. */
export function flightOf(launch) {
  const { ev, la, spray = 0, spin = K.FLIGHT_BACKSPIN_RPM, y0 = K.FLIGHT_CONTACT_H, landOnly = false, samples = !landOnly, until = K.FLIGHT_MAX_T } = launch;   /* landOnly: stop at the first touch (carry, hang, peak, over are final; no roll) */
  /* until: stop at the first sample at or after that time (#1818: a solver that reads the ball at one time needs no more; samples up to it
   * are the same numbers, so flightAt at that time gives the same answer; if the flight ends first, nothing changes) */
  /* samples: false keeps only the first sample in T..VY (n = 1); every other field is the same number (#1818: the solver's probes need none) */
  const [sinA, cosA] = sinCosDeg(la), [sinS, cosS] = sinCosDeg(spray), dt = K.FLIGHT_DT, yG = K.BALL_R, g = K.FLIGHT_G;
  const DRAG_K = AIR_K * (K.FLIGHT_CD0 + K.FLIGHT_CD_SPIN * abs(spin) / K.FLIGHT_CD_SPIN_RPM);
  const rw = K.BALL_R * abs(spin) * RAD_PER_REV / K.RPM_PER_MIN, liftSign = spin < 0 ? -1 : 1, walled = abs(spray) <= K.FAIR_DEG;
  const T = [], H = [], Y = [], VH = [], VY = [], touches = [];
  let t = 0, h = 0, y = y0 > yG ? y0 : yG, vh = ev * cosA, vy = ev * sinA, air = true, peak = y, peakT = 0;
  let hang = null, carry = null, landV = null, rollT = null, over = false, wallY = null, overT = null, wallT = null, done = false;
  let put = () => { T.push(t); H.push(h); Y.push(y); VH.push(vh); VY.push(vy); };
  const surf = () => surfaceAt(sinS * h, 0 - cosS * h, spray);
  put(); if (!samples) put = () => {};
  while (!done && t < K.FLIGHT_MAX_T && t < until) {
    if (air) {
      const v = Math.sqrt(vh * vh + vy * vy), kd = DRAG_K * v;
      const kl = rw > 0 && v > 0 ? liftSign * AIR_K * v * rw / (K.FLIGHT_CL_A * rw + K.FLIGHT_CL_B * v) : 0;   /* AIR_K x CL x v, CL = 1 / (A + B / S) */
      let nvh = vh + (0 - kd * vh - kl * vy) * dt, nvy = vy + (kl * vh - g - kd * vy) * dt;
      let nh = h + (vh + nvh) / 2 * dt, ny = y + (vy + nvy) / 2 * dt, f = 1;
      /* the first thing this step meets: the ground (f of the step) or the wall plane */
      const fG = ny < yG && y > ny ? (y - yG) / (y - ny) : 2;
      const fW = walled && !over && h < K.FENCE_R && nh >= K.FENCE_R ? (K.FENCE_R - h) / (nh - h) : 2;
      f = fG < f ? fG : f; f = fW < f ? fW : f;
      if (f < 1) { nh = h + (nh - h) * f; ny = y + (ny - y) * f; nvh = vh + (nvh - vh) * f; nvy = vy + (nvy - vy) * f; }
      t += dt * f; h = nh; y = ny; vh = nvh; vy = nvy;
      if (y > peak) { peak = y; peakT = t; }
      if (fW <= 1 && fW <= fG) {            /* at the wall */
        if (y > K.FLIGHT_WALL_H) { over = true; wallY = y; overT = t; }
        else { h = K.FENCE_R; put(); vh = 0 - K.FLIGHT_WALL_E * vh; wallT = t; continue; }
      } else if (fG <= 1) {                 /* on the ground */
        y = yG; put();
        const s = surf(), e = K.FLIGHT_BOUNCE_E[s], grab = K.FLIGHT_BOUNCE_MU[s] * (1 + e) * abs(vy);
        if (hang === null) { hang = t; carry = h; landV = [vh, vy]; }
        touches.push({ t, h, surf: s });
        if (landOnly) { done = true; break; }
        if (over) { vh = 0; vy = 0; done = true; put(); break; }     /* behind the wall: out of play where it comes down */
        const keep = abs(vh) * K.FLIGHT_GRIP_KEEP, slid = abs(vh) - grab, sp = slid > keep ? slid : keep;
        vh = vh < 0 ? 0 - sp : sp; vy = 0 - e * vy;
        if (2 * vy < g * K.FLIGHT_HOP_MIN) { vy = 0; air = false; rollT = t; }
        continue;
      }
      put();
    } else {
      const a = K.FLIGHT_ROLL_DECEL[surf()], sp = abs(vh), dir = vh < 0 ? -1 : 1;
      if (sp <= a * dt) { const tt = sp / a; t += tt; h += dir * sp * tt / 2; vh = 0; done = true; put(); break; }
      let nh = h + dir * (sp - a * dt / 2) * dt, nv = dir * (sp - a * dt), f = 1;
      if (walled && h < K.FENCE_R && nh >= K.FENCE_R) {              /* rolls into the foot of the wall */
        f = (K.FENCE_R - h) / (nh - h); nh = K.FENCE_R; nv = 0 - K.FLIGHT_WALL_E * (vh + (nv - vh) * f); wallT = t + dt * f;
      }
      t += dt * f; h = nh; vh = nv; put();
    }
  }
  if (hang === null) { hang = t; carry = h; landV = [vh, vy]; }
  const xz = d => [sinS * d + 0, 0 - cosS * d];
  return { launch: { ev, la, spray, spin, y0 }, carry, hang, land: xz(carry), peak, peakT, landV, touches, rollT, over, wallY, overT, wallT,
    rest: { t, h, x: xz(h)[0], z: xz(h)[1], vh }, dur: t, sinS, cosS, n: T.length, T, H, Y, VH, VY };
}

/* The ball at time t (seconds from contact): { x, y, z, h, vh, vy }, between the samples in a straight line; before 0 it is at the
 * bat, after the flight it lies at rest. */
export function flightAt(fl, t) {
  const { T, H, Y, VH, VY, n } = fl;
  let i = 0, j = n - 1, u = 0;
  if (!(t > T[0])) j = 0;
  else if (t >= T[j]) i = j;
  else { while (j - i > 1) { const m = (i + j) >> 1; if (T[m] <= t) i = m; else j = m; } u = T[j] > T[i] ? (t - T[i]) / (T[j] - T[i]) : 0; }
  if (j === 0) i = 0;
  const mix = A => A[i] + (A[j] - A[i]) * u, h = mix(H);
  return { x: fl.sinS * h + 0, y: mix(Y), z: 0 - fl.cosS * h, h, vh: mix(VH), vy: mix(VY) };
}

/* #1625 part 2: the launch for a wanted carry. The exit speed that makes the ball first touch the ground `carry` m from home at
 * launch angle `la` and backspin `spin` (bisection on FLIGHT_EV_LO..FLIGHT_EV_HI, FLIGHT_SOLVE_STEPS halvings: no draw, same input =
 * same answer); then, if the ball would not clear the wall (a flat or short one), the speed goes up by FLIGHT_EV_NUDGE until it does,
 * at most FLIGHT_NUDGE_MAX times (`clear: false` skips that: a fly that stays in the park; `lo` / `hi` move the speed bounds). Returns the flight of that launch
 * (`landOnly` with `clear: false`: up to the first touch only, as flightOf landOnly). */
export function flightForCarry({ la, spin = K.FLIGHT_BACKSPIN_RPM, spray = 0, carry, lo = K.FLIGHT_EV_LO, hi = K.FLIGHT_EV_HI, clear = true, landOnly = false }) {
  for (let i = 0; i < K.FLIGHT_SOLVE_STEPS; i++) { const mid = (lo + hi) / 2; if (flightOf({ ev: mid, la, spray, spin, landOnly: true }).carry < carry) lo = mid; else hi = mid; }
  /* #1818: with clear, the nudge probes keep no samples and the answer is flown once with them; landOnly (no clear) = the answer stops at its
   * first touch: carry, hang, peak and launch are the same numbers, only the bounces, roll and samples are left out (the engine reads no more) */
  let ev = hi, fl = flightOf({ ev, la, spray, spin, landOnly: landOnly && !clear, samples: !clear && !landOnly });
  for (let n = 0; clear && n < K.FLIGHT_NUDGE_MAX && !fl.over; n++) { ev += K.FLIGHT_EV_NUDGE; fl = flightOf({ ev, la, spray, spin, samples: false }); }
  return clear ? flightOf({ ev, la, spray, spin }) : fl;
}

/* #1625 part 2e: the launch of a ball caught on the way (a liner out): the flight that is `h` m from home and `y` m high at time `t`,
 * at backspin `spin`. Bisection on the launch angle (FLIGHT_THRU_LA, FLIGHT_SOLVE_STEPS halvings: higher = higher at t) around a
 * bisection on the exit speed (FLIGHT_EV_LO..FLIGHT_EV_HI: faster = farther at t). No draw: same input = same answer. Returns the
 * flight up to its first touch, or null when no launch in those bounds passes within FLIGHT_THRU_TOL m of that point. */
export function flightThrough({ spray = 0, spin = K.FLIGHT_BACKSPIN_RPM, h, t, y }) {
  const evAt = la => {
    let lo = K.FLIGHT_EV_LO, hi = K.FLIGHT_EV_HI;
    for (let i = 0; i < K.FLIGHT_SOLVE_STEPS; i++) { const mid = (lo + hi) / 2; if (flightAt(flightOf({ ev: mid, la, spray, spin, landOnly: true, samples: true, until: t }), t).h < h) lo = mid; else hi = mid; }
    return hi;
  };
  let lo = K.FLIGHT_THRU_LA[0], hi = K.FLIGHT_THRU_LA[0] + K.FLIGHT_THRU_LA[1];
  for (let i = 0; i < K.FLIGHT_SOLVE_STEPS; i++) {
    const la = (lo + hi) / 2, at = flightAt(flightOf({ ev: evAt(la), la, spray, spin, landOnly: true, samples: true, until: t }), t);
    if (at.y < y) lo = la; else hi = la;
  }
  const la = hi, ev = evAt(la), fl = flightOf({ ev, la, spray, spin, landOnly: true, samples: true }), at = flightAt(fl, t);   /* #1818: up to the first touch (the engine reads no more); landOnly keeps no samples unless asked, and flightAt reads them */
  return abs(at.h - h) <= K.FLIGHT_THRU_TOL && abs(at.y - y) <= K.FLIGHT_THRU_TOL && at.y > K.BALL_R && fl.hang > t ? fl : null;
}

/* #1625 part 9: the launch of a grounder fielded on the ground: the flight (bounces and roll included) that is `h` m from home at time
 * `t`, at launch angle `la` and spin `spin` (negative = topspin), exit speed in `lo`..`hi` (faster = farther at t). No draw: same input =
 * same answer. Returns the flight up to t, or null when no speed in those bounds puts the ball within FLIGHT_REACH_TOL m of h at t (it
 * stops short, is still in the air at the first touch, or the spot jumps over h where a hop turns into a roll).
 * #1625 part 10 (the solver was a quarter of simGame's time): a probe keeps no samples (it flies to the first step at or after t and is
 * read back to t along its speed there, under one step), and the speed is found by false position with the Illinois step instead of
 * FLIGHT_SOLVE_STEPS halvings of lo..hi: the bracket starts at h / t (no ball covers h in t slower than its own average speed) and
 * FLIGHT_REACH_BRACKET times that, and stops within FLIGHT_REACH_EPS m (at most FLIGHT_REACH_STEPS probes). */
export function flightReach({ la, spray = 0, spin, h, t, lo, hi }) {
  const miss = ev => { const r = flightOf({ ev, la, spray, spin, samples: false, until: t }).rest; return r.h - r.vh * (r.t > t ? r.t - t : 0) - h; };
  let a = h / t; a = a < lo ? lo : a > hi ? hi : a;
  let b = a * K.FLIGHT_REACH_BRACKET; b = b > hi ? hi : b;
  let fa = miss(a), fb = b > a ? miss(b) : fa, ev = b;
  if (fb < 0 && b < hi) { a = b; fa = fb; b = hi; fb = miss(b); ev = b; }
  if (fa >= 0) ev = a;
  else if (fb > 0) for (let i = 0, side = 0; i < K.FLIGHT_REACH_STEPS; i++) {
    ev = (a * fb - b * fa) / (fb - fa);
    const f = miss(ev);
    if (abs(f) <= K.FLIGHT_REACH_EPS) break;
    if (f < 0) { a = ev; fa = f; if (side < 0) fb = fb / 2; side = -1; } else { b = ev; fb = f; if (side > 0) fa = fa / 2; side = 1; }
  }
  /* the event carries the speed to FLIGHT_REACH_GRID (a hop that turns into a roll makes the spot jump with the speed, so the answer is
   * the flight of the speed as it is written down, and it is that flight the tolerance judges) */
  ev = Math.round(ev / K.FLIGHT_REACH_GRID) * K.FLIGHT_REACH_GRID;
  const fl = flightOf({ ev, la, spray, spin, samples: true, until: t }), p = flightAt(fl, t);
  return abs(p.h - h) <= K.FLIGHT_REACH_TOL && fl.touches.length > 0 && fl.touches[0].t <= t ? fl : null;
}

/* #1625 part 9: the spray angle (deg, as spotXZ) of the point x, z in front of home: bisection on -90..90 (x / -z rises with the angle),
 * GB_BEARING_STEPS halvings with sinCosDeg (+ - * / only, rule 11: no Math.atan2). */
export function bearingDeg(x, z) {
  let lo = -90, hi = 90;
  for (let i = 0; i < K.GB_BEARING_STEPS; i++) { const mid = (lo + hi) / 2, [sn, cs] = sinCosDeg(mid); if (x * cs < (0 - z) * sn) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}
