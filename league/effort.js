/* 汗水 (#1073): playing 友誼賽 / 友誼賽 credits the player's daily growth bonus on the server (league/growth.js `bonusOn` reads it).
 * Pure: no DOM, network or clock; the caller hands in the player, the growth day (whole days since creation) and the UTC+8 day number.
 * Display only (rule 10): nothing here touches a game, a stat or the engine; the game itself is computed in the browser and never sent.
 *
 *   EFFORT_GAMES_FULL            games per UTC+8 day that give a full day's bonus (first guess, named constant)
 *   utc8Day(ms)                  whole days since 1970 on the UTC+8 clock
 *   gamesToday(player, day8)     games counted for him that UTC+8 day (0 on a new day)
 *   creditGame(player, a)        { player, games, first, changed }: one started game. The player gets `games = {d, n}` and
 *                                `bonus[growthDay] = ACTIVE_BONUS * min(1, n / EFFORT_GAMES_FULL)`; at EFFORT_GAMES_FULL nothing changes
 *                                (changed false: the server writes nothing). Cells older than his checkpoint are dropped, so the
 *                                row never grows beyond a few cells. A 系統 filler or a player with no training split is never changed.
 *                                a.lock = { pick: { id, p }, lockedAt, roles } (#1206, 預測 T4): a game that counts also stores the lock
 *                                `{ n, pick, lockedAt, roles }` under `preds[day8]` in the same row (no extra write, #808; pick.game = the
 *                                matchup for the nightly replay, #1208, functions/lib/agents.js cleanGame); days older than
 *                                PRED_KEEP_DAYS are dropped. The credit is unchanged: until the nightly recompute (T6) every predicted game
 *                                pays PRED_VOID (league/predict.js), which is exactly today's 1/EFFORT_GAMES_FULL, so nobody's growth moves.
 *                                A game past the cap stores no lock (later games are just for fun). The pick never reaches the engine (rule 10).
 *                                a.onTeam (#1307 part 2): true = his account holds a guild seat right now (the server reads guild_members); the
 *                                game day gets `teamDays[growthDay] = 1` (league/growth.js teamOn: 覺醒 rolls only on team days). The first
 *                                time a value is given the row gets `teamSince = growthDay`, so earlier days stay team days (old rows, same
 *                                bytes); a free agent's first game starts an empty map, his day stays off-team. Omitted = nothing written.
 *                                Cells older than the checkpoint are dropped, as `bonus`.
 *   leadLock(preds, a)           #1303 part 5: a playerless 領隊's 預測 lock of his guild's 友誼賽 (no player row, no growth credit):
 *                                `preds` = his guild_saves.preds ({ <day8>: [lock] }, same shape as player.preds); a = { day8, pick, lockedAt }.
 *                                { preds, lock, changed }: team picks only (LEAD_PICK: 勝 / 敗 / 總分), at most EFFORT_GAMES_FULL locks a
 *                                UTC+8 day (the same cap as a player's, league/predict.js PRED_GAMES), roles ['leader']; days older than
 *                                PRED_KEEP_DAYS are dropped. A player pick or a day at the cap changes nothing (the server writes nothing).
 *   lockRound(lockedAtMs)        the drand round whose randomness seeds the predicted game: the round after the lock (advisor R4 on #1200)
 *   predSeed(beacon, pid, n)     the game seed (32-bit unsigned) = sha256(beacon | pid | n); no beacon = the game is void, never a client seed */
import { ACTIVE_BONUS } from './training.js';
import { roundAt, sha256Hex, isBeacon } from './kickoff_seed.js';

export const EFFORT_GAMES_FULL = 3;
const DAY_MS = 86400000, UTC8_MS = 8 * 3600000;
export const utc8Day = ms => Math.floor((ms + UTC8_MS) / DAY_MS);
export const gamesToday = (player, day8) => (player && player.games && player.games.d === day8 && Number.isInteger(player.games.n) ? Math.min(EFFORT_GAMES_FULL, Math.max(0, player.games.n)) : 0);
export const PRED_KEEP_DAYS = 2;   /* UTC+8 days of locks kept in the row: today and yesterday, so the nightly export still sees yesterday's */
const SEED_HEX_DIGITS = 8;         /* 32 bits, the engine's seed width (as league/kickoff_seed.js) */
export const lockRound = lockedAtMs => roundAt(Math.ceil(lockedAtMs / 1000)) + 1;
export function predSeed(beacon, pid, n) {
  if (!isBeacon(beacon)) throw new Error('predSeed: beacon must be a drand randomness (64 hex digits)');
  return parseInt(sha256Hex(`${beacon}|${pid}|${n}`).slice(0, SEED_HEX_DIGITS), 16) >>> 0;
}
const round4 = x => Math.round(x * 10000) / 10000;
/* #1303 part 5: the team picks of league/predict.js menu (win / lose / runs-over-<line> / runs-under-<line>); a 領隊 has no batter or starter */
export const LEAD_PICK = /^(win|lose|runs-(over|under)-\d+(\.5)?)$/;
/* the export pid of a playerless 領隊's locks (functions/lib/guild.js predsOf; league/pred_hits.js hitsShard judges them as his guild's 領隊 rows) */
export const LEAD_PREFIX = 'lead:';
export const LEAD_PID = guildId => `${LEAD_PREFIX}${guildId}`;
export function leadLock(preds, { day8, pick, lockedAt }) {
  const kept = {};
  for (const [d, list] of Object.entries(preds || {})) if (Number(d) > day8 - PRED_KEEP_DAYS && Array.isArray(list)) kept[d] = list;
  const today = kept[day8] || [];
  if (!pick || typeof pick.id !== 'string' || !LEAD_PICK.test(pick.id) || today.length >= EFFORT_GAMES_FULL) return { preds, lock: null, changed: false };
  const lock = { n: today.length + 1, pick, lockedAt, roles: ['leader'] };
  kept[day8] = [...today, lock];
  return { preds: kept, lock, changed: true };
}

export function creditGame(player, { growthDay, day8, lock = null, onTeam, realLeader }) {
  if (!player || player.system || !player.train) return { player, games: 0, first: false, changed: false };
  const n = gamesToday(player, day8);
  if (n >= EFFORT_GAMES_FULL) return { player, games: n, first: false, changed: false };
  const keep = player.ckpt ? player.ckpt.day : 0, bonus = {};
  for (const [d, v] of Object.entries(player.bonus || {})) if (Number(d) >= keep && typeof v === 'number') bonus[d] = v;
  bonus[growthDay] = round4(ACTIVE_BONUS * Math.min(1, (n + 1) / EFFORT_GAMES_FULL));
  const out = { ...player, bonus, games: { d: day8, n: n + 1 } };
  if (typeof onTeam === 'boolean') {
    const since = Number.isInteger(player.teamSince) ? player.teamSince : growthDay, days = {};
    for (const [d, v] of Object.entries(player.teamDays || {})) if (Number(d) >= keep && v === 1) days[d] = 1;
    if (onTeam) days[growthDay] = 1;
    out.teamDays = days; out.teamSince = since;
  }
  /* #1307 part 4c: `leadDay` = the last growth day credited while his guild had a real (not NPC) 領隊 (領隊加成 light, team_perks.js leaderOnNow) */
  if (typeof realLeader === 'boolean') { if (onTeam === true && realLeader) out.leadDay = growthDay; else delete out.leadDay; }
  let rec = null;
  if (lock && lock.pick) {
    const preds = {};
    for (const [d, list] of Object.entries(player.preds || {})) if (Number(d) > day8 - PRED_KEEP_DAYS && Array.isArray(list)) preds[d] = list;
    rec = { n: n + 1, pick: lock.pick, lockedAt: lock.lockedAt, roles: lock.roles || [] };
    preds[day8] = [...(preds[day8] || []), rec];
    out.preds = preds;
  }
  return { player: out, games: n + 1, first: n === 0, changed: true, lock: rec };
}
