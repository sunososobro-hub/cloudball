/* Guild season finals, #1310 part 6: the season's last night is all finals, and the top division's final decides the champion.
 * Fails when
 *   - nightPlan with `last` leaves a division of two or more without its final of the top two (by `rank`), or gives a lone guild a game;
 *   - nightPlan without `last` (or `last: false`) differs by one byte from the old plan;
 *   - guildNight on a closing night with a plan crowns anyone but the winner of the top division's final (here a lower-division guild has
 *     the best W-L, the old rank[0] rule would crown it), or its seasons file `finals` miss a division final or name a wrong winner;
 *   - championOf without a plan (or with no final on top) is not the first of the standings (the old rule, part 1);
 *   - league/tools/guild_night.mjs planFor does not make the last night of a season all finals.
 * Usage: node tests/guild_season_finals.check.mjs */
import { readFileSync } from 'node:fs';
import * as P from '../league/guild_schedule.js';
import * as G from '../league/guild_night.js';
import { GUILD_SEASON_NIGHTS } from '../league/guild_nightly.js';
import { planFor } from '../league/tools/guild_night.mjs';
import { TEAMS } from '../league/teams.js';

const problems = [], bad = m => problems.push(m);
const ids = Array.from({ length: 10 }, (_, i) => 'g' + String(i).padStart(2, '0'));
const guilds = ids.map((id, i) => ({ id, power: 100 - i }));
/* standings order: the weakest guild g09 leads the table (it beat weak guilds all season) */
const order = ['g09', 'g03', 'g01', 'g00', 'g02', 'g04', 'g05', 'g06', 'g07', 'g08'];
const rank = xs => xs.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));

/* the plan */
const night = 2;   /* a round night of a 5-guild division (L = 6) */
const plain = P.nightPlan({ guilds, night, rank });
if (JSON.stringify(P.nightPlan({ guilds, night, rank, last: false })) !== JSON.stringify(plain)) bad('last: false changes the plan');
if (plain.divisions.some(d => d.kind === 'final')) bad(`night ${night} without last already has a final`);
const fin = P.nightPlan({ guilds, night, rank, last: true });
if (fin.divisions.length !== 2) bad(`10 guilds give ${fin.divisions.length} divisions, want 2`);
for (const d of fin.divisions) {
  const top = rank(d.ids).slice(0, 2);
  if (d.kind !== 'final' || d.games.length !== 1 || d.games[0].home !== top[0] || d.games[0].away !== top[1]) bad(`last night division ${d.ids} plays ${JSON.stringify(d.games)}, want the final ${top}`);
}
{ const lone = P.nightPlan({ guilds: guilds.slice(0, 1), night, rank, last: true });
  if (lone.divisions.some(d => d.games.length)) bad('a lone guild has a game on the last night'); }

/* guildNight on the closing night */
const guild = id => ({ id, name: `隊${id}`, base: 'x', settings: {}, members: [{ leader: true, coach: true, player: { name: `${id}-p`, kind: 'bat', ovr: 50, pos: 'C' } }] });
const exp = { guilds: ids.map(guild) };
/* the away side wins every game, so the top final's winner is its second seed (g00), never the table leader g09 */
const play = (seed, { teams }) => ({ score: [3, 1], players: teams.map(t => Object.fromEntries(t.members.map(m => [m.player.name, { pa: 4, ab: 4, h: 1 }]))) });
const teams = Object.fromEntries(ids.map((id, i) => [id, { w: id === 'g09' ? 20 : 10 - i, l: id === 'g09' ? 0 : i, rf: 0, ra: 0 }]));
const prev = { standings: { season: 1, night: GUILD_SEASON_NIGHTS - 2, teams, games: [] } };
const args = { exp, date: '2027-01-14', commit: 'abc1234', season: 1, night: GUILD_SEASON_NIGHTS - 1, prev, plan: fin, play, rosterOf: g => g, last: true };
const files = G.guildNight(args);
const st = JSON.parse(files[`${G.GUILD_DIR}/standings.json`]), sf = JSON.parse(files[`${G.GUILD_DIR}/seasons/1.json`] || 'null');
const topFinal = fin.divisions[0].games[0];
if (st.rank[0].id !== 'g09') bad(`fixture: g09 should lead the table, got ${st.rank[0].id}`);
if (!sf) bad('the closing night writes no seasons file');
else {
  if (sf.champion !== topFinal.away || st.champion !== sf.champion) bad(`champion ${sf.champion} / standings ${st.champion}, want the top final winner ${topFinal.away}`);
  const want = fin.divisions.map(d => ({ home: d.games[0].home, away: d.games[0].away, winner: d.games[0].away }));
  if (JSON.stringify(sf.finals) !== JSON.stringify(want)) bad(`finals ${JSON.stringify(sf.finals)}, want ${JSON.stringify(want)}`);
}
if (JSON.stringify(G.guildNight(args)) !== JSON.stringify(files)) bad('the same closing night twice gives different bytes (rule 11)');
/* the old rule without a plan */
{ const f = G.guildNight({ ...args, plan: undefined }), s = JSON.parse(f[`${G.GUILD_DIR}/seasons/1.json`]);
  if (s.champion !== s.rank[0].id || 'finals' in s) bad(`no plan: champion ${s.champion}, finals key ${'finals' in s}; want rank[0] and no key`); }
if (G.championOf(plain, [], [{ id: 'x' }]) !== 'x' || G.championOf(undefined, [], []) !== null) bad('championOf without a top final is not rank[0] / null');

/* the tool's plan: the season's last night is all finals, the night before is not forced */
{ const players = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8'));
  const e = { guilds: ids.map(id => ({ ...guild(id), base: TEAMS[0].id })) };
  const last = planFor({ exp: e, night: GUILD_SEASON_NIGHTS - 1, players, season: 1 });
  if (!last.divisions.every(d => d.ids.length < 2 || d.kind === 'final')) bad('planFor: the last night of a season is not all finals');
  const before = planFor({ exp: e, night: 1, players, season: 1 });
  if (before.divisions.some(d => d.kind === 'final')) bad('planFor: night 1 has a final'); }

if (problems.length) { console.error('guild season finals check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`guild season finals check OK (${fin.divisions.length} division finals on the last night, champion = top final winner ${topFinal.away}, not table leader g09)`);
