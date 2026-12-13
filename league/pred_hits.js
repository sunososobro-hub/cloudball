/* 預測 verify + the hits shard (#1208, T6a; design #1200 section 5, #1210). Pure: no DOM, network, clock or randomness; the nightly job
 * replays each predicted game with the engine (same lock + engine commit + drand seed = same game, rule 11) and hands the results in.
 * Display only (rule 10): a pick is never an engine input and nothing here alters a game or a stat; it only says which locked picks hit.
 * The fold of the shard into the player (own 大覺醒, team draws, reshape) is #1232 (T6b); hits live in league/site/preds/, never in
 * cloudball-league (rule 24).
 *
 *   gameOutcome(g)            what a pick can be judged on, from one engine game (simGame result) with the predicting side at index 0
 *                             (as league/odds.js computeOdds): { score: [mine, theirs], bat: [9 x { h, tb, hr }] by batting slot,
 *                             sp: { k, r } of his starter or null }. Counts exactly as computeOdds, so a pick's hit rate over the odds
 *                             seeds is its p (tests/pred_hits.check.mjs).
 *   pickHit(id, out, slot)    true / false for a pick id of league/predict.js menu() on that outcome; null when it cannot be judged
 *                             (unknown id, a batter pick without his slot 1..9, a starter pick without a starter line): such a game is void.
 *   paidRoles(roles)          the roles a lock's hit pays (lock roles are 'leader' / 'coach', read by the server at lock time, #1206):
 *                             a holder of both is paid as 領隊 only (#1210 decision (b), as league/predict.js payouts).
 *   hitsShard(date, commit, entries)  the shard league/site/preds/hits-<date>.json. entries: one per locked game,
 *                             { pid, guildId, n, pick: { id, p }, roles, slot, outcome } (outcome null = could not be recomputed -> void,
 *                             never floor-only). Only games n <= PRED_GAMES count. Result, sorted so the same input gives the same bytes:
 *                             { date, commit, players: { pid: [{ n, p, hit, id } | { n, void: true }] },   id = the pick id (#1232 reshape),
 *                               guilds: { guildId: { played: [pid], leader: [{ pid, n, p }], coach: [{ pid, n, p }] } } }
 *                             `played` = members with a counted game that day (team draws need it, #1210); role lists hold verified hits only.
 *                             #1303 part 5: pid LEAD_PID(guildId) = a playerless 領隊's lock (functions/lib/guild.js predsOf). Judged as a
 *                             'leader' row of that guild whatever roles it carries; never in `played` (he has no player, so no seat and no
 *                             draw); only team picks (league/effort.js LEAD_PICK). A lead pid of another guild, no guild or another pick: void.
 *   isLeadPid(pid)            true for such a pid.
 *   locksOf(pages, day8)      #1208 part 3: the locks of UTC+8 day day8 in the export pages (page-level `preds`, functions/lib/guild.js predsOf),
 *                             one per (pid, n), first wins: [{ pid, guildId, n, pick, lockedAt, roles, round }], round = the drand round
 *                             that seeds the game (league/effort.js lockRound), sorted by pid, n.
 *   replayLock(lock, a)       the hitsShard entry of one lock. a = { engine, commit, beacon (drand randomness of lock.round or null),
 *                             matchup ({ rosters, starters } rebuilt from the export, or null), sims? }. The game is void (outcome null)
 *                             when it cannot be rebuilt as locked: no pick.game, another guild or engine commit, no beacon, no matchup,
 *                             a lineup whose hash is not the locked one, or a pick the nightly odds table does not offer. Otherwise
 *                             p = the nightly computeOdds table for that pick (never the browser's number) and outcome = gameOutcome of
 *                             the engine game seeded predSeed(beacon, pid, n), his side at index 0 as in the odds.
 *                             #1299 b1: the lock's 友誼賽 choice (league/friendly_choice.js lockChoice: band / ap) is applied to the matchup
 *                             first (applyChoice with his seat slot / sp); the hash, the odds table, the game and the judged slot (playSlot)
 *                             are those of the applied matchup. A choice he could not make voids the game. No choice = as before. */
import { PRED_GAMES, menu } from './predict.js';
import { computeOdds, lineupHash, ratingsHash } from './odds.js';
import { lockRound, predSeed, LEAD_PREFIX, LEAD_PID, LEAD_PICK } from './effort.js';
import { isBeacon } from './kickoff_seed.js';
import { applyChoice, cleanChoice, lockChoice, playSlot, startsGame } from './friendly_choice.js';

const MINE = 0;
const HIT_BASES = { single: 1, infield_single: 1, bunt_single: 1, double: 2, triple: 3, home_run: 4 };   /* as league/odds.js */
const TB_LINE = 2;   /* 壘打數 ≥ 2 */
export const LOCK_ROLES = Object.freeze(['leader', 'coach']);

export function gameOutcome(g) {
  if (!g || !g.final || !Array.isArray(g.final.sc)) throw new Error('gameOutcome: not an engine game');
  const bat = Array.from({ length: 9 }, () => ({ h: 0, tb: 0, hr: 0 }));
  for (const x of g.stream || []) {
    if (x.type !== 'pa_end' || x.team !== MINE || !(x.lineup >= 0 && x.lineup < 9)) continue;
    const b = HIT_BASES[x.result];
    if (b) { bat[x.lineup].h = 1; bat[x.lineup].tb += b; if (x.result === 'home_run') bat[x.lineup].hr = 1; }
  }
  const me = g.pst && g.pst[MINE] && g.pst[MINE][0];   /* index 0 = the starter */
  return { score: [g.final.sc[MINE], g.final.sc[1 - MINE]], bat, sp: me ? { k: me.k, r: me.r } : null };
}

const LINE = /^(runs-over|runs-under|k-over|ra-max)-(\d+(?:\.\d+)?)$/;
export function pickHit(id, out, slot = null) {
  if (!out || typeof id !== 'string') return null;
  const [mine, theirs] = out.score;
  if (id === 'win') return mine > theirs;
  if (id === 'lose') return mine < theirs;   /* p of 'lose' is 1 - p(win): a tie is not a win, so it is a hit for 敗 */
  const b = Number.isInteger(slot) && slot >= 1 && slot <= 9 ? out.bat[slot - 1] : null;
  if (id === 'hit' || id === 'no-hit' || id === 'tb2' || id === 'hr') {
    if (!b) return null;
    return id === 'hit' ? b.h === 1 : id === 'no-hit' ? b.h === 0 : id === 'tb2' ? b.tb >= TB_LINE : b.hr === 1;
  }
  const m = LINE.exec(id);
  if (!m) return null;
  const l = Number(m[2]), total = mine + theirs;
  if (m[1] === 'runs-over') return total > l;
  if (m[1] === 'runs-under') return !(total > l);   /* menu: p(under) = 1 - p(over) */
  if (!out.sp) return null;
  return m[1] === 'k-over' ? out.sp.k > l : out.sp.r <= l;
}

export const isLeadPid = pid => typeof pid === 'string' && pid.startsWith(LEAD_PREFIX);
const LEAD_ROLES = Object.freeze(['leader']);
export const paidRoles = roles => {
  const held = new Set((roles || []).filter(r => LOCK_ROLES.includes(r)));
  return held.has('leader') ? ['leader'] : [...held];
};

const byPidN = (a, b) => (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : a.n - b.n);
export function hitsShard(date, commit, entries) {
  const players = {}, guilds = {};
  const guild = id => (guilds[id] ||= { played: new Set(), leader: [], coach: [] }), seen = new Set();
  for (const e of entries || []) {
    if (!e || typeof e.pid !== 'string' || !Number.isInteger(e.n) || e.n < 1 || e.n > PRED_GAMES || seen.has(`${e.pid}|${e.n}`)) continue;
    seen.add(`${e.pid}|${e.n}`);   /* one record per game n: the first wins */
    const lead = isLeadPid(e.pid);
    const leadOk = !lead || (e.guildId != null && e.pid === LEAD_PID(e.guildId) && e.pick && typeof e.pick.id === 'string' && LEAD_PICK.test(e.pick.id));
    const p = e.pick && typeof e.pick.p === 'number' ? e.pick.p : null;
    const hit = !leadOk || p === null || !e.outcome ? null : pickHit(e.pick.id, e.outcome, e.slot);
    (players[e.pid] ||= []).push(hit === null ? { n: e.n, void: true } : { n: e.n, p, hit, id: e.pick.id });   /* id: the fold's reshape key (#1232) */
    if (e.guildId == null || !leadOk) continue;
    const g = guild(String(e.guildId));
    if (!lead) g.played.add(e.pid);
    if (hit === true) for (const r of lead ? LEAD_ROLES : paidRoles(e.roles)) g[r].push({ pid: e.pid, n: e.n, p });
  }
  const outPlayers = {};
  for (const pid of Object.keys(players).sort()) outPlayers[pid] = players[pid].sort((a, b) => a.n - b.n);
  const outGuilds = {};
  for (const id of Object.keys(guilds).sort()) {
    const g = guilds[id];
    outGuilds[id] = { played: [...g.played].sort(), leader: g.leader.sort(byPidN), coach: g.coach.sort(byPidN) };
  }
  return { date, commit, players: outPlayers, guilds: outGuilds };
}

export function locksOf(pages, day8) {
  const out = [], seen = new Set();
  for (const pg of Array.isArray(pages) ? pages : [pages]) for (const x of (pg && pg.preds) || []) {
    if (!x || x.d !== day8 || typeof x.pid !== 'string' || !Number.isInteger(x.n) || !Number.isFinite(x.lockedAt) || seen.has(`${x.pid}|${x.n}`)) continue;
    seen.add(`${x.pid}|${x.n}`);
    out.push({ pid: x.pid, guildId: x.guild == null ? null : String(x.guild), n: x.n, pick: x.pick, lockedAt: x.lockedAt, roles: x.roles || [], round: lockRound(x.lockedAt) });
  }
  return out.sort(byPidN);
}

export function replayLock(lock, { engine, commit, beacon, matchup, sims } = {}) {
  const g = lock.pick && lock.pick.game, seat = g && Number.isInteger(g.slot) ? g.slot : null;
  const who = { slot: seat, isSP: !!g && g.sp === true }, choice = lockChoice(g), plain = !g || (g.band == null && g.ap == null);
  const slot = plain ? seat : playSlot(who, choice);
  const entry = (p, outcome) => ({ pid: lock.pid, guildId: lock.guildId, n: lock.n, pick: { id: lock.pick && lock.pick.id, p }, roles: lock.roles, slot, outcome });
  if (!g || g.guild !== lock.guildId || g.commit !== commit || !isBeacon(beacon) || !matchup || !matchup.rosters) return entry(null, null);
  if (!plain && !cleanChoice(choice, who)) return entry(null, null);
  const m = plain ? { rosters: matchup.rosters, starters: matchup.starters, agents: null } : applyChoice(matchup, who, choice);
  if (lineupHash(m.rosters[MINE]) !== g.hash) return entry(null, null);
  if (g.ovr !== undefined && ratingsHash(m.rosters[MINE]) !== g.ovr) return entry(null, null);   /* #1654: his roster's abilities moved since the game: void, never another game */
  const ag = m.agents ? { agents: m.agents } : {};
  const odds = computeOdds({ engine, rosters: m.rosters, starters: m.starters, date: g.date, guildId: g.guild, oppId: g.opp, ...ag, ...(sims ? { sims } : {}) });
  const offered = menu(odds, slot, plain ? g.sp === true : startsGame(who, choice))   /* 後援: he does not start, no starter pick */.find(x => x.id === lock.pick.id);
  if (!offered) return entry(null, null);
  const game = engine.simGame(predSeed(beacon, lock.pid, lock.n), {}, { teams: [0, 1], starters: m.starters, rosters: m.rosters, ...ag });
  return entry(offered.p, gameOutcome(game));
}
