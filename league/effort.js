/* 汗水 (#1073): playing 練習賽 / 開打 credits the player's daily growth bonus on the server (league/growth.js `bonusOn` reads it).
 * Pure: no DOM, network or clock; the caller hands in the player, the growth day (whole days since creation) and the UTC+8 day number.
 * Display only (rule 10): nothing here touches a game, a stat or the engine; the game itself is computed in the browser and never sent.
 *
 *   EFFORT_GAMES_FULL            games per UTC+8 day that give a full day's bonus (first guess, named constant)
 *   utc8Day(ms)                  whole days since 1970 on the UTC+8 clock
 *   gamesToday(player, day8)     games counted for him that UTC+8 day (0 on a new day)
 *   creditGame(player, a)        { player, games, first, changed }: one started game. The player gets `games = {d, n}` and
 *                                `bonus[growthDay] = ACTIVE_BONUS * min(1, n / EFFORT_GAMES_FULL)`; at EFFORT_GAMES_FULL nothing changes
 *                                (changed false: the server writes nothing). Cells older than his checkpoint are dropped, so the
 *                                row never grows beyond a few cells. A 系統 filler or a player with no training split is never changed. */
import { ACTIVE_BONUS } from './training.js';

export const EFFORT_GAMES_FULL = 3;
const DAY_MS = 86400000, UTC8_MS = 8 * 3600000;
export const utc8Day = ms => Math.floor((ms + UTC8_MS) / DAY_MS);
export const gamesToday = (player, day8) => (player && player.games && player.games.d === day8 && Number.isInteger(player.games.n) ? Math.min(EFFORT_GAMES_FULL, Math.max(0, player.games.n)) : 0);
const round4 = x => Math.round(x * 10000) / 10000;

export function creditGame(player, { growthDay, day8 }) {
  if (!player || player.system || !player.train) return { player, games: 0, first: false, changed: false };
  const n = gamesToday(player, day8);
  if (n >= EFFORT_GAMES_FULL) return { player, games: n, first: false, changed: false };
  const keep = player.ckpt ? player.ckpt.day : 0, bonus = {};
  for (const [d, v] of Object.entries(player.bonus || {})) if (Number(d) >= keep && typeof v === 'number') bonus[d] = v;
  bonus[growthDay] = round4(ACTIVE_BONUS * Math.min(1, (n + 1) / EFFORT_GAMES_FULL));
  return { player: { ...player, bonus, games: { d: day8, n: n + 1 } }, games: n + 1, first: n === 0, changed: true };
}
