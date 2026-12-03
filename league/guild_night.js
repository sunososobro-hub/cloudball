/* Scheduled guild games, the pure core (#809 part 1). No imports but season.js and agentset.js, no clock, no randomness, no DOM, no network, no engine:
 * the tool hands in `play` (the engine's simGame + boxFromStream, rule 10) and `rosterOf`. Never official (rule 24): nothing here is
 * the ledger or cloudball-league. Same inputs = same bytes (rule 11). Functions never run any of this (10 ms CPU, #809); a Node run does,
 * then publishes the static files below.
 *
 *   export  = { guilds: [ { id, name, base, members: [ { leader, coach, player } ], settings } ] }   (public data only, no agent ids)
 *     player = { name, kind, ovr, pos, tactics? }: `tactics` = his 經紀人 set (league/agentset.js, #795 part 4b); the lock keeps it in canonical
 *     form (freezeSet) only when it is valid, of his kind and not all-neutral, so a lock without sets is byte for byte the old one
 *   files written by guildNight (path -> text), `<date>` = YYYY-MM-DD, `<season>` = a whole number:
 *     league/site/guilds/lock-<date>.json      the frozen guilds of that night, sorted by id
 *     league/site/guilds/night-<date>.json     that night's games: { date, commit, games: [ { home, away, seed, replays, score, lines } ] }
 *     league/site/guilds/standings.json        guild standings after that night, rank() order; `dates` = { "<night>": date } of the season (#1061 part 6)
 *     league/site/guilds/seasons/<season>.json  only with `last` (#1310 part 1, the season's last night): { season, closed: date, commit, champion, rank },
 *       `champion` = the first guild of the final standings (season.js rank), `rank` = those standings; standings.json then also carries `champion`.
 *       #1310 part 6: with a `plan` whose top division (divisions[0], the strongest by power) plays its final that night, the champion is the winner
 *       of that final (championOf), not the best W-L of the whole table (a lower division's record is made against weaker guilds); the seasons file
 *       then also carries `finals` = [ { home, away, winner } ] of every division final that night, top division first. No plan = the old champion.
 *       Without `last` nothing changes, byte for byte. The next night (season + 1, league/guild_nightly.js nextNight) starts a clean table.
 *     league/site/guilds/lines/<season>/<NNN>.json  one of LINE_SHARDS files: { <player key>: [ [night, ...LINE_COLS], ... ] }; a pitcher's rows are [night, ...PIT_COLS]
 *       (`play` may return `pitchers` next to `players`: per side { <name>: [bf, outs, k, bb, r] }, the engine's own count, rule 10)
 *   A fan adds rows to one shard of one season, never a file: the file count is fixed (Pages limit 20,000 files).
 *
 *   freeze(exp, date, commit)               the lock snapshot (sorted by id; only public fields)
 *   fixtures(ids, night)                    the pairings of a night: circle method over the sorted ids, a bye when the count is odd
 *   shardOf(key)                            0..LINE_SHARDS-1 (FNV-1a of the key)
 *   gamesOf(ids, night, plan?)              the night's games: the plan's (guild_schedule.nightPlan, #917 part 3) or the old round robin; #1308: then the
 *                                           plan's `npcGames` as { home: guild, away: 'cpu:<team>', vs: 'npc' } (lines for the guild only, no W-L)
 *   guildNight({ exp, date, commit, season, night, prev, plan?, moves?, play, rosterOf, beacon?, round?, last? })   the kinds of file above
 *   lockFile({ exp, date, commit, round?, night?, plan? })  { path, text } of the lock alone: the only file public before kickoff (#917 part 3);
 *     with `plan` (and `night`) it also carries `pairs` = [ { home, away } ], the night's games in gamesOf order (#979 part 4): who plays whom is not a seed,
 *     score or box line, and the lock bytes (hashed into every seed) then fix the pairings too, so a browser can replay before the night file exists;
 *     no plan = no key, an old lock stays byte for byte
 *   playGame({ home, away, byGuild, seedOf, play, rosterOf, standinSeed? })   one game with its tie replays -> { seed, replays, r } (#979 part 2, shared with night_replay.js)
 *   splitPublish(files)                     { before, after }: the lock goes out before the games; night, standings and lines only after the last game
 *   #917 part 7: with `plan` the night file also carries `marks` = { <guild id>: npc_leave.markOf } of every locked guild (play / rest / dormant / bye /
 *   off), the public night history the NPC leave rule reads back (npc_leave.marksFrom); no plan = no key, so an old night file stays byte for byte
 *   #978 part 5: `moves` (the night's NPC leaver moves, tools/guild_night.mjs leaverMoves) go into the night file as `moves`, the history the next nights seat
 *   the leavers from (npc_leave.movesFrom / seatMoved) and the rejoin cooldown reads; none or empty = no key (published after the games, so no leak).
 *
 * #917 part 3 (comment A): with `beacon` (the drand randomness of `round`, the round at kickoff, league/kickoff_seed.js) a game seed is
 * kickoffSeed(beacon, sha256 of the lock bytes, commit, home, away, replay), unknown to anyone before kickoff; the lock then carries `round`
 * (public before the game) and not the beacon. Without `beacon` the old public seed fnv(date|home|away) is kept for the existing tools and
 * checks; no guild night goes live on it. */
import * as S from './season.js';
import { TEAMS } from './teams.js';
import { validateSet, freezeSet, isNeutral } from './agentset.js';
import { kickoffSeed, lockHash, isBeacon } from './kickoff_seed.js';
import { markOf } from './npc_leave.js';

export const LINE_SHARDS = 256;
export const TIE_REPLAYS = 8;
export const LINE_COLS = ['pa', 'ab', 'h', 'd', 't', 'hr', 'bb', 'hbp', 'sf'];
export const PIT_COLS = ['bf', 'outs', 'k', 'bb', 'r'];   /* #804 part 5: a pitcher's row (league/player_stats.js PCOLS without season, day) */
export const GUILD_DIR = 'league/site/guilds';

const fnv = s => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
export const shardOf = key => fnv(key) % LINE_SHARDS;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const sortKeys = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));

/* #795 part 4b: the member's 經紀人 set as the lock keeps it ({} = none: missing, invalid, another kind, or all-neutral) */
const tacticsOf = p => {
  const t = p.tactics;
  if (!t || typeof t !== 'object' || t.kind !== p.kind || validateSet(t).length || isNeutral(t)) return {};
  return { tactics: freezeSet(t) };
};

/* #918 part 10: the guild's saved starter (rotation slot 0..SP_SLOTS-1) rides in the lock so another guild's 友誼賽 can use it; no valid `sp` = no key (an old lock stays byte for byte) */
const SP_SLOTS = 5;
const BAT_SLOTS = 9;
const spOf = g => (Number.isInteger(g.sp) && g.sp >= 0 && g.sp < SP_SLOTS ? { sp: g.sp } : {});
/* #918 part 11: the saved batting order rides in the lock too (nine spots, each once); not valid or not saved = no key */
const boOf = g => (Array.isArray(g.bo) && g.bo.length === BAT_SLOTS && new Set(g.bo).size === BAT_SLOTS && g.bo.every(x => Number.isInteger(x) && x >= 0 && x < BAT_SLOTS) ? { bo: g.bo.slice() } : {});

export function freeze(exp, date, commit) {
  const guilds = (exp && Array.isArray(exp.guilds) ? exp.guilds : []).map(g => ({
    id: g.id, name: g.name, base: g.base, settings: g.settings === undefined ? null : g.settings, ...spOf(g), ...boOf(g),
    members: (g.members || []).map(m => ({ leader: !!m.leader, coach: !!m.coach, player: m.player ? { name: m.player.name, kind: m.player.kind, ovr: m.player.ovr, pos: m.player.pos ?? null, ...tacticsOf(m.player) } : null })),
  })).sort(byId);
  return { date, commit, guilds };
}

export function fixtures(ids, night) {
  const a = ids.slice().sort();
  if (a.length < 2) return [];
  if (a.length % 2) a.push(null);
  const n = a.length, round = night % (n - 1), [fixed, ...rest] = a, ring = [fixed, ...rest.slice(round).concat(rest.slice(0, round))], out = [];
  for (let i = 0; i < n / 2; i++) {
    const x = ring[i], y = ring[n - 1 - i];
    if (x === null || y === null) continue;
    out.push((round + Math.floor(night / (n - 1))) % 2 ? { home: y, away: x } : { home: x, away: y });   /* sides swap each round and each full cycle */
  }
  return out;
}

/* #917 part 3: the games of a night. `plan` = a guild_schedule.nightPlan result (divisions, finals, 休賽, dormant); none = the old round robin of every guild.
 * A plan game of an unknown guild or of a guild against itself is dropped; order = division order, so same plan = same bytes. */
export function gamesOf(ids, night, plan) {
  if (!plan) return fixtures(ids, night);
  const known = new Set(ids);
  const games = (plan.divisions || []).flatMap(d => d.games).filter(g => g && g.home !== g.away && known.has(g.home) && known.has(g.away));
  /* #1308 part 1: then the games against a computer team (the guild at home), in the plan's order */
  for (const g of plan.npcGames || []) if (g && known.has(g.guild) && typeof g.team === 'string' && g.team) games.push({ home: g.guild, away: CPU_PREFIX + g.team, vs: 'npc' });
  return games;
}

/* #1308 part 1: a computer team side = a pseudo guild with that league team as base and no members (its 一軍 NPC roster, guild_base.baseFor;
 * nobody's lines count). Never in the lock's guilds: its id `cpu:<team>` in a pair is enough to rebuild it, in the tool and in the browser. */
export const CPU_PREFIX = 'cpu:';
export const isCpu = id => typeof id === 'string' && id.startsWith(CPU_PREFIX) && id.length > CPU_PREFIX.length;
/* #1308 part 2b: what a page shows for a side: the lock's guild name, a computer team as its league name + CPU_MARK (never `cpu:<id>`), else the id */
export const CPU_MARK = '🖥';
export const sideName = (names, id) => {
  if (names && typeof names[id] === 'string' && names[id]) return names[id];
  if (!isCpu(id)) return id;
  const t = TEAMS.find(x => x.id === id.slice(CPU_PREFIX.length));
  return `${t ? t.name : id.slice(CPU_PREFIX.length)} ${CPU_MARK}`;
};
export const cpuGuild = id => ({ id, name: id.slice(CPU_PREFIX.length), base: id.slice(CPU_PREFIX.length), settings: null, members: [] });
export const withCpu = (byGuild, games) => {
  const out = { ...byGuild };
  for (const g of games) for (const id of [g.home, g.away]) if (!out[id] && isCpu(id)) out[id] = cpuGuild(id);
  return out;
};
const pairOf = ({ home, away, vs }) => (vs === 'npc' ? { home, away, vs } : { home, away });

const lockText = lock => JSON.stringify(lock) + '\n';
const withRound = (lock, round) => (round === undefined ? lock : { ...lock, round });

export function lockFile({ exp, date, commit, round, night, plan }) {
  if (round !== undefined && !(Number.isInteger(round) && round > 0)) throw new Error('lockFile: round must be a whole number > 0');
  const lock = withRound(freeze(exp, date, commit), round);
  if (plan !== undefined) {
    if (!Number.isInteger(night) || night < 0) throw new Error('lockFile: a plan needs the night as a whole number');
    lock.pairs = gamesOf(lock.guilds.map(g => g.id), night, plan).map(pairOf);
  }
  return { path: `${GUILD_DIR}/lock-${date}.json`, text: lockText(lock) };
}

export function splitPublish(files) {
  const before = {}, after = {};
  for (const [p, t] of Object.entries(files)) (/\/lock-\d{4}-\d{2}-\d{2}\.json$/.test(p) ? before : after)[p] = t;
  return { before, after };
}

/* #979 part 2: one game of a night, tie replays included; guildNight and the browser replay (league/night_replay.js) both call it, so the
 * same lock + beacon give the same seed, replays and score. `seedOf(home, away, n)` = the seed of replay n. -> { seed, replays, r } */
export function playGame({ home, away, byGuild, seedOf, play, rosterOf, standinSeed = '' }) {
  for (let n = 0; n <= TIE_REPLAYS; n++) {
    const seed = seedOf(home, away, n);
    const r = play(seed, { home: rosterOf(byGuild[home], standinSeed), away: rosterOf(byGuild[away], standinSeed), teams: [byGuild[away], byGuild[home]] });
    if (r.score[0] !== r.score[1]) return { seed, replays: n, r };
  }
  throw new Error(`guildNight: ${away} v ${home} still tied after ${TIE_REPLAYS} replays`);
}

/* #1310 part 6: the champion of a closing night. `games` = guildNight's played games; the top division's final winner when there is one, else rank[0]. */
export function finalsOf(plan, games) {
  return ((plan && plan.divisions) || []).filter(d => d.kind === 'final' && d.games.length).flatMap(d => {
    const f = d.games[0], g = games.find(x => x.vs !== 'npc' && x.home === f.home && x.away === f.away);
    return g ? [{ home: g.home, away: g.away, winner: g.score[1] > g.score[0] ? g.home : g.away }] : [];
  });
}
export function championOf(plan, games, rank) {
  const top = plan && plan.divisions && plan.divisions[0];
  const f = top && top.kind === 'final' ? finalsOf({ divisions: [top] }, games)[0] : null;
  return f ? f.winner : (rank.length ? rank[0].id : null);
}

export function guildNight({ exp, date, commit, season, night, prev = {}, plan, moves, play, rosterOf, beacon, round, last = false }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('guildNight: date must be YYYY-MM-DD');
  if (!Number.isInteger(season) || !Number.isInteger(night) || night < 0) throw new Error('guildNight: season and night must be whole numbers');
  if (beacon !== undefined && (!isBeacon(beacon) || round === undefined)) throw new Error('guildNight: beacon must be 64 hex digits and come with its round');
  const lf = lockFile({ exp, date, commit, round, night, plan }), lh = beacon === undefined ? null : lockHash(lf.text);
  const seedOf = (home, away, n) => (lh ? kickoffSeed({ beacon, lockHash: lh, commit, home, away, replay: n }) : (fnv(`${date}|${home}|${away}`) + n * 7919) >>> 0);
  const lock = freeze(exp, date, commit), ids = lock.guilds.map(g => g.id), plays = gamesOf(ids, night, plan), byGuild = withCpu(Object.fromEntries(lock.guilds.map(g => [g.id, g])), plays);
  const table = prev.standings && prev.standings.season === season
    ? { teams: structuredClone(prev.standings.teams), order: ids.slice(), games: structuredClone(prev.standings.games || []) }
    : S.newStandings(ids);
  for (const id of ids) table.teams[id] = table.teams[id] || { w: 0, l: 0, rf: 0, ra: 0 };
  table.order = ids.slice();
  const games = [], shards = {};
  const shardRows = i => shards[i] || (shards[i] = structuredClone((prev.lines && prev.lines[i]) || {}));
  for (const { home, away, vs } of plays) {
    const done = playGame({ home, away, byGuild, seedOf, play, rosterOf, standinSeed: lh || `${date}` }), { r } = done, lines = {};
    [away, home].forEach((gid, k) => {
      if (isCpu(gid)) return;   /* #1308: a computer team keeps no lines */
      for (const [name, v] of Object.entries((r.pitchers && r.pitchers[k]) || {})) {
        const key = `${gid}:${name}`, row = PIT_COLS.map((c, i) => v[i] | 0), sh = shardRows(shardOf(key));
        lines[key] = row;
        (sh[key] = sh[key] || []).push([night, ...row]);
      }
      for (const [name, b] of Object.entries(r.players[k] || {})) {
        const key = `${gid}:${name}`, row = LINE_COLS.map(c => b[c] | 0);
        lines[key] = row;
        const sh = shardRows(shardOf(key));
        (sh[key] = sh[key] || []).push([night, ...row]);
      }
    });
    if (vs !== 'npc') S.applyResult(table, { home, away, homeRuns: r.score[1], awayRuns: r.score[0] });   /* #1308: a computer game is not in the W-L */
    games.push({ home, away, ...(vs === 'npc' ? { vs } : {}), seed: done.seed, replays: done.replays, score: r.score.slice(), lines: sortKeys(lines) });
  }
  const files = {};
  const put = (path, v) => { files[path] = JSON.stringify(v) + '\n'; };
  files[lf.path] = lf.text;
  const marks = plan ? { marks: Object.fromEntries(ids.map(id => [id, markOf(plan, id)])) } : {};
  put(`${GUILD_DIR}/night-${date}.json`, { date, commit, season, night, ...(lh ? { round, beacon, lockHash: lh } : {}), games, ...marks, ...(Array.isArray(moves) && moves.length ? { moves } : {}) });
  /* #1061 part 6: `dates` = { "<night>": date } of every night of this season so far, so a reader maps a shard row's night to its date with this one file */
  const dates = { ...(prev.standings && prev.standings.season === season && prev.standings.dates && typeof prev.standings.dates === 'object' ? prev.standings.dates : {}), [night]: date };
  const rank = S.rank(table).map(id => ({ id, ...table.teams[id] })), champ = championOf(plan, games, rank), champion = last && champ !== null ? { champion: champ } : {};
  put(`${GUILD_DIR}/standings.json`, { season, night, date, commit, rank, teams: table.teams, games: table.games, dates, ...champion });
  const finals = plan ? { finals: finalsOf(plan, games) } : {};   /* #1310 part 6: no plan = no key, the old seasons file byte for byte */
  if (last === true) put(`${GUILD_DIR}/seasons/${season}.json`, { season, closed: date, commit, champion: champ, rank, ...finals });
  for (const i of Object.keys(shards).sort((a, b) => a - b)) put(`${GUILD_DIR}/lines/${season}/${String(i).padStart(3, '0')}.json`, sortKeys(shards[i]));
  return files;
}
