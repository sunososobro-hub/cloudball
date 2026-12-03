/* League-roster NPCs grow (#1295 part 2, league/roster_growth.js). Fails when
 *   - 0 days changes a row, the stored row is mutated, or two runs of the same day differ (determinism),
 *   - a young NPC with room to his potential does not gain in one season, or any NPC passes his potential / ABIL_MAX,
 *   - a player at his potential gains overall, or a player over RETIRE_AGE keeps ageing,
 *   - a fan with the same age and potential (growTo, 認真玩 bonus every day) does not out-grow the NPC (#923).
 * Usage: node tests/roster_growth.check.mjs */
import { readFileSync } from 'node:fs';
import { rosterGrowTo, growRoster, rosterDays, ROSTER_SNAPSHOT_DAY } from '../league/roster_growth.js';
import { growTo, viewOf } from '../league/growth.js';
import { DAYS_PER_SEASON, ABIL_MAX, ACTIVE_BONUS } from '../league/training.js';
import { RETIRE_AGE } from '../league/callup.js';
import { makePlayer } from '../league/freeagents.js';
import { choiceOf } from '../league/tools/train_sim.mjs';

const problems = [], bad = m => problems.push(m);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r = rng(1295);
const P = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8')), frozen = JSON.stringify(P);
const ids = Object.keys(P);
let gained = 0, young = 0;
for (const id of ids) {
  const row = P[id], g0 = rosterGrowTo(id, row, 0), g1 = rosterGrowTo(id, row, DAYS_PER_SEASON), g1b = rosterGrowTo(id, row, DAYS_PER_SEASON), g3 = rosterGrowTo(id, row, 3 * DAYS_PER_SEASON);
  if (JSON.stringify(g0) !== JSON.stringify(row)) bad(`${id}: 0 days changes the row`);
  if (JSON.stringify(g1) !== JSON.stringify(g1b)) bad(`${id}: two runs differ`);
  for (const g of [g1, g3]) {
    if (g.overall > Math.max(row.overall, row.abilities.pot)) bad(`${id}: overall ${g.overall} passes his potential ${row.abilities.pot}`);
    for (const [k, v] of Object.entries(g.abilities)) if (k !== 'pot' && v > ABIL_MAX) bad(`${id}: ${k} ${v} over ABIL_MAX`);
    if (g.abilities.pot !== row.abilities.pot || g.team !== row.team || g.tier !== row.tier) bad(`${id}: pot / team / tier changed`);
    if (g.age > RETIRE_AGE) bad(`${id}: age ${g.age} over RETIRE_AGE`);
  }
  if (row.age <= 24 && row.abilities.pot - row.overall >= 8) { young++; if (g1.overall > row.overall) gained++; }
  if (row.overall >= row.abilities.pot && row.age < 30 && g1.overall > row.overall) bad(`${id}: gained at his potential`);
}
if (JSON.stringify(P) !== frozen) bad('the snapshot was mutated');
if (young && gained < young * 0.8) bad(`only ${gained} of ${young} young NPCs with room gained in a season`);
if (!young) bad('no young NPC with room in the snapshot to check');
{ const old = rosterGrowTo('x', { ...P[ids[0]], age: RETIRE_AGE - 1 }, 10 * DAYS_PER_SEASON); if (old.age !== RETIRE_AGE) bad(`age after retirement ${old.age}`); }
/* #923: same age and potential, a fan with the full mini-game bonus every day gains more than the NPC */
{ let npc = 0, fan = 0, n = 0;
  for (let i = 0; i < 30; i++) {
    const made = makePlayer(1295 + i * 7, choiceOf(i, r)), p = { ...made.player, bonus: Object.fromEntries(Array.from({ length: DAYS_PER_SEASON }, (_, d) => [d, ACTIVE_BONUS])) };
    if (p.role) continue;
    const row = { role: 'B', pos: 'SS', age: p.age, overall: made.ratings.ovr, abilities: { con: made.ratings.con, pow: made.ratings.pow, eye: made.ratings.eye, spd: made.ratings.spd, arm: made.ratings.arm, pot: made.ratings.pot } };
    npc += rosterGrowTo(`n${i}`, row, DAYS_PER_SEASON).overall - made.ratings.ovr;
    fan += viewOf(p, made.ratings, growTo(p, made.ratings, DAYS_PER_SEASON)).ratings.ovr - made.ratings.ovr; n++;
  }
  if (!n) bad('no batter sampled'); else if (!(npc >= 0) || !(fan > npc)) bad(`fan gain ${fan} not above NPC gain ${npc} over ${n} players`);
}
/* #1295 part 3: the site read */
{ const day = n => new Date(Date.parse(`${ROSTER_SNAPSHOT_DAY}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  if (rosterDays(ROSTER_SNAPSHOT_DAY) !== 0 || rosterDays(day(-5)) !== 0 || rosterDays('nope') !== 0 || rosterDays(day(42)) !== 42) bad('rosterDays is not whole days since the snapshot, floored at 0');
  if (growRoster(P, ROSTER_SNAPSHOT_DAY) !== P) bad('snapshot day must return the rows untouched');
  const g = growRoster(P, day(DAYS_PER_SEASON)), g2 = growRoster(P, day(DAYS_PER_SEASON));
  if (Object.keys(g).length !== ids.length) bad('growRoster lost or added rows');
  if (JSON.stringify(g) !== JSON.stringify(g2)) bad('growRoster differs between two runs');
  if (JSON.stringify(g[ids[0]]) !== JSON.stringify(rosterGrowTo(ids[0], P[ids[0]], DAYS_PER_SEASON))) bad('growRoster row differs from rosterGrowTo');
  if (JSON.stringify(P) !== frozen) bad('growRoster mutated the snapshot');
  const up = ids.filter(i => g[i].overall > P[i].overall).length; if (!up) bad('a season after the snapshot nobody in the league grew');
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`roster_growth ok: ${ids.length} NPCs, ${gained} of ${young} young ones gained in a season`);
