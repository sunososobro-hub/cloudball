/* #612 part 1: the dugout rail (plain Node, render/rail.js is run). Checks: both dugouts' slots stand inside the dugout footprint (14 x 1.7 m)
 * facing the field; over real engine games a clap starts at the first scoring arrival and ends RAIL_CLAP_HOLD after the last, with weight 0..1
 * and no jump; no scorer, no clap; pure in time; game.js builds the rail. static.mjs runs this file. Usage: node tests/rail.check.mjs */
import { readFileSync } from 'node:fs';
import { simGame } from '../engine/index.js';
import { stepGear, STEP_SLOT, STEP_X, stepSlot, RAIL_N, RAIL_X, RAIL_Z, RAIL_CLAP_HOLD, RAIL_RAMP, MGR_X, mgrSlot, railSlot, scoreTimes, clapAt, handsAt, SIT, BENCH_Z, SEAT_H, LEG_LEN, FLOOR_MAX, FLOOR_LITE, sitPose, sitPoseAt, hiFiveAt, hiFiveHand, HIFIVE_HAND, HIFIVE_HOLD, HIFIVE_RAMP } from '../render/rail.js';
const bad = [], B = m => { if (bad.length < 30) bad.push(m); };
const dugout = t => [(t === 0 ? 1 : -1) * 26, -6];
for (const t of [0, 1]) for (let i = 0; i < RAIL_N; i++) {
  const d = dugout(t), s = railSlot(d, i), th = Math.sign(d[0]) * Math.PI / 4;
  const lx = (s.x - d[0]) * Math.cos(th) - (s.z - d[1]) * Math.sin(th), lz = (s.x - d[0]) * Math.sin(th) + (s.z - d[1]) * Math.cos(th);
  const wantZ = SIT[i] ? BENCH_Z : RAIL_Z, wantX = i === STEP_SLOT ? STEP_X : RAIL_X[i];
  if (Math.abs(lx - wantX) > 1e-9 || Math.abs(lz - wantZ) > 1e-9) B(`team ${t} slot ${i}: not at the ${SIT[i] ? 'bench' : 'rail'} (${lx}, ${lz})`);
  if (!!s.sit !== !!SIT[i]) B(`team ${t} slot ${i}: sit flag`);
  if (Math.abs(lx) > 6.5 || lz < 0 || lz > 1.7) B(`team ${t} slot ${i}: outside the dugout`);
  if (Math.abs(Math.hypot(s.fx, s.fz) - 1) > 1e-9) B('facing not a unit vector');

}
/* #1676 part 3: one manager per dugout, at the plate end of the rail: inside the footprint, in front of the room's opening, clear of every bench slot */
for (const t of [0, 1]) {
  const d = dugout(t), m = mgrSlot(d), th = Math.sign(d[0]) * Math.PI / 4;
  const lx = (m.x - d[0]) * Math.cos(th) - (m.z - d[1]) * Math.sin(th), lz = (m.x - d[0]) * Math.sin(th) + (m.z - d[1]) * Math.cos(th);
  if (Math.abs(lx - MGR_X) > 1e-9 || Math.abs(lz - RAIL_Z) > 1e-9) B(`team ${t} manager: not at the rail (${lx}, ${lz})`);
  if (!(MGR_X > Math.max(...RAIL_X) + 1) || MGR_X > 14 / 2 - 2 - .2) B('manager slot is not at the plate end of the rail, clear of the bench and the opening');
  for (let i = 0; i < RAIL_N; i++) { const b = railSlot(d, i); if (Math.hypot(b.x - m.x, b.z - m.z) < 1) B(`team ${t} manager stands on bench slot ${i}`) }
  if (Math.abs(Math.hypot(m.fx, m.fz) - 1) > 1e-9) B('manager facing not a unit vector');
}
{ const st = readFileSync(new URL('../league/staff.js', import.meta.url), 'utf8'), g = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
  const teams = [...new Set([...st.matchAll(/id: "(\w+)-manager"/g)].map(x => x[1]))];
  if (teams.length < 2) B('staff.js has fewer than two managers');
  if (!/dugMgr=\[0,1\]\.map/.test(g) || !/-manager`/.test(g) || !/mgrSlot\(dugout\(t\)\)/.test(g)) B('game.js does not stand one manager per dugout at mgrSlot'); }
/* #1676 part 5: the bench. Some slots sit, some stand (both kinds on every tier: game.js draws slots 0..1 below max), the seated ones on the
 * bench line of both dugout builds, a seated hip lands on the bench top for every body scale (game.js crouch maths), no two bench people share a spot */
{ const { readFileSync: rf } = await import('node:fs'), lite = rf(new URL('../render/dugout_lite.js', import.meta.url), 'utf8'), dug = rf(new URL('../render/props/dugout.js', import.meta.url), 'utf8');
  const num = (src, k) => Number((src.match(new RegExp(`\\b${k}:([0-9.]+)`)) || [])[1]);
  if (!SIT.slice(0, 2).includes(true) || !SIT.slice(0, 2).includes(false)) B('lower tiers need one seated and one standing bench player');
  if (Math.abs(BENCH_Z - (num(lite, 'D') - num(lite, 'BACK_T') - num(lite, 'BENCH_D') / 2)) > 1e-9) B('BENCH_Z is not dugout_lite.js bench line');
  if (Math.abs(BENCH_Z - (num(dug, 'D') - .12 - num(dug, 'BENCH_D') / 2)) > 1e-9) B('BENCH_Z is not props/dugout.js bench line');
  if (SEAT_H < num(lite, 'BENCH_H') || SEAT_H > num(lite, 'BENCH_H') + .08) B('SEAT_H is not the bench top');
  if (FLOOR_MAX !== num(dug, 'F')) B('FLOOR_MAX is not props/dugout.js DUG.F');
  if (FLOOR_LITE !== .08) B('FLOOR_LITE is not the dugout_lite.js floor top');
  for (const k of [.88, .94, 1, 1.06, 1.12]) { const q = sitPose(k), len = LEG_LEN * (1 - q.shrink); /* crouch's leg length, before the body scale k */
    const hip = LEG_LEN * k - (LEG_LEN - len * Math.cos(q.splay) * Math.cos(q.fwd)) * k; /* game.js crouch: hip = standing hip - drop */
    if (!Number.isFinite(q.fwd) || q.fwd <= 0 || q.fwd > 1.2) B(`k ${k}: sit leg angle ${q.fwd}`);
    if (Math.abs(hip - SEAT_H) > .005) B(`k ${k}: seated hip at ${hip.toFixed(3)} m, bench top ${SEAT_H}`);
    const feet = len * Math.sin(q.fwd) * k; if (BENCH_Z - feet < RAIL_Z - .3 || feet < .2) B(`k ${k}: feet ${feet.toFixed(2)} m ahead of the bench, not on the floor in front of it`) }
  for (const t of [0, 1]) { const d = [(t === 0 ? 1 : -1) * 26, -6], S = [...Array(RAIL_N).keys()].map(i => railSlot(d, i)).concat([mgrSlot(d)]);
    for (let a = 0; a < S.length; a++) for (let b = a + 1; b < S.length; b++) if (Math.hypot(S[a].x - S[b].x, S[a].z - S[b].z) < .8) B(`team ${t}: bench people ${a} and ${b} on one spot`) }
  const g = rf(new URL('../render/game.js', import.meta.url), 'utf8');
  if (!/sl\.sit\)\{const q=R\.sitPoseAt\(f\.k,c\.w\)/.test(g)) B('game.js does not seat the sit slots with sitPoseAt(k, clap weight)');
  /* #1676 part 6: the seated bench stands up on a run: w 0 is the seated pose, w 1 upright, in between a smooth, monotone fade */
  for (const k of [.9, 1, 1.1]) { const s0 = sitPose(k), a = sitPoseAt(k, 0), z = sitPoseAt(k, 1); let prev = Infinity;
    for (const key of ['fwd', 'splay', 'shrink', 'lean']) { if (Math.abs(a[key] - s0[key]) > 1e-12) B(`sitPoseAt(${k}, 0).${key} is not the seated pose`); if (z[key] !== 0) B(`sitPoseAt(${k}, 1).${key} is not upright`) }
    for (let w = 0; w <= 1.0001; w += .05) { const q = sitPoseAt(k, w); if (q.fwd > prev + 1e-12) B('standing up is not monotone'); prev = q.fwd }
    if (sitPoseAt(k, -1).fwd !== a.fwd || sitPoseAt(k, 2).fwd !== 0) B('sitPoseAt does not clamp w to 0..1') } }
/* #1676 part 7: the man due up stands at the steps: a standing slot, clear of the opening, beside (not on) the manager, hands down */
{ if (SIT[STEP_SLOT]) B('the step slot must be a standing slot'); if (STEP_X <= MGR_X + .8 || STEP_X > 14 / 2 - 2 - .2) B('step slot is not between the manager and the opening');
  for (const t of [0, 1]) { const d = [(t === 0 ? 1 : -1) * 26, -6], s = railSlot(d, STEP_SLOT), z = stepSlot(d);
    if (!s.step || s.lean || s.x !== z.x || s.z !== z.z) B(`team ${t}: slot ${STEP_SLOT} is not the step slot`); if (handsAt(s, 0, 0) !== null) B('the man at the steps rests his hands on the rail') } }
/* #1676 part 8: helmet + bat only for the step man of the batting side; every other slot and the fielding side stay in cap, empty-handed */
{ const d = [26, -6];
  for (let i = 0; i < RAIL_N; i++) for (const batting of [true, false]) { const g = stepGear(railSlot(d, i), batting), want = i === STEP_SLOT && batting;
    if (g.helmet !== want || g.bat !== want) B(`slot ${i} batting=${batting}: gear ${JSON.stringify(g)}, wanted helmet/bat ${want}`) }
  const none = stepGear(null, true); if (none.helmet || none.bat) B('stepGear(null) dresses nobody');
  const g = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
  if (!/R\.stepGear\(sl,/.test(g) || !/odHold\(f,0,1,false\)/.test(g)) B('game.js does not dress the step man with stepGear / odHold') }
/* #1676 part 11: the manager's high-five weight: 0 away from every arrival, 1 at it, no jump, pure, and the hand lands on the target at weight 1 */
{ const T = [3, 7.5];
  if (hiFiveAt([], 1) !== 0 || hiFiveAt(null, 1) !== 0 || hiFiveAt([NaN], 1) !== 0) B('high-five without a scorer');
  for (const t of T) { if (hiFiveAt(T, t) !== 1) B('no full high-five at the arrival'); if (hiFiveAt(T, t - HIFIVE_HOLD / 2 - HIFIVE_RAMP - .01) !== 0 && t === T[0]) B('high-five long before the arrival') }
  if (hiFiveAt(T, 5) !== 0 || hiFiveAt(T, 0) !== 0 || hiFiveAt(T, 12) !== 0) B('high-five outside both windows');
  let prev = 0; for (let u = 0; u <= 12; u += .02) { const w = hiFiveAt(T, u); if (w < 0 || w > 1) B('high-five weight outside 0..1'); if (Math.abs(w - prev) > .02 / HIFIVE_RAMP + 1e-9) B('high-five weight jumps'); prev = w }
  const full = hiFiveHand([.4, .62, .3], 1), idle = hiFiveHand([.4, .62, .3], 0);
  if (full.some((v, j) => Math.abs(v - HIFIVE_HAND[j]) > 1e-9)) B('hand does not reach the high-five target'); if (idle.some((v, j) => v !== [.4, .62, .3][j])) B('weight 0 moves the hand');
  const g = readFileSync(new URL('../render/game.js', import.meta.url), 'utf8');
  if (!/R\.hiFiveAt\(hfTimes\(e\),u\)/.test(g) || !/peelLen\(e\.s0\.half,m\[3\]\)/.test(g)) B('game.js does not raise the manager hand with hiFiveAt at the scorer dugout arrival') }
let scorers = 0, claps = 0, quiet = 0;
for (let seed = 1; seed <= 20; seed++) for (const e of simGame(seed, {}, {}).ev) {
  const arr = scoreTimes(e);
  if (!arr.length) { quiet++; if (clapAt(arr, 1).w !== 0) B('clap without a scorer'); continue; }
  scorers++; const a = Math.min(...arr), b = Math.max(...arr) + RAIL_CLAP_HOLD;
  if (clapAt(arr, a - .01).w !== 0 && a - .01 >= a - RAIL_RAMP) B('claps before the first arrival: ' + clapAt(arr, a - .01).w);
  if (clapAt(arr, a - 1).w !== 0 || clapAt(arr, b + 1).w !== 0) B('clap outside its window');
  const mid = clapAt(arr, (a + b) / 2); if (mid.w !== 1) B('no full clap mid-window'); else claps++;
  let prev = 0; for (let u = a - .5; u <= b + .5; u += .02) { const w = clapAt(arr, u).w; if (w < 0 || w > 1) B('weight outside 0..1'); if (Math.abs(w - prev) > .02 / RAIL_RAMP + 1e-9) B('weight jumps'); prev = w }
  if (JSON.stringify(clapAt(arr, a + .7)) !== JSON.stringify(clapAt(arr, a + .7))) B('not pure');
}
if (!scorers) B('no scoring event in 20 games: the check saw nothing');
for (const lean of [true, false]) { const s = { lean }, c = handsAt(s, 1, 0), r = handsAt(s, 0, 0);
  if (!c || c.some(v => !Number.isFinite(v))) B('bad clap hands');
  if (lean && !r) B('a leaning player has no rail pose'); if (!lean && r) B('a standing player should keep the default arms') }
if (!/from '\.\.\/render\/rail\.js'|rail\.js/.test(readFileSync(new URL('../render/game.js', import.meta.url), 'utf8'))) B('game.js does not load rail.js');
if (bad.length) { console.error('rail.check FAILED\n' + bad.join('\n')); process.exit(1) }
console.log(`rail.check ok (2 dugouts x ${RAIL_N} slots, ${scorers} scoring events clap, ${quiet} quiet)`);
