/* NPC vs fan-agent training (#923, league/training.js npcSplit + league/tools/train_sim.mjs edgeRun). Fails when
 *   - npcSplit is not a legal even split over the player's keys (sum 100, whole numbers, every key within 1 point),
 *   - an NPC (even split, bonus 0) gains more on his abilities than DAILY_CAP a day, or loses points before the decline age,
 *   - the active fan-agent's median gain on his trained abilities, over players with room (EDGE_ROOM) in the first EDGE_DAYS
 *     days, is under FAN_EDGE_MIN times the NPC's, or his median overall gain is not above the NPC's,
 *   - the edge table is not deterministic.
 * static.mjs runs this file.
 * Usage: node tests/train_edge.check.mjs */
import { makePlayer } from '../league/freeagents.js';
import { npcSplit, validateSplit, DAILY_CAP } from '../league/training.js';
import { choiceOf, edgeRun, edgeTable, FAN_EDGE_MIN, EDGE_DAYS } from '../league/tools/train_sim.mjs';

const problems = [], bad = m => problems.push(m);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const N = 200, run = () => { const r = rng(923); return Array.from({ length: N }, (_, i) => edgeRun(makePlayer(923000 + i, choiceOf(i, r)), i + 1)); };

const r = rng(1);
for (let i = 0; i < 20; i++) {
  const { player: p } = makePlayer(500 + i, choiceOf(i, r)), keys = Object.keys(p.train), e = npcSplit({ split: p.train });
  const why = validateSplit(keys, e);
  if (why.length) bad(`${p.id}: npcSplit is not a legal split: ${why.join('; ')}`);
  const v = Object.values(e);
  if (Math.max(...v) - Math.min(...v) > 1) bad(`${p.id}: npcSplit is not even (${v.join('/')})`);
}
const runs = run(), tab = edgeTable(runs), again = edgeTable(run());
if (JSON.stringify(tab) !== JSON.stringify(again)) bad('edge table is not deterministic');
if (tab.players < 20) bad(`only ${tab.players} players with room: the sample is too small to say anything`);
for (const x of runs) for (const [m, v] of Object.entries(x.modes)) {
  if (v.all > DAILY_CAP * EDGE_DAYS + 1e-9) bad(`${m}: gained ${v.all} in ${EDGE_DAYS} days, over DAILY_CAP`);
  if (m === 'npc' && v.all < 0) bad('npc lost points while training before the decline age');
}
if (!(tab.active.ratio >= FAN_EDGE_MIN)) bad(`active fan-agent edge x${tab.active.ratio?.toFixed(2)} of the NPC, needs >= ${FAN_EDGE_MIN}`);
if (!(tab.active.ovr > tab.npc.ovr)) bad(`active fan-agent overall gain ${tab.active.ovr} is not above the NPC's ${tab.npc.ovr}`);
if (!(tab['hands-off'].trained >= tab.npc.trained)) bad(`hands-off fan-agent gains less on his trained abilities (${tab['hands-off'].trained}) than the NPC (${tab.npc.trained})`);

if (problems.length) { console.error(`train_edge.check: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log(`train_edge.check: ok (${tab.players} players with room, ${EDGE_DAYS} days: active x${tab.active.ratio.toFixed(2)} of the NPC on trained abilities, needs ${FAN_EDGE_MIN})`);
