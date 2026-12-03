/* Guards of the publishable site data (league/site/, written by league/tools/site.mjs, #336):
 * - the three files parse, and every id resolves (each roster id is in players.json on that team at tier 1,
 *   each game's teams exist, each team's record matches its games);
 * - the files on disk equal a fresh export, and two exports are identical (deterministic, nothing hand-edited); once the guild nightly run
 *   closed seasons (league/site/guilds/seasons/<N>.json, #1310), disk equals the fresh export with every closed season's close
 *   (league/tools/guild_night.mjs closeFiles) applied in order, so a committed closed season passes and a hand edit still fails;
 * - the export only reads: the factory players and ratings are unchanged by it;
 * - the empty-tier case (no 二軍, no free agents, season 0) and the filled one both validate, and broken files do not.
 * Usage: node tests/leaguesite.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ROSTERS } from '../league/players.js';
import { ratingsOf } from '../league/ratings.js';
import { buildSite, validateSite, siteFiles, closedSeasons, OUT_DIR, TIER, fullSecond } from '../league/tools/site.mjs';
import { closeFiles } from '../league/tools/guild_night.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);

const before = JSON.stringify(ROSTERS), ratedBefore = JSON.stringify(ROSTERS.flatMap(t => [...t.bat, ...t.pit]).map(ratingsOf));
const fresh = siteFiles(ROOT), again = siteFiles(ROOT);
/* #1310 part 7: the site files after the closed seasons `closed` (ascending): the day-1 export, then each season's closeFiles in order,
 * exactly as the last night of each season wrote them. No closed season = the export itself. */
const SITE = 'league/site/';
function closedSite(files, closed) {
  const out = { ...files };
  for (const s of closed) {
    const c = closeFiles(JSON.parse(out['players.json']), s, JSON.parse(out['teams.json']));
    for (const [p, text] of Object.entries(c)) if (p.startsWith(SITE) && Object.hasOwn(out, p.slice(SITE.length))) out[p.slice(SITE.length)] = text;
  }
  return out;
}
const closed = closedSeasons(OUT_DIR), expected = closedSite(fresh, closed);
const how = closed.length ? `stale or hand-edited (expected the day-1 export + closed season ${closed.join(', ')})` : 'stale or hand-edited: run node league/tools/site.mjs --write';
for (const name of Object.keys(fresh)) {
  if (fresh[name] !== again[name]) bad(`${name}: two exports differ (not deterministic)`);
  let disk = null;
  try { disk = readFileSync(path.join(OUT_DIR, name), 'utf8'); } catch { bad(`league/site/${name} is missing: run node league/tools/site.mjs --write`); continue; }
  if (disk !== expected[name]) bad(`league/site/${name} is ${how}`);
}
/* The closed path itself: a closed season 1 changes players.json and teams.json (aged 一軍), leaves games.json alone, still validates,
 * is deterministic, and a disk equal to the plain day-1 export would no longer pass. */
{
  const one = closedSite(fresh, [1]), twice = closedSite(fresh, [1]);
  if (one['players.json'] !== twice['players.json'] || one['teams.json'] !== twice['teams.json']) bad('closed season: two replays differ');
  if (one['players.json'] === fresh['players.json']) bad('closed season 1: players.json unchanged (the close did nothing)');
  if (one['games.json'] !== fresh['games.json']) bad('closed season 1: games.json changed');
  try {
    const f = { teams: JSON.parse(one['teams.json']), players: JSON.parse(one['players.json']), games: JSON.parse(one['games.json']) };
    for (const p of validateSite(f)) bad(`closed season 1: ${p}`);
    const day1 = JSON.parse(fresh['players.json']);
    for (const [id, p] of Object.entries(f.players)) if (p.tier === TIER.FIRST && day1[id] && p.age !== day1[id].age + 1) bad(`closed season 1: 一軍 ${id} age ${p.age}, expected ${day1[id].age + 1}`);
    for (const [id, p] of Object.entries(day1)) if (p.tier !== TIER.FIRST && JSON.stringify(f.players[id]) !== JSON.stringify(p)) bad(`closed season 1: 二軍 / 自由市場 ${id} changed`);
  } catch (e) { bad(`closed season 1: ${e.message}`); }
}
if (JSON.stringify(ROSTERS) !== before || JSON.stringify(ROSTERS.flatMap(t => [...t.bat, ...t.pit]).map(ratingsOf)) !== ratedBefore)
  bad('the export changed a player or a rating (it may only read)');

let files = null;
try { files = Object.fromEntries(Object.entries(fresh).map(([n, t]) => [n.replace('.json', ''), JSON.parse(t)])); } catch (e) { bad(`a file does not parse: ${e.message}`); }
if (files) {
  for (const p of validateSite(files)) bad(`exported files: ${p}`);
  if (files.teams.season !== '0') bad(`season is ${files.teams.season}, expected "0"`);
  if (files.teams.teams.length !== 4) bad(`${files.teams.teams.length} teams, expected 4`);
  const n = ROSTERS.reduce((s, t) => s + t.bat.length + t.pit.length, 0);
  const all = Object.values(files.players), first = all.filter(p => p.tier === TIER.FIRST), farm = all.filter(p => p.tier === TIER.SECOND), per = fullSecond()[files.teams.teams[0].id].length;   /* #748 part 2: a full 二軍 per team */
  /* day-1 snapshot (#565 part 4): the factory league run DAY1_SEASONS turnover seasons ahead, so the roster size per team is what the
   * factory gave (一軍 + 二軍), the 一軍 is (nearly) full, ages are mixed, somebody waits in the call-up queue and the 自由市場 is not empty */
  const size = ROSTERS.length ? ROSTERS[0].bat.length + ROSTERS[0].pit.length + per : 0;
  if (first.length < n - 4 || first.length > n) bad(`day 1: ${first.length} 一軍 players, expected ${n - 4}..${n}`);
  for (const t of files.teams.teams) {
    const mine = all.filter(p => p.team === t.id && (p.tier === TIER.FIRST || p.tier === TIER.SECOND)).length;
    if (mine < size) bad(`team ${t.id}: ${mine} players in 一軍 + 二軍, fewer than the ${size} of a full 一軍 + 二軍`);
  }
  const ages = first.map(p => p.age);
  if (Math.max(...ages) - Math.min(...ages) < 10) bad(`day 1: 一軍 ages ${Math.min(...ages)}..${Math.max(...ages)} are not mixed`);
  if (!all.some(p => p.tier === TIER.SECOND && p.waited > 0)) bad('day 1: the call-up queue is empty');
  if (!all.some(p => p.tier === TIER.FREE)) bad('day 1: nobody is on the 自由市場');
  if (files.teams.teams.some(t => t.roster.length !== all.filter(p => p.team === t.id && p.tier === TIER.FIRST).length)) bad('day 1: a team roster does not list its 一軍');
  for (const p of all) if (p.tier === TIER.FREE && p.team !== null) bad(`day 1: free agent ${p.name} has team ${p.team}`);
  if (new Set(all.map(p => p.name)).size !== all.length) bad('player names repeat in the season-0 site');
}

/* Empty tiers are valid (season 0 today); filled tiers are valid too: a 二軍 player and a free agent. */
const empty = buildSite();
for (const p of validateSite(empty)) bad(`empty-tier case: ${p}`);
if (empty.games.length || empty.teams.teams.some(t => t.record.w || t.record.l)) bad('no games must give empty games and 0-0 records');
const farm = { ...ROSTERS[0].bat[0], id: 'pheasants-f1', name: '測試二軍' }, fa = { ...ROSTERS[1].pit[0], id: 'fa-1', name: '測試自由' };
const filled = buildSite({ second: { pheasants: [farm] }, free: [fa] });
for (const p of validateSite(filled)) bad(`filled-tier case: ${p}`);
if (filled.players['pheasants-f1']?.tier !== TIER.SECOND || filled.players['pheasants-f1']?.team !== 'pheasants') bad('二軍 player: wrong tier or team');
if (filled.players['fa-1']?.tier !== TIER.FREE || filled.players['fa-1']?.team !== null) bad('free agent: wrong tier or team');
if (filled.teams.teams[0].roster.includes('pheasants-f1')) bad('a 二軍 player must not be on the 一軍 roster');

/* The validator must catch the mistakes it exists for. */
if (files) {
  const broken = JSON.parse(JSON.stringify(files));
  broken.teams.teams[0].roster.push('nobody'); broken.players[Object.keys(broken.players)[0]].tier = 4; broken.games.push({ id: 'x', home: 'owls', away: 'mars', score: [1, 0], replay: 'x' });
  const found = validateSite(broken).join('\n');
  for (const m of ['nobody', 'tier 4', 'mars']) if (!found.includes(m)) bad(`validateSite misses a broken file (${m})`);
}

if (problems.length) { console.error(`leaguesite check: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`leaguesite check: OK (${files ? Object.keys(files.players).length : 0} players, ${files ? files.games.length : 0} game(s), season ${files ? files.teams.season : '?'}, closed seasons on disk: ${closed.length ? closed.join(', ') : 'none'})`);
