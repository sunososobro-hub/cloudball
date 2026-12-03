/* Guild season close, #1310 part 1: the nightly path (league/guild_nightly.js nextNight + isLastNight, league/guild_night.js guildNight) driven
 * through a whole season of GUILD_SEASON_NIGHTS nights and one night of the next, with a hand-made export and a fake `play` (no engine needed).
 * Fails when
 *   - a night before the last writes guilds/seasons/<season>.json or puts `champion` in standings.json (and so changes old bytes);
 *   - the last night writes no seasons file, or its champion is not the first guild of the final standings, or its rank misses a guild
 *     or does not add up to the games played;
 *   - the night after the last is not season + 1, night 0, or its standings carry the old season's wins or a champion;
 *   - the same season run twice gives different bytes (rule 11);
 *   - league/tools/guild_night.mjs nightFiles does not pass `last` through to the files;
 *   - (#1310 part 3) the last full night with `players` does not write players.json + players_snapshot.js aged by closeFirstTier (一軍 +1 year,
 *     二軍 / 自由市場 rows unchanged, snapshot = site.mjs snapshotModule of the same text), or any other run (not last, lock-only, no `players`) writes them;
 *   - (#1310 part 5) with teams.json passed, the closed teams.json and players.json disagree (site.mjs validateSite), a retired id stays on a roster,
 *     a roster changes size or order other than the swap, or a run without `teams` writes teams.json.
 * Usage: node tests/guild_season_close.check.mjs */
import * as G from '../league/guild_night.js';
import { nextNight, isLastNight, GUILD_SEASON_NIGHTS } from '../league/guild_nightly.js';
import { readFileSync } from 'node:fs';
import { nightFiles, closeFiles } from '../league/tools/guild_night.mjs';
import { snapshotModule, validateSite } from '../league/tools/site.mjs';
import { FIRST_TIER, RETIRE_AGE } from '../league/callup.js';

const problems = [], bad = m => problems.push(m);
const guild = id => ({ id, name: `隊${id}`, base: 'x', settings: {},
  members: Array.from({ length: 3 }, (_, i) => ({ leader: i === 0, coach: i === 0, player: { name: `${id}-p${i}`, kind: 'bat', ovr: 50 + i, pos: 'C' } })) });
const exp = { guilds: ['a', 'b', 'c', 'd', 'e'].map(guild) };
const play = (seed, { teams }) => {
  const a = seed % 7, h = (seed >>> 3) % 7;
  const players = teams.map(t => Object.fromEntries(t.members.map(m => [m.player.name, { pa: 4, ab: 4, h: seed % 3, d: 0, t: 0, hr: 0, bb: 0, hbp: 0, sf: 0 }])));
  return { score: [a, h === a ? h + 1 : h], players };
};
const rosterOf = g => g;
const ST = `${G.GUILD_DIR}/standings.json`, seasonFile = s => `${G.GUILD_DIR}/seasons/${s}.json`;
const dateOf = k => new Date(Date.UTC(2027, 0, 1 + k)).toISOString().slice(0, 10);

/* the nightly loop: standings of the previous night -> nextNight -> guildNight, as scripts/guild_nightly.sh does it night after night */
function runNights(count) {
  let st = null, prev = {}, out = [];
  for (let k = 0; k < count; k++) {
    const date = dateOf(k), n = nextNight(st, date);
    if (!n) { bad(`nextNight said ${date} is already played`); break; }
    if (st && n.season !== st.season) prev = {};   /* readPrev(dir, season) finds nothing of a new season */
    const files = G.guildNight({ exp, date, commit: 'abc1234', season: n.season, night: n.night, prev, play, rosterOf, last: isLastNight(n.night) });
    st = JSON.parse(files[ST]);
    prev = { standings: st };
    out.push({ ...n, date, files, st });
  }
  return out;
}

if (!(GUILD_SEASON_NIGHTS >= 2)) bad(`GUILD_SEASON_NIGHTS ${GUILD_SEASON_NIGHTS} is too short for this check`);
if (isLastNight(GUILD_SEASON_NIGHTS - 2) || !isLastNight(GUILD_SEASON_NIGHTS - 1) || isLastNight(-1) || isLastNight('x')) bad('isLastNight marks the wrong night');

const nights = runNights(GUILD_SEASON_NIGHTS + 1);
const season1 = nights.slice(0, GUILD_SEASON_NIGHTS), after = nights[GUILD_SEASON_NIGHTS];
for (const n of season1.slice(0, -1)) {
  if (n.season !== 1) bad(`night ${n.night} of the first season is in season ${n.season}`);
  if (Object.keys(n.files).some(p => p.includes('/seasons/'))) bad(`night ${n.night} (not the last) writes a seasons file`);
  if ('champion' in n.st) bad(`night ${n.night} (not the last) puts a champion in standings.json`);
}
const last = season1[season1.length - 1];
if (last.night !== GUILD_SEASON_NIGHTS - 1) bad(`the last night of season 1 is night ${last.night}, want ${GUILD_SEASON_NIGHTS - 1}`);
const sf = last.files[seasonFile(1)];
if (!sf) bad('the last night writes no guilds/seasons/1.json');
else {
  const s = JSON.parse(sf);
  if (s.season !== 1 || s.closed !== last.date || s.commit !== 'abc1234') bad(`seasons/1.json head is ${JSON.stringify({ season: s.season, closed: s.closed, commit: s.commit })}`);
  if (s.champion !== last.st.rank[0].id || last.st.champion !== s.champion) bad(`champion ${s.champion} / standings ${last.st.champion}, want the first of the final standings ${last.st.rank[0].id}`);
  if (JSON.stringify(s.rank) !== JSON.stringify(last.st.rank)) bad('seasons/1.json rank is not the final standings');
  if (s.rank.map(r => r.id).sort().join() !== 'a,b,c,d,e') bad(`seasons/1.json rank holds ${s.rank.map(r => r.id).join()}`);
  const w = s.rank.reduce((t, r) => t + r.w, 0), l = s.rank.reduce((t, r) => t + r.l, 0);
  if (w !== l || w !== last.st.games.length) bad(`final standings ${w} W / ${l} L for ${last.st.games.length} games`);
  if (w === 0) bad('the season played no game');
}
if (!after || after.season !== 2 || after.night !== 0) bad(`the night after the last is ${JSON.stringify(after && { season: after.season, night: after.night })}, want season 2 night 0`);
else {
  const played = after.st.games.length, w = after.st.rank.reduce((t, r) => t + r.w, 0);
  if (w !== played || played > 3) bad(`season 2 night 0 standings carry ${w} wins for ${played} games (old season leaked)`);
  if ('champion' in after.st || Object.keys(after.files).some(p => p.includes('/seasons/'))) bad('season 2 night 0 carries a champion or a seasons file');
  if (Object.keys(after.st.dates).join() !== '0') bad(`season 2 dates ${JSON.stringify(after.st.dates)}`);
}
/* rule 11: same inputs, same bytes */
const again = runNights(GUILD_SEASON_NIGHTS);
if (JSON.stringify(again.map(n => n.files)) !== JSON.stringify(season1.map(n => n.files))) bad('the same season run twice gives different bytes');
/* the tool's nightFiles passes `last` to guildNight; without it nothing of the close appears */
{ const opts = { exp, date: dateOf(0), commit: 'abc1234', season: 3, night: GUILD_SEASON_NIGHTS - 1, prev: {}, play, rosterOf };
  if (!nightFiles({ ...opts, last: true })[seasonFile(3)]) bad('nightFiles with last: true writes no seasons file');
  if (nightFiles(opts)[seasonFile(3)]) bad('nightFiles without last writes a seasons file'); }

/* #1310 part 3: the last night closes the 一軍 of players.json; every other run leaves it alone */
{ const PJ = 'league/site/players.json', SN = 'league/site/players_snapshot.js';
  const players = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8')), before = JSON.stringify(players);
  const opts = { exp, date: dateOf(0), commit: 'abc1234', season: 3, night: GUILD_SEASON_NIGHTS - 1, prev: {}, play, rosterOf };
  const f = nightFiles({ ...opts, last: true, players });
  if (!f[PJ] || !f[SN]) bad('last night with players writes no players.json / players_snapshot.js');
  else {
    const next = JSON.parse(f[PJ]);
    if (f[SN] !== snapshotModule(f[PJ])) bad('players_snapshot.js is not snapshotModule(players.json)');
    if (f[PJ] !== closeFiles(players, 3)[PJ] || f[PJ] !== nightFiles({ ...opts, last: true, players })[PJ]) bad('closed players.json differs between runs (rule 11)');
    for (const [id, p] of Object.entries(players)) {
      if (p.tier === FIRST_TIER) { if (next[id] && next[id].age !== p.age + 1) bad(`一軍 ${id} age ${p.age} -> ${next[id].age}, not +1`); }
      else if (JSON.stringify(next[id]) !== JSON.stringify(p)) bad(`non-一軍 ${id} changed by the close`);
    }
    const seats = ps => Object.values(ps).filter(p => p.tier === FIRST_TIER).length;
    if (seats(next) !== seats(players)) bad(`一軍 seats ${seats(players)} -> ${seats(next)}`);
  }
  if (JSON.stringify(players) !== before) bad('nightFiles changed the players object it was given');
  for (const [why, o] of [['a night before the last', { ...opts, night: 0, last: false, players }], ['the last night without players', { ...opts, last: true }],
    ['the lock-only run', { ...opts, last: true, players, round: 1 }]]) { const g = nightFiles(o); if (g[PJ] || g[SN]) bad(`${why} writes players.json`); } }

/* #1310 part 5: teams.json rosters follow the close (retired out, the seat's rookie in, same place) */
{ const TJ = 'league/site/teams.json', PJ = 'league/site/players.json';
  const site = f => JSON.parse(readFileSync(new URL(`../league/site/${f}`, import.meta.url), 'utf8'));
  const players = site('players.json'), teams = site('teams.json'), games = site('games.json');
  const old = Object.keys(players).filter(id => players[id].tier === FIRST_TIER).sort().slice(0, 3);
  for (const id of old) players[id].age = RETIRE_AGE;   /* force three retirements whatever the data's ages are */
  const before = JSON.stringify(teams), f = closeFiles(players, 3, teams);
  if (!f[TJ]) bad('closeFiles with teams writes no teams.json');
  else {
    const t = JSON.parse(f[TJ]), p = JSON.parse(f[PJ]);
    if (f[TJ] !== JSON.stringify(t, null, 2) + '\n') bad('closed teams.json is not in the site.mjs text format');
    for (const m of validateSite({ teams: t, players: p, games })) bad(`closed site: ${m}`);
    const ids = t.teams.flatMap(x => x.roster), gone = Object.keys(players).filter(id => players[id].tier === FIRST_TIER && !p[id]);
    for (const id of old) if (!gone.includes(id)) bad(`${id} at RETIRE_AGE did not retire`);
    for (const id of gone) if (ids.includes(id)) bad(`retired ${id} still on a roster`);
    teams.teams.forEach((x, k) => {
      const y = t.teams[k];
      if (y.id !== x.id || y.roster.length !== x.roster.length) bad(`team ${x.id}: roster size ${x.roster.length} -> ${y.roster.length}`);
      else x.roster.forEach((id, j) => { if (!gone.includes(id) && y.roster[j] !== id) bad(`team ${x.id}: kept ${id} moved`); if (gone.includes(id) && (y.roster[j] === id || p[y.roster[j]].team !== x.id)) bad(`team ${x.id}: seat of ${id} not refilled`); });
    });
    if (JSON.stringify(t.season) !== JSON.stringify(teams.season)) bad('closed teams.json changed the season field');
    if (f[TJ] !== closeFiles(players, 3, teams)[TJ]) bad('closed teams.json differs between runs (rule 11)');
  }
  if (JSON.stringify(teams) !== before) bad('closeFiles changed the teams object it was given');
  if (closeFiles(players, 3)[TJ]) bad('closeFiles without teams writes teams.json'); }

if (problems.length) { console.error(`guild_season_close: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log(`guild_season_close: OK (${GUILD_SEASON_NIGHTS} nights close season 1 with champion ${JSON.parse(sf).champion}, season 2 starts clean)`);
