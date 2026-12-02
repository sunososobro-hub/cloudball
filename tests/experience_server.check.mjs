/* 比賽經驗 on the server (#1061 part 5): functions/lib/agents.js growRow takes the guild `played` map ({ "<growth day>": units }).
 * Fails when guild games do not lift the same player above the free market over 14 days, `exp` leaks into the shown player or the
 * written save, or an empty / missing map changes the result. static.mjs runs this file. Usage: node tests/experience_server.check.mjs */
import { makePlayer } from '../league/freeagents.js';
import { growRow } from '../functions/lib/agents.js';
import { choiceOf } from '../league/tools/train_sim.mjs';

const problems = [], bad = m => problems.push(m), DAY = 86400000, NOW = Date.UTC(2026, 11, 2), DAYS = 14;
const sum = o => Object.values(o).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r = rng(1061), N = 12;
let beat = 0;
for (let i = 0; i < N; i++) {
  const { player, ratings } = makePlayer(1061500 + i, choiceOf(i, r));
  const pit = !!player.role, row = { pid: player.id, player: JSON.stringify({ ...player, rollSeed: 7 }), ratings: JSON.stringify(ratings), created_at: NOW - DAYS * DAY };
  const played = Object.fromEntries(Array.from({ length: DAYS }, (_, d) => [d, pit ? 25 : 5]));
  const free = growRow(row, NOW), none = growRow(row, NOW, {}), guild = growRow(row, NOW, played);
  if (JSON.stringify(none) !== JSON.stringify(free)) bad(`${player.id}: an empty map changed the result`);
  if (sum(guild.ratings) + 1e-9 < sum(free.ratings)) bad(`${player.id}: guild ended below the free market`);
  if (sum(guild.ratings) > sum(free.ratings)) beat++;
  if ('exp' in guild.player) bad(`${player.id}: exp is shown`);
  if (JSON.stringify(guild).includes('"exp"')) bad(`${player.id}: exp leaks into the result`);
  if (guild.save && JSON.stringify(guild.save).includes('"exp"')) bad(`${player.id}: exp is written to the save`);
}
if (beat === 0) bad('guild games never beat the free market');
if (problems.length) { console.error('FAIL experience_server\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`experience_server ok (${beat} of ${N} players grew more in the guild)`);
