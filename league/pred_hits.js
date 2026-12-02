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
 *                             { date, commit, players: { pid: [{ n, p, hit } | { n, void: true }] },
 *                               guilds: { guildId: { played: [pid], leader: [{ pid, n, p }], coach: [{ pid, n, p }] } } }
 *                             `played` = members with a counted game that day (team draws need it, #1210); role lists hold verified hits only. */
import { PRED_GAMES } from './predict.js';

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
    const p = e.pick && typeof e.pick.p === 'number' ? e.pick.p : null;
    const hit = p === null || !e.outcome ? null : pickHit(e.pick.id, e.outcome, e.slot);
    (players[e.pid] ||= []).push(hit === null ? { n: e.n, void: true } : { n: e.n, p, hit });
    if (e.guildId == null) continue;
    const g = guild(String(e.guildId));
    g.played.add(e.pid);
    if (hit === true) for (const r of paidRoles(e.roles)) g[r].push({ pid: e.pid, n: e.n, p });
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
