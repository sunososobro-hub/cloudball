/* 比賽經驗 on the server (#1061 part 5): functions/lib/agents.js growRow takes the guild `played` map ({ "<growth day>": units }).
 * Fails when guild games do not lift the same player above the free market over 14 days, `exp` leaks into the shown player or the
 * written save, or an empty / missing map changes the result. static.mjs runs this file. Usage: node tests/experience_server.check.mjs */
import { makePlayer } from '../league/freeagents.js';
import { growRow, guildPlayed, guildPlayedFor } from '../functions/lib/agents.js';
import { dateOfStandings } from '../league/experience.js';
import { memberKey, shardUrl } from '../league/guild_lines.js';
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

/* part 6: guildPlayed reads the published standings + line shard and gives the growth-day map */
{
  const dates = Object.fromEntries(Array.from({ length: 14 }, (_, n) => [n, new Date(Date.UTC(2026, 10, 19 + n)).toISOString().slice(0, 10)]));
  const st = { season: 2, night: 13, date: '2026-12-02', dates };
  const { player, ratings } = makePlayer(1061900, choiceOf(0, rng(7))), pit = !!player.role;
  const r1 = { pid: player.id, name: player.name, player: JSON.stringify(player), ratings: JSON.stringify(ratings), created_at: NOW - DAYS * DAY };
  const key = memberKey('g1', player.name), row = pit ? [0, 20, 60, 5, 1, 0, 0, 0, 0].slice(0, 6) : [0, 4, 4, 1, 1, 0, 0, 0, 0, 0];
  const rows = Array.from({ length: 14 }, (_, n) => { const x = row.slice(); x[0] = n; return x; });
  const files = { 'league/site/guilds/standings.json': st, [shardUrl(2, key)]: { [key]: rows } };
  const get = async u => files[u] ?? null;
  const played = await guildPlayed('g1', r1, get);
  if (Object.keys(played).length !== 14) bad(`guildPlayed gave ${Object.keys(played).length} days, wanted 14`);
  if (JSON.stringify(await guildPlayed(null, r1, get)) !== '{}') bad('no guild gave units');
  if (JSON.stringify(await guildPlayed('g2', r1, get)) !== '{}') bad('another guild gave units');
  if (JSON.stringify(await guildPlayed('g1', r1, async () => null)) !== '{}') bad('missing files gave units');
  if (JSON.stringify(await guildPlayed('g1', r1, async () => { throw new Error('x'); })) !== '{}') bad('a failed read threw');
  const free = growRow({ ...r1, player: JSON.stringify({ ...player, rollSeed: 7 }) }, NOW), guild = growRow({ ...r1, player: JSON.stringify({ ...player, rollSeed: 7 }) }, NOW, played);
  if (sum(guild.ratings) < sum(free.ratings)) bad('real nights ended below the free market');
}
/* part 8: guildPlayedFor gives each guild member of a page his own map; others stay out; files are read once */
{
  const dates = Object.fromEntries(Array.from({ length: 14 }, (_, n) => [n, new Date(Date.UTC(2026, 10, 19 + n)).toISOString().slice(0, 10)]));
  const st = { season: 2, night: 13, date: '2026-12-02', dates };
  const mk = i => { const { player, ratings } = makePlayer(1061950 + i, choiceOf(i, rng(9))); return { pid: player.id, agent_id: 'a' + i, name: player.name, player: JSON.stringify(player), ratings: JSON.stringify(ratings), created_at: NOW - DAYS * DAY }; };
  const rowsIn = [mk(0), mk(1), mk(2)];
  const files = { 'league/site/guilds/standings.json': st };
  for (const r0 of rowsIn.slice(0, 2)) { const key = memberKey('g1', r0.name); files[shardUrl(2, key)] = { [key]: Array.from({ length: 14 }, (_, n) => [n, 4, 4, 1, 1, 0, 0, 0, 0, 0]) }; }
  const reads = {}, get = async u => { reads[u] = (reads[u] || 0) + 1; return files[u] ?? null; };
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ agent_id: 'a0', guild_id: 'g1' }, { agent_id: 'a1', guild_id: 'g1' }] }) }) }) };
  const m = await guildPlayedFor(db, rowsIn, get);
  if (m.has(rowsIn[2].pid)) bad('a non-member got a map');
  if (!m.has(rowsIn[0].pid) || !m.has(rowsIn[1].pid)) bad('a member got no map');
  if (reads['league/site/guilds/standings.json'] !== 1) bad(`standings read ${reads['league/site/guilds/standings.json']} times, wanted 1`);
  if ((await guildPlayedFor({ prepare: () => { throw new Error('x'); } }, rowsIn, get)).size !== 0) bad('a failed query did not fall back to plain training');
  if ((await guildPlayedFor(db, [], get)).size !== 0) bad('empty page gave maps');
}
if (problems.length) { console.error('FAIL experience_server\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`experience_server ok (${beat} of ${N} players grew more in the guild)`);
