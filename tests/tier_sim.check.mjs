/* league/tools/tier_sim.mjs (#1101) on a tiny sample. Fails when
 *   - a tier player does not read exactly his tier, or two runs of the same games differ,
 *   - a hands-off ceiling leaves the start potential, a ceiling passes ABIL_MAX, or a style that plays more has a lower mean ceiling,
 *   - with a top draw (topP) a one-day-in-7 player never reaches ABIL_MAX (owner 2026-11-30: 99 is open to anyone who plays a little).
 * Usage: node tests/tier_sim.check.mjs */
import { tierPlayer, play, lineOf, ceiling, summary, SETS, STYLES } from '../league/tools/tier_sim.mjs';
import { ratingsOf } from '../league/ratings.js';
import { ABIL_MAX, POT_START } from '../league/training.js';

const problems = [], bad = m => problems.push(m), CAREERS = 4000;
for (const [pit, tier] of [[0, 70], [0, 89], [1, 80]]) {
  let p = null; for (let i = 0; i < 20 && !p; i++) p = tierPlayer(i, pit, tier);
  const ovr = p && ratingsOf({ ...p, ...(pit ? { role: 'SP' } : {}), pot: 1 }).ovr;
  if (ovr !== tier) bad(`tier ${tier} ${pit ? 'pitcher' : 'batter'} reads ${ovr}`);
}
const run = () => JSON.stringify(lineOf(play(0, [70, 95], 18, 1).out[95], 0));
if (run() !== run()) bad('two runs of the same games differ');
for (const [name, set] of Object.entries(SETS)) {
  const start = set ? set.start : POT_START, by = Object.values(STYLES).map(f => summary(Array.from({ length: CAREERS }, (_, i) => ceiling(set, f, i))));
  if (by[0].p10 !== start || by[0].mean !== start) bad(`${name}: hands-off ceiling is not ${start}`);
  if (by.some(x => x.p90 > ABIL_MAX)) bad(`${name}: a ceiling passes ${ABIL_MAX}`);
  if (by.some((x, i) => i && x.mean <= by[i - 1].mean)) bad(`${name}: playing more does not raise the mean ceiling`);
  if (set && set.topP && !(by[1].s99 > 0)) bad(`${name}: one day in 7 never reaches ${ABIL_MAX}`);
}
if (problems.length) { console.log('FAIL tier_sim'); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log(`ok tier_sim: ${Object.keys(SETS).length} constant sets`);
