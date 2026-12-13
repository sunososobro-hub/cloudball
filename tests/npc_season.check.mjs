/* NPC vs 放養 vs 認真玩 per season (#1295 Acceptance, league/tools/train_sim.mjs npcSeasonRuns / npcSeasonTable). Fails when an NPC
 * (a players.json row on the plain age curve, league/roster_growth.js) stops growing, or when the active fan (ACTIVE_BONUS and a full
 * game count every day, league/growth.js growTo) does not out-grow the NPC of the same age and potential. Usage: node tests/npc_season.check.mjs */
import { npcSeasonRuns, npcSeasonTable, npcRowOf, NPC_SEASONS } from '../league/tools/train_sim.mjs';
import { makePlayer } from '../league/freeagents.js';
import { rosterGrowTo } from '../league/roster_growth.js';
import { choiceOf } from '../league/tools/train_sim.mjs';

const N = 60, problems = [], bad = m => problems.push(m);
const runs = npcSeasonRuns(N), tab = npcSeasonTable(runs);
if (JSON.stringify(runs) !== JSON.stringify(npcSeasonRuns(N))) bad('npcSeasonRuns is not deterministic');
if (!(tab.npc[0].q[1] > 0)) bad(`NPC median gain in season 1 is ${tab.npc[0].q[1]}, must be > 0`);
for (let k = 0; k < NPC_SEASONS; k++) {
  if (!(tab.active[k].mean > tab.npc[k].mean)) bad(`season ${k + 1}: active mean gain ${tab.active[k].mean} not above NPC ${tab.npc[k].mean}`);
  if (tab.npc[k].mean < (k ? tab.npc[k - 1].mean : 0)) bad(`season ${k + 1}: NPC mean gain went down (${tab.npc[k].mean})`);
}
/* the NPC row keeps the created player's age and potential (the comparison is like for like) */
{ const made = makePlayer(1295, choiceOf(1, (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(1295))), row = npcRowOf(made);
  if (row.age !== made.player.age || row.abilities.pot !== made.ratings.pot || row.overall !== made.ratings.ovr) bad('npcRowOf changed age, potential or overall');
  if (rosterGrowTo(made.player.id, row, 0).overall !== made.ratings.ovr) bad('NPC row at day 0 is not the creation overall'); }

if (problems.length) { console.error('npc_season.check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`npc_season.check ok (${N} players, ${NPC_SEASONS} seasons; S1 median gain NPC +${tab.npc[0].q[1]}, active +${tab.active[0].q[1]})`);
