/* A 球團賽 replay target per night line (#1636 part 1): league/night_game.js with the real engine, a fake file loader and a fake drand relay (no network).
 * Fails when
 *   - a game listed on the night page (nightView rows) has no `play.html?ng=` target, or its target does not load an opening;
 *   - the opening's game ends with another score than the night page's line, or than the published night file (rule 11);
 *   - the opening's record (seed, teams, rosters) simulated again gives another game (rule 11);
 *   - a game number past the night, a malformed param, a missing lock or no beacon (延播) still gives an opening.
 * Usage: node tests/night_game.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as engine from '../engine/index.js';
import { nightFiles, makePlay } from '../league/tools/guild_night.mjs';
import { GUILD_DIR } from '../league/guild_night.js';
import { roundAt, timeOf, DRAND_CHAIN } from '../league/kickoff_seed.js';
import { replayFromLock } from '../league/night_replay.js';
import { makeNightPlay } from '../league/night_play.js';
import { nightView } from '../league/night_view.js';
import { nightGameOpening, nightGameUrl, parseNightGame } from '../league/night_game.js';

const problems = [], bad = m => problems.push(m);
const playersText = readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'), players = JSON.parse(playersText);
const mem = (name, kind, ovr, pos, leader = false) => ({ leader, coach: leader, player: { name, kind, ovr, pos } });
const exp = { guilds: [
  { id: 'naaaaaaaaaaa', name: '重看甲', base: 'owls', settings: null, members: [mem('重看一', 'bat', 88, 'SS', true), mem('重看二', 'pit', 80, 'SP')] },
  { id: 'nbbbbbbbbbbb', name: '重看乙', base: 'macaques', settings: null, members: [mem('重看三', 'bat', 75, 'CF', true)] },
  { id: 'nccccccccccc', name: '重看丙', base: 'muntjacs', settings: null, members: [mem('重看四', 'bat', 70, 'C', true)] },
  { id: 'nddddddddddd', name: '重看丁', base: 'owls', settings: null, members: [mem('重看五', 'pit', 77, 'RP', true)] }] };
const date = '2026-12-09', commit = 'abc1234', round = roundAt(Date.UTC(2026, 11, 9, 12) / 1000), after = timeOf(round) + 1;
const b1 = '7d'.repeat(32);
const lockPath = `${GUILD_DIR}/lock-${date}.json`, nightPath = `${GUILD_DIR}/night-${date}.json`;
const tool = makePlay(players), base = { exp, date, commit, season: 1, night: 0, prev: {}, play: tool.play, rosterOf: tool.rosterOf };
const lockText = nightFiles({ ...base, round })[lockPath];
const nightText = nightFiles({ ...base, round, beacon: b1, published: lockText })[nightPath];
const night = JSON.parse(nightText);
const files = { [lockPath]: lockText, [nightPath]: nightText, 'league/site/players.json': playersText };
const relays = ['https://r1.test', 'https://r2.test'];
const fakeFetch = hex => async url => {
  if (!relays.some(b => url.startsWith(b + '/')) || !url.endsWith(`/${DRAND_CHAIN}/public/${round}`)) throw new Error('wrong url ' + url);
  if (hex === 'down') throw new Error('ECONNREFUSED');
  return { ok: true, json: async () => ({ round, randomness: hex }) };
};
/* the beacon module's own relays are asked; route every url to the fake by its path */
const anyRelay = hex => async url => fakeFetch(hex)(relays[0] + url.slice(url.indexOf('/', 8)));
const ctx = (hex = b1, load = async p => files[p] ?? null) => ({ engine, load, fetch: anyRelay(hex), nowSec: after });

/* the night page's rows, as ui/night.js builds them */
const page = makeNightPlay(engine, players);
const res = await replayFromLock({ lockText, night, fetch: anyRelay(b1), nowSec: after, ...page });
const rows = nightView(res, JSON.parse(lockText)).rows;
if (res.state !== 'ok' || rows.length !== night.games.length || !rows.length) bad(`night page: ${res.state} ${rows.length} rows, ${night.games.length} games`);
for (let k = 0; k < rows.length; k++) {
  const url = nightGameUrl(date, k), s = new URL(url, 'https://x.test/').searchParams.get('ng');
  if (!url.startsWith('play.html?ng=') || JSON.stringify(parseNightGame(s)) !== JSON.stringify({ date, k })) { bad(`game ${k}: target ${url}`); continue; }
  const o = await nightGameOpening(s, ctx());
  if (o.status !== 'ok' || !o.opening || !o.opening.game) { bad(`game ${k}: ${o.status} ${o.reason}`); continue; }
  const score = engine.boxFromStream(o.opening.game.stream).score;
  if (JSON.stringify(score) !== JSON.stringify(night.games[k].score)) bad(`game ${k}: picture ${score} != night file ${night.games[k].score}`);
  if (o.row.text !== rows[k].text) bad(`game ${k}: row ${o.row.text} != page ${rows[k].text}`);
  const gn = Object.fromEntries(exp.guilds.map(x => [x.id, x.name])), want = [res.games[k].away, res.games[k].home].map(id => gn[id] || id);
  if (JSON.stringify(o.names) !== JSON.stringify(want) || !rows[k].text.startsWith(`${want[0]} `) || !rows[k].text.endsWith(` ${want[1]}`)) bad(`game ${k}: names ${JSON.stringify(o.names)} != guild names ${JSON.stringify(want)} (the picture must show the night page's names)`);
  if (o.opening.seed !== night.games[k].seed) bad(`game ${k}: seed ${o.opening.seed} != ${night.games[k].seed}`);
  const again = engine.simGame(o.rec.seed, {}, o.rec.opts);
  if (JSON.stringify(again.stream) !== JSON.stringify(o.opening.game.stream)) bad(`game ${k}: the record simulated again differs (rule 11)`);
  if (!Array.isArray(o.rec.opts.rosters) || o.rec.opts.rosters.length !== 2 || JSON.stringify(o.rec.teams) !== '[0,1]') bad(`game ${k}: record rosters / teams`);
}
for (const [s, c, why] of [[`${date}-${rows.length}`, ctx(), 'a game past the night'], ['2026-12-9-0', ctx(), 'a malformed date'], [null, ctx(), 'no param'],
  [`${date}-0`, ctx(b1, async () => null), 'no lock'], [`${date}-0`, ctx('down'), 'no beacon (延播)']]) {
  const o = await nightGameOpening(s, c);
  if (o.status === 'ok' || o.opening) bad(`${why} gave an opening`);
}
if ((await nightGameOpening(`${date}-0`, ctx('down'))).status !== 'delayed') bad('no beacon must be delayed');

if (problems.length) { console.error('night_game check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`night_game check OK: ${rows.length} night lines, each opens its replay with the night's score; past / malformed / no lock / 延播 refused`);
