/* #1837: a fixed reference workload for speed checks: how fast is THIS machine right now, for work of the kind simGame does?
 * A check times it in turns with the code it measures and judges the ratio, so a slow runner slows both and the ratio stays.
 *
 * FROZEN, and on purpose a copy: it imports nothing from the site. If it called engine/, a slower engine would slow the reference too and
 * the ratio would hide the regression. It is the shape of a game as profiled on 2026-12-23 (engine 0.4.57): ball flights stepped by 0.01 s
 * inside a bisection (about 2/3 of simGame's time), sample arrays, and an event stream of small objects (the garbage collector's share).
 * Never "sync" it with engine/rules/flight.js, not even for a fix: the numbers only have to stay the same work. REF_DIGEST pins that work;
 * a change here moves every limit calibrated on it (tests/odds.check.mjs ODDS_REF_LIMIT), so calibrate them again in the same PR. */
export const REF_DIGEST = '1176914.999';
const DT = 0.01, G = 9.81, BALL_R = 0.0366, WALL_R = 110, WALL_H = 3, MAX_T = 40, STEPS = 14, EV = [30, 55], RAD = Math.PI / 180;
const AIR = 1.2 * Math.PI * BALL_R * BALL_R / (2 * 0.145), CD0 = 0.3008, CD_SPIN = 0.0292, CL_A = 2.32, CL_B = 0.4;
const CUTS = [[0, -18.4, 2.7], [0, 0, 4], [19.4, -19.4, 2.2], [0, -38.8, 2.2], [-19.4, -19.4, 2.2]];
const BOUNCE_E = { grass: 0.45, dirt: 0.52, track: 0.3 }, BOUNCE_MU = { grass: 0.45, dirt: 0.55, track: 0.55 }, ROLL = { grass: 3.2, dirt: 2.2, track: 2.2 };

function surface(x, z) {
  for (const [cx, cz, r] of CUTS) if ((x - cx) * (x - cx) + (z - cz) * (z - cz) < r * r) return 'dirt';
  const dd = x * x + z * z;
  if (dd >= (WALL_R - 4) * (WALL_R - 4) && dd < WALL_R * WALL_R) return 'track';
  if (x * x + (z + 18.4) * (z + 18.4) >= 29 * 29) return 'grass';
  return Math.abs(x) + Math.abs(z + 19.4) >= 16.2 ? 'dirt' : 'grass';
}

/* one ball: air, bounces, roll; `first` stops at the first touch, `keep` stores every step */
function fly(ev, la, spray, spin, first, keep) {
  const sinS = Math.sin(spray * RAD), cosS = Math.cos(spray * RAD), rw = BALL_R * Math.abs(spin) * 2 * Math.PI / 60, lift = spin < 0 ? -1 : 1;
  const drag = AIR * (CD0 + CD_SPIN * Math.abs(spin) / 1000), T = [], H = [], Y = [], VH = [], VY = [], touches = [];
  let t = 0, h = 0, y = 0.8, vh = ev * Math.cos(la * RAD), vy = ev * Math.sin(la * RAD), air = true, carry = null, hang = null, peak = y;
  const put = () => { if (keep) { T.push(t); H.push(h); Y.push(y); VH.push(vh); VY.push(vy); } };
  const surf = () => surface(sinS * h, 0 - cosS * h);
  put();
  while (t < MAX_T) {
    if (air) {
      const v = Math.sqrt(vh * vh + vy * vy), kd = drag * v, kl = v > 0 ? lift * AIR * v * rw / (CL_A * rw + CL_B * v) : 0;
      let nvh = vh + (0 - kd * vh - kl * vy) * DT, nvy = vy + (kl * vh - G - kd * vy) * DT;
      let nh = h + (vh + nvh) / 2 * DT, ny = y + (vy + nvy) / 2 * DT;
      const fG = ny < BALL_R && y > ny ? (y - BALL_R) / (y - ny) : 2, fW = h < WALL_R && nh >= WALL_R ? (WALL_R - h) / (nh - h) : 2;
      const f = fG < fW ? (fG < 1 ? fG : 1) : (fW < 1 ? fW : 1);
      if (f < 1) { nh = h + (nh - h) * f; ny = y + (ny - y) * f; nvh = vh + (nvh - vh) * f; nvy = vy + (nvy - vy) * f; }
      t += DT * f; h = nh; y = ny; vh = nvh; vy = nvy;
      if (y > peak) peak = y;
      if (fW <= 1 && fW <= fG && y <= WALL_H) { h = WALL_R - 1e-6; vh = 0 - 0.3 * vh; }
      else if (fG <= 1) {
        const s = surf(), e = BOUNCE_E[s], grab = BOUNCE_MU[s] * (1 + e) * Math.abs(vy);
        y = BALL_R; if (hang === null) { hang = t; carry = h; }
        touches.push({ t, h, surf: s });
        if (first) break;
        const slid = Math.abs(vh) - grab, held = Math.abs(vh) * 5 / 7, sp = slid > held ? slid : held;
        vh = vh < 0 ? 0 - sp : sp; vy = 0 - e * vy;
        if (2 * vy < G * 0.05) { vy = 0; air = false; }
      }
      put();
    } else {
      const a = ROLL[surf()], sp = Math.abs(vh), dir = vh < 0 ? -1 : 1;
      if (sp <= a * DT) { t += sp / a; vh = 0; put(); break; }
      h += dir * (sp - a * DT / 2) * DT; vh = dir * (sp - a * DT); t += DT; put();
    }
  }
  if (hang === null) { hang = t; carry = h; }
  return { launch: { ev, la, spray, spin }, carry, hang, peak, touches, rest: { t, h, x: sinS * h, z: 0 - cosS * h }, n: T.length, T, H, Y, VH, VY };
}

/* one fixed "game": BALLS solved flights and EVENTS small event objects, copied once as a stream is; returns a number made of all of it */
const BALLS = 24, EVENTS = 900;
export function refGame(k) {
  let sum = 0;
  const stream = [];
  for (let b = 0; b < BALLS; b++) {
    const la = 12 + (k * 7 + b * 5) % 28, spray = (k * 11 + b * 17) % 88 - 44, want = 60 + (k * 13 + b * 19) % 55, keep = b % 3 === 0;
    let lo = EV[0], hi = EV[1];
    for (let i = 0; i < STEPS; i++) { const mid = (lo + hi) / 2; if (fly(mid, la, spray, 1800, true, keep).carry < want) lo = mid; else hi = mid; }
    const fl = fly(hi, la, spray, 1800, false, true);
    sum += fl.carry + fl.rest.h + fl.n;
    stream.push({ i: stream.length, type: 'contact', launch: { ...fl.launch }, land: [fl.rest.x, fl.rest.z], hang: fl.hang });
  }
  for (let i = 0; i < EVENTS; i++) stream.push({ i, f: i >> 2, t: i * 0.6, type: i % 3 ? 'pitch' : 'call', batter: 'b' + i % 9, team: i & 1, lineup: i % 9, count: [i % 4, i % 3], pos: { x: i * 0.1, z: 0 - i * 0.2 } });
  for (const e of stream.map(x => ({ ...x }))) if (e.type === 'pitch' && e.count[0] === 3) sum += e.pos.x;
  return sum;
}

/* the pinned work: every refGame kind the checks use, added up */
export function refDigest() { let s = 0; for (let k = 0; k < 40; k++) s += refGame(k); return s.toFixed(3); }
