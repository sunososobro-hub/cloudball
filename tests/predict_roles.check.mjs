/* 預測 role payouts (#1230, T2b of #1210): league/predict.js ROLES, jackChance, payouts. Fails when
 *   - own 大覺醒 per counted game (p * jackChance(p)) is not JK_PER_GAME for every offered p (fair 1/p: long shot = favourite),
 *     or JK_PER_GAME is not JACKPOT_P / (ROLL_EVERY * EFFORT_GAMES_FULL),
 *   - the member-facing shares of ROLES exceed TEAM_POOL, or payouts accepts a table that exceeds it,
 *   - a 總教練 hit does not give share * TEAM_JK_FULL * jackChance(p), a 領隊 hit share * TEAM_SMALL_FULL / p and 人氣 round(pay * 100),
 *   - a holder of both 領隊 and 總教練 gets the 總教練 row, or anyone gets a speed / aging key,
 *   - expected team payouts per counted game depend on the pick (fair for every role),
 *   - a new row (a fielding coach) cannot be added by data alone with its share taken from the others.
 * Usage: node tests/predict_roles.check.mjs */
import { PRED_P_MIN, PRED_P_MAX, JACKPOT_P, JK_PER_GAME, TEAM_POOL, TEAM_JK_FULL, TEAM_SMALL_FULL, POP_SCALE, RESHAPE_STEP, ROLES, LEAD_ROLE,
  jackChance, payouts, poolUsed, pay } from '../league/predict.js';
import { ROLL_EVERY } from '../league/training.js';
import { EFFORT_GAMES_FULL } from '../league/effort.js';
const problems = [], bad = m => problems.push(m), near = (a, b, tol = 1e-7) => Math.abs(a - b) <= tol;
const P = [PRED_P_MIN, 0.35, 0.5, 0.65, PRED_P_MAX];
const COACH = '總教練';

if (!near(JK_PER_GAME, JACKPOT_P / (ROLL_EVERY * EFFORT_GAMES_FULL), 1e-12)) bad(`JK_PER_GAME ${JK_PER_GAME} != JACKPOT_P / (ROLL_EVERY * EFFORT_GAMES_FULL)`);
if (poolUsed() > TEAM_POOL + 1e-9) bad(`ROLES shares ${poolUsed()} > TEAM_POOL ${TEAM_POOL}`);
const keys = 'own,reshape,teamJk,teamSmall,pop';
for (const p of P) {
  if (!near(p * jackChance(p), JK_PER_GAME, 1e-12)) bad(`p ${p}: own 大覺醒 per game ${p * jackChance(p)}, want JK_PER_GAME ${JK_PER_GAME}`);
  const share = role => ROLES.filter(r => r.role === role && r.pays !== 'pop').reduce((a, r) => a + r.share, 0);
  const none = payouts([], p), coach = payouts([COACH], p), lead = payouts([LEAD_ROLE], p), both = payouts([LEAD_ROLE, COACH], p);
  for (const [name, x] of Object.entries({ none, coach, lead, both })) {
    if (Object.keys(x).sort().join(',') !== keys.split(',').sort().join(',')) bad(`${name} at p ${p}: keys ${Object.keys(x)} (want ${keys}, no speed / aging)`);
    if (x.reshape !== RESHAPE_STEP) bad(`${name}: reshape ${x.reshape}`);
    if (!near(x.own, jackChance(p))) bad(`${name}: own ${x.own} != jackChance ${jackChance(p)}`);
  }
  if (none.teamJk || none.teamSmall || none.pop) bad(`no role at p ${p} pays a team row: ${JSON.stringify(none)}`);
  if (!near(coach.teamJk, share(COACH) * TEAM_JK_FULL * jackChance(p)) || coach.teamSmall || coach.pop) bad(`總教練 at p ${p}: ${JSON.stringify(coach)}`);
  if (!near(lead.teamSmall, share(LEAD_ROLE) * TEAM_SMALL_FULL / p) || lead.teamJk || lead.pop !== Math.round(pay(p) * POP_SCALE)) bad(`領隊 at p ${p}: ${JSON.stringify(lead)}`);
  if (JSON.stringify(both) !== JSON.stringify(lead)) bad(`both roles at p ${p} must pay the 領隊 rows only: ${JSON.stringify(both)}`);
}
/* fair per counted game: p * payout is flat in p (人氣 by pay(p), which is fair within the day cap, checked in predict.check) */
const perGame = (f, role) => P.map(p => p * payouts([role], p)[f]);
for (const [f, role] of [['teamJk', COACH], ['teamSmall', LEAD_ROLE]]) {
  const v = perGame(f, role);
  if (Math.max(...v) - Math.min(...v) > 1e-7) bad(`${f}: expected per game moves with the pick: ${v.map(x => x.toExponential(3)).join(', ')}`);
}
/* the design numbers of #1210 pass 2 at share 0.5: 總教練 = old TEAM_SHARE 0.2, 領隊 = 0.004 / p */
if (!near(payouts([COACH], 0.5).teamJk, 0.2 * jackChance(0.5))) bad('總教練 at share 0.5 is not TEAM_SHARE 0.2 of #1210 pass 1');
if (!near(payouts([LEAD_ROLE], 0.5).teamSmall, 0.004 / 0.5)) bad('領隊 at share 0.5 is not 0.004 / p');
/* a role is one row: a fielding coach takes its share from the others */
const fielding = [{ role: COACH, pays: 'jk', share: 0.4 }, { role: LEAD_ROLE, pays: 'small', share: 0.4 }, { role: LEAD_ROLE, pays: 'pop' }, { role: '守備教練', pays: 'small', share: 0.2 }];
if (poolUsed(fielding) > TEAM_POOL + 1e-9) bad('fielding-coach table over the pool');
if (!near(payouts(['守備教練'], 0.5, fielding).teamSmall, 0.2 * TEAM_SMALL_FULL / 0.5)) bad('a new row does not pay by its share');
let threw = false;
try { payouts([COACH], 0.5, [...fielding.slice(0, 3), { role: '守備教練', pays: 'small', share: 0.5 }]); } catch { threw = true; }
if (!threw) bad('payouts accepted a table over TEAM_POOL');
threw = false;
try { jackChance(0.1); } catch { threw = true; }
if (!threw) bad('jackChance accepted p 0.1 outside the offered range');

if (problems.length) { console.error(problems.map(p => 'FAIL ' + p).join('\n')); process.exit(1); }
console.log(`predict roles OK: JK_PER_GAME ${JK_PER_GAME.toFixed(6)}; pool ${poolUsed()} / ${TEAM_POOL}; 總教練 ${payouts([COACH], 0.5).teamJk} and 領隊 ${payouts([LEAD_ROLE], 0.5).teamSmall} / ${payouts([LEAD_ROLE], 0.5).pop} at p 0.5; both = 領隊 rows`);
