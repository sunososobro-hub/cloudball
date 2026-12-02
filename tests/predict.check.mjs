/* 預測 payout (#1204, T2 of #1200): league/predict.js and league/tools/predict_sim.mjs. Fails when
 *   - a fan who makes PRED_GAMES picks at p = 0.2, 0.35, 0.5, 0.65 or 0.8 does not get 1 day (= ACTIVE_BONUS) on average, within 1 %
 *     (exact sum over every hit pattern),
 *   - a mixed fan (each pick any of those p) is off by more than MIX_TOL for any combination of three picks (the cap correction is
 *     exact for three equal picks only; one long shot among mid picks gets about 1.2 % less, the worst case, printed),
 *   - any day (any picks, any hits, voids) pays more than PRED_DAY_MAX, or the base gain plus the day bonus can pass DAILY_CAP,
 *   - a void day of PRED_GAMES voids is not exactly today's full bonus (league/effort.js creditGame after 3 games), or
 *     a game past PRED_GAMES changes the day,
 *   - a pick outside [PRED_P_MIN, PRED_P_MAX] is offered, or a p with no fair payout is inside it (0.15: no fair pay exists),
 *   - menu offers batter picks to a player not in the lineup, or pitcher picks to a non-starter,
 *   - predict_sim's mean day paid in 90 days by a favourite / long-shot fan is off by more than 3 % (seeded draws),
 *   - predict_sim's rungs (#1230) fail rungChecks: daily stars by pick style off 16.6 +- 0.5, a both-real gap over TEAM_*_GAP_MAX,
 *     a one-role rung not between none and both, or the #1098 tiers moved.
 * Usage: node tests/predict.check.mjs */
import { PRED_GAMES, PRED_FLOOR, PRED_DAY_MAX, PRED_P_MIN, PRED_P_MAX, PRED_VOID, pay, expectedDay, feasible, menu, dayShare, dayBonus, oddsOf } from '../league/predict.js';
import { ACTIVE_BONUS, BASE_GAIN, DAILY_CAP, JITTER, AGE_CURVE } from '../league/training.js';
import { creditGame } from '../league/effort.js';
import { fanDays, rungs, rungChecks } from '../league/tools/predict_sim.mjs';
const problems = [], bad = m => problems.push(m);
const P = [0.2, 0.35, 0.5, 0.65, 0.8], MIX_TOL = 0.02;

/* exact mean of a day with these picks: every hit pattern weighted by its probability, through dayShare */
const meanOf = ps => {
  let e = 0;
  for (let m = 0; m < 1 << ps.length; m++) {
    let w = 1; const hits = ps.map((p, i) => { const h = !!(m >> i & 1); w *= h ? p : 1 - p; return h; });
    e += w * dayShare(ps.map(p => ({ p, pay: pay(p) })), hits);
  }
  return e;
};
for (const p of P) {
  const e = meanOf(Array(PRED_GAMES).fill(p));
  if (Math.abs(e - 1) > 0.01) bad(`p ${p}: mean day ${e.toFixed(4)}, want 1 within 1 %`);
  if (Math.abs(expectedDay(p) - e) > 1e-9) bad(`p ${p}: expectedDay ${expectedDay(p)} differs from the dayShare sum ${e}`);
}
let worst = [1, ''];
for (const a of P) for (const b of P) for (const c of P) {
  const e = meanOf([a, b, c]);
  if (Math.abs(e - 1) > Math.abs(worst[0] - 1)) worst = [e, `${a}/${b}/${c}`];
  if (Math.abs(e - 1) > MIX_TOL) bad(`mixed ${a}/${b}/${c}: mean day ${e.toFixed(4)}, want 1 within ${MIX_TOL * 100} %`);
}
/* the cap: every pick combination and hit pattern */
let top = 0;
for (const a of P) for (const b of P) for (const c of P) for (let m = 0; m < 8; m++) top = Math.max(top, dayShare([{ p: a }, { p: b }, { p: c }], [m & 1, m & 2, m & 4].map(Boolean)));
if (top > PRED_DAY_MAX + 1e-12) bad(`a day pays ${top} > PRED_DAY_MAX ${PRED_DAY_MAX}`);
const baseMax = BASE_GAIN * Math.max(...AGE_CURVE.map(x => x[1])) * (1 + JITTER);
if (baseMax + PRED_DAY_MAX * ACTIVE_BONUS > DAILY_CAP + 1e-9) bad(`base ${baseMax} + day max ${PRED_DAY_MAX * ACTIVE_BONUS} > DAILY_CAP ${DAILY_CAP}: the cap would clip silently`);
/* voids and the 3-game limit */
const voids = Array(PRED_GAMES).fill(null);
let today = { train: { con: 100 }, bonus: {} };
for (let i = 0; i < PRED_GAMES; i++) today = creditGame(today, { growthDay: 0, day8: 1 }).player;
if (dayBonus(voids, []) !== today.bonus[0]) bad(`${PRED_GAMES} voids pay ${dayBonus(voids, [])}, today's ${PRED_GAMES} games pay ${today.bonus[0]}`);
if (Math.abs(PRED_VOID - expectedDay(0.5) / PRED_GAMES) > 1e-3) bad(`PRED_VOID ${PRED_VOID} is not the expected value of one game`);
const three = [{ p: 0.5 }, { p: 0.5 }, { p: 0.5 }];
if (dayShare([...three, { p: 0.2 }], [false, false, false, true]) !== dayShare(three, [false, false, false])) bad('a 4th predicted game changed the day');
if (Math.abs(dayShare(three, [false, false, false]) - PRED_FLOOR) > 1e-12) bad(`3 misses pay ${dayShare(three, [])}, want PRED_FLOOR ${PRED_FLOOR}`);
if (oddsOf(pay(0.5)) !== 2) bad(`odds at p 0.5: ${oddsOf(pay(0.5))}, want 2`);
/* offered range */
if (feasible(0.15)) bad('p 0.15 should have no fair payout under PRED_DAY_MAX (0.6 * 0.85^3 + 1.5 * (1 - 0.85^3) < 1)');
if (!feasible(PRED_P_MIN)) bad(`PRED_P_MIN ${PRED_P_MIN} has no fair payout`);
const odds = { team: { win: 0.55, runsOver: { '7.5': 0.62, '8.5': 0.53, '9.5': 0.41 } },
  bat: Array.from({ length: 9 }, (_, i) => ({ hit: i === 2 ? 0.63 : 0.55, tb2: 0.4, hr: i === 3 ? 0.25 : i === 8 ? 0.02 : 0.1 })),
  sp: { kOver: { '4.5': 0.63, '5.5': 0.46 }, raMax: { '2': 0.45, '3': 0.6 } } };
const ids = list => list.map(x => x.id).join(',');
const none = menu(odds, null, false), slot4 = menu(odds, 4, false), slot9 = menu(odds, 9, false), sp = menu(odds, null, true);
if (ids(none) !== 'win,lose,runs-over-8.5,runs-under-8.5') bad(`menu, not in the lineup: ${ids(none)}`);
if (!slot4.some(x => x.id === 'hr') || !slot4.some(x => x.id === 'hit')) bad(`menu slot 4 lacks hit / hr: ${ids(slot4)}`);
if (slot9.some(x => x.id === 'hr')) bad('menu slot 9 offers hr at p 0.02');
if (!sp.some(x => x.id === 'k-over-5.5') || sp.some(x => x.id === 'hit')) bad(`menu starter: ${ids(sp)}`);
for (const x of [...none, ...slot4, ...slot9, ...sp]) {
  if (x.p < PRED_P_MIN - 1e-9 || x.p > PRED_P_MAX + 1e-9) bad(`menu offers ${x.id} at p ${x.p}`);
  if (x.pay !== pay(x.p)) bad(`menu ${x.id}: pay ${x.pay} != pay(p) ${pay(x.p)}`);
}
if (!menu(odds, 3, false).some(x => x.id === 'no-hit' && Math.abs(x.p - 0.37) < 1e-9)) bad('slot 3 lacks 沒安打 at p 0.37');
/* the sim's paid mean (seeded draws, 90 days x 200 fans) */
for (const fan of ['fav', 'long']) {
  let s = 0, n = 0;
  for (let i = 0; i < 200; i++) { const f = fanDays(fan, 1204 + i, 90); s += f.shares.reduce((a, b) => a + b, 0); n += f.shares.length; }
  if (Math.abs(s / n - 1) > 0.03) bad(`predict_sim ${fan}: mean day paid ${(s / n).toFixed(4)}, want 1 within 3 %`);
}
for (const m of rungChecks(rungs())) bad(`rungs: ${m}`);
if (problems.length) { console.error(problems.map(p => 'FAIL ' + p).join('\n')); process.exit(1); }
console.log(`predict OK: mean day 1 within 1 % at p ${P.join(', ')}; worst mixed triple ${worst[1]} ${worst[0].toFixed(4)}; day max ${top}; voids = today's full bonus`);
