/* 預測 formula section (#1209, part 1): league/predict_text.js. Fails when
 *   - a number in the text does not equal the one computed from league/predict.js (floor, cap, games, pay at the ends, JK_PER_GAME, pool, gaps),
 *   - a table row's mean day is not 1 day within 1 % (the "average is the same whatever you pick" line),
 *   - a longer shot does not pay more per hit and carry a bigger 大覺醒 chance, or an example p is outside PRED_P_MIN..PRED_P_MAX,
 *   - the section says 「下注」, has an empty line, or a role row of ROLES has no text,
 *   - the output is not the same twice (pure).
 * Usage: node tests/predict_text.check.mjs */
import { predictSection, PICK_PS } from '../league/predict_text.js';
import { PRED_GAMES, PRED_FLOOR, PRED_DAY_MAX, PRED_P_MIN, PRED_P_MAX, TEAM_POOL, TEAM_STAR_GAP_MAX, TEAM_PEAK_GAP_MAX, JK_PER_GAME, ROLES, pay, oddsOf, jackChance } from '../league/predict.js';
const problems = [], bad = m => problems.push(m);
const s = predictSection(), all = s.lines.join('\n') + '\n' + s.roles.map(r => r.text).join('\n');
const pct = x => `${Math.round(x * 1000) / 10}%`;

const must = (what, str) => { if (!all.includes(str)) bad(`text lacks ${what}: '${str}'`); };
must('floor', pct(PRED_FLOOR)); must('day cap', pct(PRED_DAY_MAX)); must('counted games', `前 ${PRED_GAMES} 場`);
must('pay at p min', pct(pay(PRED_P_MIN))); must('pay at p max', pct(pay(PRED_P_MAX)));
must('JK_PER_GAME', Number(JK_PER_GAME.toPrecision(3)).toString());
must('team pool', pct(TEAM_POOL)); must('star gap', String(TEAM_STAR_GAP_MAX)); must('peak gap', String(TEAM_PEAK_GAP_MAX));
if (s.facts.floor !== PRED_FLOOR || s.facts.dayMax !== PRED_DAY_MAX || s.facts.games !== PRED_GAMES) bad('facts differ from predict.js');

let prev = null;
for (const r of s.picks) {
  if (r.p < PRED_P_MIN || r.p > PRED_P_MAX) bad(`example p ${r.p} outside the offered range`);
  if (Math.abs(r.meanDay - 1) > 0.01) bad(`mean day at p ${r.p} is ${r.meanDay}, not 1 +- 1 %`);
  if (r.hitAdd !== pay(r.p) || r.odds !== oddsOf(pay(r.p)) || r.jk !== jackChance(r.p)) bad(`row p ${r.p} differs from predict.js`);
  if (prev && !(r.hitAdd < prev.hitAdd && r.jk < prev.jk)) bad(`p ${r.p}: a likelier pick must pay less per hit and carry a smaller 大覺醒 chance`);
  prev = r;
}
if (s.picks.length !== PICK_PS.length) bad('one row per example p');
if (/下注/.test(all + s.title)) bad('wording: 「下注」 must not appear (#1173)');
if (s.lines.some(l => !l.trim())) bad('empty line');
if (s.roles.length !== ROLES.length || s.roles.some(r => !r.text)) bad('every ROLES row needs its text');
if (JSON.stringify(predictSection()) !== JSON.stringify(s)) bad('not pure: two calls differ');

if (problems.length) { console.error('predict_text.check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`predict_text.check ok: ${s.lines.length} lines, ${s.picks.length} example picks (mean day within 1 % of 1), ${s.roles.length} role rows`);
