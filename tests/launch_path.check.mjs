/* #1625 part 11: the drawn batted ball is the engine's flight. Runs render/ball_path.js ballPlan / ballAt (what game.js draws) with the event's
 * play on the locked seed 704 and seeds 1-30, and flies every launch again here with the engine's own flightOf / flightAt:
 *   - a ball with a launch: drawn point - engine flight is a straight-line drift from the bat offset to the glove / ground offset, so the curve is
 *     the engine's; it leaves the bat at the contact point, is at the engine's land point at play.hang (a fly at the glove, a liner at the height
 *     the engine caught it), never jumps (at the catch, the landing and the pickup too) and is never under the drawn ground;
 *   - a home run clears the wall and stops in the bleachers where it comes down (seat numbers read from game.js);
 *   - a ball without a launch, a bunt, a grounder hit (LP_GB_HIT) and a launch that is not this event's flight keep the old path, bit for bit;
 *   - drawing changes nothing in the event (rules 10, 12).
 * Prints how far the old drawn arc (game.js flyPath, sliced out and run) was from the engine's flight. Usage: node tests/launch_path.check.mjs */
import { readFileSync } from 'node:fs';
import { simGame, flightOf, flightAt, FENCE_R } from '../engine/index.js';
import { ballPlan, ballAt } from '../render/ball_path.js';
import { launchPath, seatY, LP_SEATS, LP_GROUND_Y } from '../render/launch_path.js';
import { rollEndFor } from '../render/roll.js';
import { onDirt } from '../render/dust.js';
const bad = [], ok = (c, m) => { if (!c && bad.length < 20) bad.push(m) };
const SEEDS = [704, ...Array.from({ length: 30 }, (_, i) => i + 1)], DT = 1 / 120, V_MAX = 55, JUMP = .05, EPS = 1e-6, GLOVE_Y = 1.5;
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), sub = (a, b) => a.map((v, i) => v - b[i]);
const src = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
const lerp = (x, y, t) => x + (y - x) * t, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), fa = src.indexOf('const CD_MAX=');
const flyPath = new Function('lerp', 'clamp', src.slice(fa, src.indexOf('\n', src.indexOf('return t=>', fa))) + ';return flyPath')(lerp, clamp);
/* the bleachers are game.js' */
const num = k => { const m = src.match(new RegExp(`\\b${k}=([\\d.]+)`)); return m ? +m[1] : NaN };
const S0 = { r: num('OF_R'), y: num('OF_BASE') + num('FRONT_H'), d: num('ROW_D'), rise: num('ROW_RISE'), rows: num('OF_ROWS'), wall: num('BACK_WALL') };
for (const k in S0) ok(Math.abs(S0[k] - LP_SEATS[k]) < 1e-9, `LP_SEATS.${k} is ${LP_SEATS[k]}, game.js has ${S0[k]}`);

const N = {}, count = k => { N[k] = (N[k] || 0) + 1 }, was = [], now = [];
let stepMax = 0, jumpMax = 0, driftMax = 0;
for (const seed of SEEDS) for (const e of simGame(seed, {}).ev) {
  if (e.k !== 'P' || e.r !== 'inplay' || !e.play || !e.plan) continue;
  const p = e.play, PL = e.plan, T = p.hang, hit = !!PL.hit, hr = p.res === 'HR', gb = p.type === 'GB', tag = `seed ${seed} t ${e.t.toFixed(1)} ${p.type} ${p.res}`;
  const p0 = [e.zx, .45 + e.zy * .75, .3], land = [p.lx, hr ? 6 + (p.dist - 114) * .15 : hit || gb ? LP_GROUND_Y : GLOVE_Y, p.lz];
  const oldPre = gb ? null : flyPath({ t: seed * 1e5 + e.t }, p0, land, T);
  const spec = { p0, land, rollEnd: hit ? rollEndFor(land, PL.target, LP_GROUND_Y) : [PL.target[0], LP_GROUND_Y, PL.target[1]], stand: PL.stand, T, catchT: PL.catchT, type: p.type, hit, hr, grd: !!p.groundRule, dirt: onDirt(p.lx, p.lz), restY: LP_GROUND_Y, pre: oldPre };
  const frozen = JSON.stringify(e), B = ballPlan({ ...spec, play: p }), B0 = ballPlan(spec);
  const same = (X, why) => { for (let t = DT; t < PL.catchT + .1; t += .05) { const a = ballAt(X, t), b = ballAt(B0, t); if (JSON.stringify(a) !== JSON.stringify(b)) { ok(false, `${tag}: ${why}, but its path changed at t ${t.toFixed(2)}`); break } } };
  if (!p.launch || (gb && hit && p.launch.t != null)) {
    count(p.launch ? 'grounder hit, old path' : 'no launch, old path'); same(B, p.launch ? 'a grounder hit' : 'no launch');
    if (p.launch) {   /* the flight itself is ready: at the pickup spot at launch.t, no jump */
      const G = ballPlan({ ...spec, play: p, gbHit: true }); ok(G.launch && Math.abs(G.T - p.launch.t) < EPS, `${tag}: gbHit does not fly to launch.t`);
      if (G.launch) ok(d3(ballAt(G, G.T - EPS), ballAt(G, G.T + EPS)) < JUMP && Math.hypot(ballAt(G, G.T)[0] - spec.rollEnd[0], ballAt(G, G.T)[2] - spec.rollEnd[2]) < EPS, `${tag}: gbHit is not at the pickup spot at launch.t`);
    }
    continue;
  }
  count(`${hr ? 'home run' : gb ? 'grounder fielded' : { FB: 'fly', LD: 'liner', PU: 'pop-up' }[p.type] + (hit ? ' hit' : ' out')}`);
  if (!B.launch) { ok(false, `${tag}: has a launch and does not fly it`); continue }
  const L = p.launch, fl = flightOf({ ev: L.ev, la: L.la, spin: L.spin, spray: L.spray ?? p.spray }), F = t => { const q = flightAt(fl, t); return [q.x, q.y, q.z] };
  const at = t => ballAt(B, t), low = p.type === 'LD' && fl.hang > T + 1e-3, tY = gb ? fl.touches[0].t : T;
  /* the curve: the drift from the engine's flight is linear in t (all of it in the air; sideways along the whole grounder) */
  let tEnd = T; if (hr) { while (tEnd > 0 && d3(at(tEnd - .01), at(T)) < 1e-9) tEnd -= .01 }
  const o0 = sub(at(EPS), F(EPS)), tA = Math.min(tY, tEnd) - 2e-2, oA = sub(at(tA), F(tA)); let dev = 0, off = 0, oldOff = 0;
  for (let t = DT; t < tA; t += DT) { const o = sub(at(t), F(t)), k = (t - EPS) / (tA - EPS); dev = Math.max(dev, d3(o, o0.map((v, i) => v + (oA[i] - v) * k))); off = Math.max(off, Math.hypot(...o)); if (oldPre) oldOff = Math.max(oldOff, d3(oldPre(t), F(t))) }
  ok(dev < 1e-6, `${tag}: the drawn curve is not the engine's flight (${dev.toFixed(4)} m off the straight drift)`);
  ok(off <= Math.max(d3(p0, F(0)), GLOVE_Y) + .05, `${tag}: drawn ${off.toFixed(2)} m from the engine's flight`);
  driftMax = Math.max(driftMax, off); if (oldPre && !hr) { was.push(oldOff); now.push(off) }
  /* the ends */
  ok(d3(at(EPS), p0) < 1e-3, `${tag}: does not leave the bat at the contact point`);
  const c = at(T);
  if (!hr) {
    ok(Math.hypot(c[0] - p.lx, c[2] - p.lz) < 1e-6, `${tag}: ${Math.hypot(c[0] - p.lx, c[2] - p.lz).toFixed(3)} m from the engine's land point at hang`);
    if (low) ok(Math.abs(c[1] - F(T)[1]) < 1e-6, `${tag}: a liner caught at y ${c[1].toFixed(2)}, the engine has ${F(T)[1].toFixed(2)}`);
    else if (!gb) ok(Math.abs(c[1] - (hit ? LP_GROUND_Y : GLOVE_Y)) < 1e-6, `${tag}: y ${c[1].toFixed(2)} at hang`);
  } else {
    let i = 0; while (i < fl.n && fl.H[i] < FENCE_R) i++;
    ok(at(fl.T[i])[1] > 3, `${tag}: ${at(fl.T[i])[1].toFixed(2)} m high at the wall`);
    const r = Math.hypot(c[0], c[2]); ok(r > FENCE_R && c[1] <= seatY(r + .1) + .3 || r > LP_SEATS.r + LP_SEATS.rows * LP_SEATS.d, `${tag}: ends ${r.toFixed(1)} m out, ${c[1].toFixed(1)} m high: not in the seats`);
    if (tEnd < T - .02) count('home run into the bleachers');
  }
  /* no jump, never under the ground, from the bat to the hand */
  let prev = p0, tp = 0; const end = hr ? T : p.groundRule ? T + .5 : PL.catchT;
  for (let t = DT; t < end; t += DT) { const q = at(t); if (!q || !q.every(Number.isFinite)) { ok(false, `${tag}: no ball at t ${t.toFixed(2)}`); break }
    const v = d3(q, prev) / (t - tp); stepMax = Math.max(stepMax, v); ok(v <= V_MAX, `${tag}: ${v.toFixed(0)} m/s at t ${t.toFixed(2)}`); ok(q[1] >= LP_GROUND_Y - 1e-9, `${tag}: y ${q[1].toFixed(3)} at t ${t.toFixed(2)}`); prev = q; tp = t }
  if (end > T + EPS && !hr) { const j = d3(at(T - EPS), at(T + EPS)); jumpMax = Math.max(jumpMax, j); ok(j < JUMP, `${tag}: jumps ${j.toFixed(3)} m at hang`) }
  /* a launch that is not this event's flight (an older engine's constants) is refused */
  const q = { ...p, launch: { ...L, ev: L.ev * 1.1 } }; ok(launchPath({ ...spec, play: q }) === null, `${tag}: a wrong launch is drawn`); same(ballPlan({ ...spec, play: q }), 'a wrong launch');
  ok(JSON.stringify(e) === frozen, `${tag}: drawing changed the event`);
}
for (const [k, n] of [['home run', 50], ['home run into the bleachers', 20], ['fly out', 200], ['fly hit', 30], ['liner out', 80], ['liner hit', 150], ['pop-up out', 80], ['grounder fielded', 400], ['grounder hit, old path', 90], ['no launch, old path', 30]]) ok((N[k] || 0) >= n, `only ${N[k] || 0} of '${k}' (needs ${n})`);
ok(/BPTH\.ballPlan\(\{play:OFF\.has\('flight'\)\?null:p,/.test(src), 'game.js does not hand the play to ballPlan');
if (bad.length) { console.error('launch_path.check FAILED\n - ' + bad.join('\n - ')); process.exit(1) }
const med = a => a.sort((x, y) => x - y)[a.length >> 1];
console.log(`launch_path.check ok: ${Object.entries(N).map(([k, n]) => `${k} ${n}`).join(', ')}\n largest distance from the engine's flight, air balls: before median ${med(was).toFixed(2)} m, max ${was.at(-1).toFixed(2)} m; now median ${med(now).toFixed(2)} m, max ${now.at(-1).toFixed(2)} m (the drift to the glove) | top speed ${stepMax.toFixed(1)} m/s, largest jump at the catch ${jumpMax.toFixed(3)} m`);
