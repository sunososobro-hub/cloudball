/* One night of scheduled guild games (#809 part 3): the runner on league/guild_night.js. Hand-run, engine only, no network; it never fetches the export.
 *
 *   node league/tools/guild_night.mjs --export <file> --date YYYY-MM-DD --season N --night N [--commit sha] [--out <dir>] [--round N [--beacon hex]] [--plan] [--write]
 *
 * #917 part 6: `--plan` plays the night of league/guild_schedule.js (divisions of 8 by power, round robin + final, 休賽, dormant) instead of the
 * old round robin of every guild; the export's optional `rest` (or `settings.rest`) and `idleDays` per guild feed it, missing = plays / not dormant.
 *
 * #917 part 7: with `--plan` the NPC leave rule (league/npc_leave.js) runs first: an NPC member (`player.npc` + `player.joined`) who has left by
 * this night, judged on the `marks` of the season's night files already under <dir>/guilds/, is not in the lock.
 *
 * #917 part 5 (comment A): a live night runs twice. Before kickoff `--round N` (the drand round at kickoff, league/kickoff_seed.js roundAt) writes
 * the lock alone, plays no game and so cannot leak a seed, score or box line. After kickoff `--round N --beacon <64 hex>` (the beacon of that round,
 * fetched by whoever runs it; this tool still makes no network call) plays the night from that seed and writes everything; it refuses when the lock
 * already under <dir> differs from this run's lock (the lineups changed after they went public). No --round = the old public-seed run (tools, checks).
 *
 * <file> = the JSON of GET /api/guilds/export: one page { guilds, next } or an array of pages (save each page first; the file is the owner's / the
 * nightly run's job). Reads the standings and line shards of the last night from <dir>/guilds/ (default league/site, season must match), plays the
 * night with the engine (rule 10: nothing here edits a score), prints the file list; --write puts the files under <dir>. Never in the ledger or
 * cloudball-league (rule 24). Same export + date + season + night + commit + files read = same bytes (rule 11). Rosters: league/guild_roster.js on
 * each guild's `base` team of league/site/players.json (一軍). A game the engine ends tied is played again by the core (TIE_REPLAYS). */
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { simGame, boxFromStream, TEAMS } from '../../engine/index.js';
import { guildNight, lockFile, splitPublish, GUILD_DIR, LINE_SHARDS } from '../guild_night.js';
import { guildRoster } from '../guild_roster.js';
import { baseFor } from '../guild_base.js';
import { guildPower } from '../guild_power.js';
import { nightPlan } from '../guild_schedule.js';
import { stayingMembers, leaversOf, marksFrom, destinations, movesFrom, avoidFor, seatMoved } from '../npc_leave.js';
import { pitchingFromStream } from './player_stats.mjs';
import { gameAgents } from '../night_play.js';
import { GUILD_SEATS } from '../guild_seats.js';
import { isLastNight } from '../guild_nightly.js';
import { closeFirstTier } from '../season_close.js';
import { SNAPSHOT_MODULE, snapshotModule } from './site.mjs';

export const SITE_DIR = fileURLToPath(new URL('../site/', import.meta.url));
const TEAM_ONE = 1;   /* tier 1 = 一軍 */

/* the export file -> { guilds }: one page or an array of pages (a guild twice, by id, counts once: the first page wins) */
export function readExport(text) {
  const j = JSON.parse(text), pages = Array.isArray(j) ? j : [j], seen = new Set(), guilds = [];
  for (const pg of pages) for (const g of (pg && pg.guilds) || []) if (!seen.has(g.id)) { seen.add(g.id); guilds.push(g); }
  return { guilds };
}

/* what the last night left under <dir>/guilds/: standings.json and the lines shards of `season` */
export function readPrev(dir, season) {
  const prev = {}, st = path.join(dir, 'guilds/standings.json');
  if (existsSync(st)) prev.standings = JSON.parse(readFileSync(st, 'utf8'));
  const ld = path.join(dir, `guilds/lines/${season}`);
  if (existsSync(ld)) {
    prev.lines = {};
    for (const f of readdirSync(ld).sort()) { const m = /^(\d{3})\.json$/.exec(f); if (m && Number(m[1]) < LINE_SHARDS) prev.lines[Number(m[1])] = JSON.parse(readFileSync(path.join(ld, f), 'utf8')); }
  }
  return prev;
}

/* #795 part 4b: gameAgents moved to league/night_play.js (the browser replay shares it); re-exported for the tools and checks */
export { gameAgents };

/* the engine as the core's `play` and `rosterOf`: the two rosters sit at team slots 0 (away) and 1 (home), so two guilds of one base team still differ */
export function makePlay(players) {
  const ids = TEAMS.map(t => t.id), names = new WeakMap(), sets = new WeakMap();
  const rosterOf = (g, seed = '') => {
    const { roster, names: who, agents } = guildRoster(g, baseFor(g, { players, tier: TEAM_ONE, teamIds: ids, seed }));
    names.set(roster, who);
    sets.set(roster, agents);
    return roster;
  };
  const play = (seed, { home, away }) => {
    const rosters = [away, home], sp = rosters.map((r, k) => ((seed >>> (3 + 4 * k)) >>> 0) % Math.max(1, r.pit.filter(p => p.role === 'SP').length));
    const agents = gameAgents(rosters, rosters.map(r => sets.get(r)));
    const stream = simGame(seed, {}, { teams: [0, 1], rosters, starters: sp, ...(agents ? { agents } : {}) }).stream, box = boxFromStream(stream), pit = pitchingFromStream(stream);
    /* only the members' lines count (batting, and pitching of a pitcher member: #804 part 5); the NPCs' do not (nobody follows them, and the shards stay small) */
    const mine = (side, k) => Object.fromEntries(Object.entries(side).filter(([nm]) => names.get(rosters[k]).includes(nm)));
    return { score: box.score.slice(), players: box.players.map(mine), pitchers: pit.map(mine) };
  };
  return { play, rosterOf };
}

/* #917 part 6: the night's plan from the export. power = guildPower(...).all on the guild's base team (一軍); rank = the standings' order of the
 * season (prev.standings.rank), ids it does not know last in the power order the plan already gives. */
export function planFor({ exp, night, prev = {}, players, season }) {   /* #1310 part 6: the season's last night is all finals (nightPlan `last`) */
  const guilds = exp.guilds.map(g => ({
    id: g.id, power: guildPower(g, baseFor(g, { players, tier: TEAM_ONE, teamIds: TEAMS.map(t => t.id), seed: `plan|${night}` })).all,
    rest: g.rest === true || !!(g.settings && g.settings.rest === true), idleDays: Number.isFinite(g.idleDays) ? g.idleDays : undefined,
  }));
  const order = ((prev.standings && prev.standings.rank) || []).map(r => r.id);
  const rank = ids => ids.slice().sort((a, b) => { const x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? Infinity : x) - (y < 0 ? Infinity : y); });
  return nightPlan({ guilds, night, rank, teams: TEAMS.map(t => t.id), ...(Number.isInteger(season) ? { season } : {}), last: isLastNight(night) });   /* #1308: every active guild plays one game */
}

/* #917 part 7: the night files of `season` under <dir>/guilds/ (parsed, night order), the public history the NPC leave rule reads */
export function readNights(dir, season) {
  const gd = path.join(dir, 'guilds');
  if (!existsSync(gd)) return [];
  return readdirSync(gd).filter(f => /^night-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()
    .map(f => JSON.parse(readFileSync(path.join(gd, f), 'utf8'))).filter(j => j && j.season === season).sort((a, b) => a.night - b.night);
}

/* #917 part 7: the export with the NPC members who have left by `night` taken out */
export const withoutLeavers = (exp, nights, night, date) => {
  const left = { ...exp, guilds: exp.guilds.map(g => stayingMembers(nightJoined(g, night, date), nights, night)) };
  return seatMoved(left, movesFrom(nights, night));   /* #978 part 5: leavers of earlier nights sit in their 系統工會 */
};

/* #978 part 2: the export's `player.joined` is a UTC day (days since 1970), the leave rule wants a night index. With the night's `date` (YYYY-MM-DD, one night
 * a day) a member who joined d days before it joined at night `night - d`; before the season's first night = 0. No (valid) date = the guild as it is. */
export const DAY_MS = 86400000;
export const nightJoined = (g, night, date) => {
  const today = Math.floor(Date.parse(date) / DAY_MS);
  if (!Number.isFinite(today)) return g;
  return { ...g, members: (g.members || []).map(m => (m && m.player && m.player.npc === true && Number.isInteger(m.player.joined)
    ? { ...m, player: { ...m.player, joined: Math.max(0, night - (today - m.player.joined)) } } : m)) };
};

/* #978 part 2: where this night's NPC leavers go: a 系統工會 (id `sys-...`) seat that is short after they left (seats = `seats` per guild minus its members),
 * else the 自由市場. -> [{ guild, id, to }] in guild id order; `to` = a 系統工會 id or 'free'. Report only: the run writes no seat (the server applies it). */
export function leaverMoves(exp, nights, night, date, seats = GUILD_SEATS) {
  const guilds = exp.guilds.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(g => nightJoined(g, night, date));
  const left = [];
  for (const g of guilds) {
    const members = (g.members || []).flatMap(m => (m && m.player && m.player.npc === true && Number.isInteger(m.player.joined)
      ? [{ id: m.player.name, name: m.player.name, npc: true, joined: m.player.joined, ovr: m.player.ovr }] : []));
    for (const l of leaversOf({ members, marks: marksFrom(nights, g.id, night) })) if (l.night === night) left.push({ guild: g.id, id: l.id, name: l.name });
  }
  const history = movesFrom(nights, night);
  const gone = new Set(left.map(l => l.guild + '/' + l.id));
  const open = guilds.filter(g => /^sys-/.test(g.id)).map(g => ({ id: g.id, open: Math.max(0, seats - (g.members || []).filter(m => !(m && m.player && gone.has(g.id + '/' + m.player.name))).length) }));
  const to = destinations(left.map(l => ({ ...l, from: l.guild, avoid: avoidFor(history, l.id, night) })), open);
  return left.map((l, i) => ({ guild: l.guild, id: l.id, to: to[i].to }));
}

/* #978 part 5: the night's moves as the night file records them: { guild, id, to, night, player }, `player` = the leaver's export entry so a later night can seat
 * him in the 系統工會 (seatMoved) without asking the server; `exp` = the export the moves were computed on (the plain one, with the leavers still in) */
export function moveRecords(exp, moves, night) {
  const by = new Map(exp.guilds.map(g => [g.id, g]));
  return moves.map(m => {
    const seat = ((by.get(m.guild) || {}).members || []).find(x => x && x.player && x.player.name === m.id);
    const { joined, ...player } = (seat && seat.player) || {};
    return { guild: m.guild, id: m.id, to: m.to, night, ...(seat ? { player } : {}) };
  });
}

/* #917 part 5: the files one run writes. round only = before kickoff (lock alone, `play` never called); round + beacon = after kickoff (all files,
 * `published` = the lock text already public, or null); neither = the old public-seed night. */
/* #1310 part 3: what the season's last night adds to the night files: the 一軍 display league one year on (league/season_close.js closeFirstTier,
 * seeded by the closing season), as league/site/players.json + players_snapshot.js in the text format of league/tools/site.mjs, so the site and the
 * server (functions/lib/agents.js reads the snapshot) see the new season. 二軍 / 自由市場 rows come back byte for byte. */
/* #1310 part 5: with `teams` (league/site/teams.json) the files also carry teams.json, each 一軍 roster with every retired id swapped in place for
 * the rookie closeFirstTier put in his seat (same team, same slot), so teams.json and players.json still agree (site.mjs validateSite). */
export function closeFiles(players, season, teams) {
  const { players: next, retired, rookies } = closeFirstTier(players, { season });
  const text = JSON.stringify(next, null, 2) + '\n';
  const files = { 'league/site/players.json': text, [`league/site/${SNAPSHOT_MODULE}`]: snapshotModule(text) };
  if (!teams) return files;
  const swap = new Map(retired.map((id, k) => [id, rookies[k]]));
  const closed = { ...teams, teams: teams.teams.map(t => ({ ...t, roster: t.roster.map(id => swap.get(id) || id) })) };
  return { ...files, 'league/site/teams.json': JSON.stringify(closed, null, 2) + '\n' };
}

/* `players` (#1310 part 3): the display league the night was played on; with `last` and a full run (not the lock-only run before kickoff) the files
 * also carry closeFiles(players, season, teams) (`teams` = teams.json, #1310 part 5). No `players` = no close of the player data (a rerun of an already closed season passes none). */
export function nightFiles({ round, beacon, published = null, players, teams, ...opts }) {
  if (beacon !== undefined && round === undefined) throw new Error('nightFiles: --beacon needs --round');
  if (round !== undefined && beacon === undefined) { const lf = lockFile({ exp: opts.exp, date: opts.date, commit: opts.commit, round, night: opts.night, plan: opts.plan }); return { [lf.path]: lf.text }; }
  const files = guildNight({ ...opts, ...(round !== undefined ? { round, beacon } : {}) });
  const lockPath = Object.keys(splitPublish(files).before)[0];
  if (published !== null && round !== undefined && files[lockPath] !== published) throw new Error(`nightFiles: ${lockPath} differs from the lock published before kickoff`);
  return opts.last === true && players ? { ...files, ...closeFiles(players, opts.season, teams) } : files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), arg = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  const file = arg('--export'), date = arg('--date'), season = Number(arg('--season')), night = Number(arg('--night'));
  const out = path.resolve(arg('--out') || SITE_DIR);
  const round = arg('--round') === undefined ? undefined : Number(arg('--round')), beacon = arg('--beacon');
  if (!file || !date || !Number.isInteger(season) || !Number.isInteger(night)) { console.error('usage: node league/tools/guild_night.mjs --export <file> --date YYYY-MM-DD --season N --night N [--commit sha] [--out dir] [--round N [--beacon hex]] [--plan] [--write]'); process.exit(2); }
  let commit = arg('--commit');
  if (!commit) { try { commit = execSync('git rev-parse HEAD', { cwd: path.dirname(fileURLToPath(import.meta.url)) }).toString().trim(); } catch (e) { commit = ''; } }
  const players = JSON.parse(readFileSync(path.join(SITE_DIR, 'players.json'), 'utf8'));
  const teams = JSON.parse(readFileSync(path.join(SITE_DIR, 'teams.json'), 'utf8'));
  const { play, rosterOf } = makePlay(players);
  const lockAt = path.join(out, `${GUILD_DIR.replace(/^league\/site\//, '')}/lock-${date}.json`);
  const published = round !== undefined && beacon !== undefined && existsSync(lockAt) ? readFileSync(lockAt, 'utf8') : null;
  const plain = readExport(readFileSync(file, 'utf8')), prev = readPrev(out, season);
  const exp = a.includes('--plan') ? withoutLeavers(plain, readNights(out, season), night, date) : plain;
  const moves = a.includes('--plan') ? leaverMoves(seatMoved(plain, movesFrom(readNights(out, season), night)), readNights(out, season), night, date) : [];
  for (const m of moves) console.log(`leaver ${m.guild} ${m.id} -> ${m.to}`);
  const plan = a.includes('--plan') ? planFor({ exp, night, prev, players, season }) : undefined;
  const files = nightFiles({ exp, date, commit, season, night, prev, plan, moves: moveRecords(plain, moves, night), play, rosterOf, round, beacon, published, last: isLastNight(night),
    /* #1310 part 3: close the 一軍 once; a season whose seasons file is already under <out> was closed by an earlier run */
    players: existsSync(path.join(out, `guilds/seasons/${season}.json`)) ? undefined : players, teams });
  for (const [p, text] of Object.entries(files)) {
    const rel = p.replace(/^league\/site\//, ''), dest = path.join(out, rel);
    if (a.includes('--write')) { mkdirSync(path.dirname(dest), { recursive: true }); writeFileSync(dest, text); }
    console.log(`${a.includes('--write') ? 'wrote' : 'would write'} ${rel} (${text.length} bytes)`);
  }
}
