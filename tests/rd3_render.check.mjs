/* #868: the rundown off third picture (render/rd3.js), plain Node over real engine games. The module is run, not read. For every
 * play.rd3 frame of GAMES simulated games (and the pinned seeds 77, 132) it fails when:
 *   - the runner is not plan.rd3.turn m from third at plan.rd3.backAt, or not plan.rd3.tagPos m at plan.rd3.tagAt (within EPS),
 *   - the ball does not follow plan.actions: none before the catcher has it at arrive, held by C until s0, flies C > cover over s0..r3,
 *     held by the cover at the tag,
 *   - the catcher is not on the tag spot at home at arrive, or not on the base path RD_CHASE s later (plan.rd3.cPos m from third at s0),
 *   - the cover is not RD_3B_UP m down the line (from his spot beside the bag) at r3,
 *   - at the tag the cover is more than RD_TAG_REACH + GAP_EPS from the runner, or the runner has passed him,
 *   - the runner is not between the cover and the catcher on the line from r3 to the tag (nobody overlaps),
 *   - anyone steps faster than MAX_V m/s between two samples (nobody jumps), or the same input gives a different answer.
 * static.mjs runs this file. Usage: node tests/rd3_render.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { rd3Go, rd3Gone, rd3Runner, rd3Catcher, rd3Cover, rd3Ball, linePt, RD3_OFF, THIRD_SPOT, HOME_SPOT, LINE_DIR } from '../render/rd3.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const E = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const K = await import(pathToFileURL(path.join(ROOT, 'engine/constants.js')));
const SEEDS = [77, 132], GAMES = 1500, MIN_RD = 4, EPS = 1e-6, POS_EPS = 0.35, GAP_EPS = 0.05, DT = 0.02, MAX_V = 9.5, MIN_SEP = 0.2;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = p => (p[0] - linePt(0)[0]) * LINE_DIR[0] + (p[1] - linePt(0)[1]) * LINE_DIR[1];

let n = 0;
const look = s => {
  const g = E.simGame(s, {}, { teams: [s % 4, (s + 1) % 4] });
  g.ev.forEach((e, f) => {
    if (!e.play || !e.play.rd3) return;
    n++;
    const S = e.plan, R = S.rd3, at = `seed ${s} frame ${f}`;
    const stC = E.fielderStart('C', e.s0.b, e.s0.outs), stK = E.fielderStart(R.key, e.s0.b, e.s0.outs);
    const down4 = [THIRD_SPOT[0] + LINE_DIR[0] * R.up, THIRD_SPOT[1] + LINE_DIR[1] * R.up];
    const cc = u => rd3Catcher(S, u, stC, stC), ck = u => rd3Cover(S, u, stK, stK);
    if (rd3Go(S, K.BAT_RUN_DELAY - DT)) bad(`${at}: runner drawn by rd3.js before he breaks`);
    if (Math.abs(rd3Runner(S, R.backAt) - R.turn) > EPS) bad(`${at}: runner ${rd3Runner(S, R.backAt)} m at backAt, plan turn ${R.turn}`);
    if (Math.abs(rd3Runner(S, R.tagAt) - R.tagPos) > EPS) bad(`${at}: runner ${rd3Runner(S, R.tagAt)} m at the tag, plan tagPos ${R.tagPos}`);
    if (rd3Gone(S, R.tagAt) || !rd3Gone(S, R.tagAt + RD3_OFF + DT)) bad(`${at}: runner leaves at the wrong time`);
    if (rd3Ball(S, S.arrive - DT) !== null) bad(`${at}: ball taken over before the catcher has it`);
    for (const [t, h] of [[(S.arrive + R.s0) / 2, 'C'], [(R.r3 + R.tagAt) / 2, 'key'], [R.tagAt, 'key']]) { const x = rd3Ball(S, t); if (!x || x.hold !== h) bad(`${at}: ball at ${t.toFixed(2)} is ${JSON.stringify(x)}, want held by ${h}`); }
    const fl = rd3Ball(S, (R.s0 + R.r3) / 2), end = rd3Ball(S, R.r3 - EPS);
    if (!fl || fl.k === undefined || !end || Math.abs(end.k - 1) > 1e-3) bad(`${at}: the throw does not land at its catch time`);
    if (!S.actions.some(a => a.a === 'throw' && a.to === 'C') || !S.actions.some(a => a.a === 'throw' && a.f === 'C' && a.to === R.key)) bad(`${at}: plan lacks fielder > C > cover throws`);
    if (dist(cc(S.arrive), HOME_SPOT) > EPS) bad(`${at}: catcher not on the tag spot at home at arrive`);
    if (dist(cc(R.s0), linePt(R.cPos)) > POS_EPS) bad(`${at}: catcher ${dist(cc(R.s0), linePt(R.cPos)).toFixed(2)} m off plan.rd3.cPos at s0`);
    if (dist(ck(S.arrive + 5), THIRD_SPOT) < 1e-3 && R.r3 > S.arrive + 5) bad(`${at}: cover never leaves the bag`);
    if (dist(ck(R.r3), down4) > POS_EPS) bad(`${at}: cover not ${R.up} m down the line at r3 (${dist(ck(R.r3), down4).toFixed(2)} m off)`);
    const run = linePt(R.tagPos), tk = ck(R.tagAt), c = dist(run, tk);
    if (c > K.RD_TAG_REACH + POS_EPS + GAP_EPS) bad(`${at}: cover ${c.toFixed(2)} m from the runner at the tag`);
    if (dist(tk, THIRD_SPOT) > R.tagPos + POS_EPS) bad(`${at}: the runner is past the cover at the tag`);
    let prev = null;
    for (let u = K.BAT_RUN_DELAY; u <= R.tagAt + 1; u += DT) {
      const now = [linePt(rd3Runner(S, u)), cc(Math.max(u, 0)), ck(u)];
      if (prev) now.forEach((p, i) => { const v = dist(p, prev[i]) / DT; if (v > MAX_V) bad(`${at}: ${['runner', 'catcher', 'cover'][i]} at ${v.toFixed(1)} m/s at u ${u.toFixed(2)}`); });
      prev = now;
      if (u >= R.r3 && u <= R.tagAt) {
        const r = rd3Runner(S, u), a3 = along(ck(u)), a0 = along(cc(u));
        if (!(a3 <= r + POS_EPS + GAP_EPS && r <= a0 + POS_EPS)) bad(`${at}: runner not between cover (${a3.toFixed(2)}) and catcher (${a0.toFixed(2)}) at u ${u.toFixed(2)}: ${r.toFixed(2)}`);
        if (dist(cc(u), ck(u)) < MIN_SEP) bad(`${at}: catcher and cover overlap at u ${u.toFixed(2)}`);
      }
    }
    if (JSON.stringify([rd3Runner(S, 3), cc(3), ck(3), rd3Ball(S, 3)]) !== JSON.stringify([rd3Runner(S, 3), cc(3), ck(3), rd3Ball(S, 3)])) bad(`${at}: not pure`);
  });
};
for (const s of SEEDS) look(s);
for (let s = 1; s <= GAMES; s++) if (!SEEDS.includes(s)) look(s);
if (n < MIN_RD) bad(`only ${n} rundown-off-third frames (want >= ${MIN_RD})`);
if (errs.length) { console.error('rd3_render FAIL\n' + errs.join('\n')); process.exit(1); }
console.log(`rd3_render ok: ${n} rundown frames off third, ${SEEDS.length} pinned seeds + ${GAMES} games`);
