/* Lazy daily growth of created players (#564). Pure: no DOM, network, clock or unseeded randomness; the caller says how many
 * whole days have passed. The server (functions/lib/agents.js) runs it on read: no cron, no worker (rules 19-20).
 * The model is league/training.js `trainDay`; this file only seeds it and keeps a checkpoint. Display only (rule 10): nothing
 * here touches ROSTERS, a game or the engine.
 *
 *   dayRng(id, day)                 the RNG of one training day: seeded from the player id and the day number, so day N of a player
 *                                   is the same numbers whether it is replayed from creation or from a checkpoint.
 *   bonusOn(player, day)            the plain bonus number a mini-game gave on that day: player.bonus = { "<day>": n }; none = 0 (hands-off).
 *   expOn(player, day)              #1061: the 比賽經驗 bonus of that day: player.exp = { "<day>": n }; adds growth, never 汗水 (effort or 覺醒 rolls).
 *   growTo(player, ratings, days, ckpt)  the training state after `days` whole days. ratings = his CREATION ratings (never overwritten);
 *                                   ckpt = { day, abil, effort, pot, wins } of an earlier run (floats, exact), or null. Stops at RETIRE_AGE.
 *   viewOf(player, ratings, state)  { player, ratings } with the grown whole numbers (ratings keys, ovr, pitches, age); pot stays hidden (#1092: the grown potential lives in the checkpoint only).
 *   rollGame(e0, e1, k, day, played)  #1299 part d1: { day, n } = the counted game that crossed 覺醒 roll k (stored on each roll as `game`).
 *   checkpointOf(state)             { day, abil, effort, pot, wins } to store beside the player (+ `skipped` once a 覺醒 crossing was skipped).
 *   teamOn(player, day)             #1307: was he on a team (a guild) that day? player.teamDays = { "<day>": 1 } is written by the server
 *                                   (league/effort.js creditGame onTeam; not `team`, which holds the 二軍 team id); a row without `teamDays` or
 *                                   `teamSince` = always (old rows, same bytes); from `teamSince` on a day without a cell = no. */
import { mulberry32 } from '../engine/rng.js';
import { EFFORT_GAMES_FULL } from './effort.js';
import { trainDay, overallOf, ageOn, liftOf, KEYS, ACTIVE_BONUS, ROLL_EVERY } from './training.js';
import { RETIRE_AGE } from './callup.js';

export const CKPT_EVERY = 30;           /* days between written checkpoints (the replay from one is at most this long) */
const hashSeed = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
export const dayRng = (id, day) => mulberry32(hashSeed(`${id}#${day}`));
export const bonusOn = (player, day) => { const b = player.bonus && player.bonus[day]; return typeof b === 'number' && b > 0 ? b : 0; };
/* #1203: the day's 汗水 share from the games counted that day (player.played = { "<day>": n }); none recorded = undefined, trainDay then derives it from the bonus (today's flat bonus: same result) */
/* #1061 part 4: 比賽經驗 of a day (league/experience.js withExperience: player.exp = { "<day>": n }), kept apart from the mini-game bonus */
export const expOn = (player, day) => { const x = player.exp && player.exp[day]; return typeof x === 'number' && x > 0 ? x : 0; };
export const teamOn = (player, day) => {
  if (!player.teamDays || typeof player.teamDays !== 'object' || !Number.isInteger(player.teamSince)) return true;
  return day < player.teamSince || player.teamDays[day] === 1;
};
export const effortOn = (player, day) => { const n = player.played && player.played[day]; return Number.isInteger(n) && n >= 0 ? Math.min(1, n / EFFORT_GAMES_FULL) : undefined; };

/* #1299 part d1: the game a 覺醒 roll belongs to = { day, n }: his growth day (whole days since creation, the server's
 * `growthDay`) and the n-th counted game of that day, the one whose 汗水 share crossed k * ROLL_EVERY. Each counted game adds an
 * equal share of the day's effort (league/effort.js creditGame); the day's game count is `played[day]` when recorded, else the
 * effort in whole games. Display only (the reveal opens that game's clip); the roll itself, its k and its odds are unchanged. */
const ROLL_EPS = 1e-9;   /* float slack: a share of 1/3 summed three times must still reach the multiple */
export function rollGame(e0, e1, k, day, played) {
  const games = Number.isInteger(played) && played > 0 ? Math.min(EFFORT_GAMES_FULL, played) : Math.max(1, Math.round((e1 - e0) * EFFORT_GAMES_FULL));
  const at = k * ROLL_EVERY, per = (e1 - e0) / games;
  let n = 1;
  while (n < games && e0 + per * n < at - ROLL_EPS) n++;
  return { day, n };
}
export function growTo(player, ratings, days, ckpt = null) {
  const pit = !!player.role, keys = Object.keys(player.train);
  const abil = ckpt ? { ...ckpt.abil } : Object.fromEntries(keys.map(k => [k, k in ratings ? ratings[k] : player.pitches[k]]));
  const s = { pit, age0: player.age, day: ckpt ? ckpt.day : 0, pot: ckpt && ckpt.pot !== undefined ? ckpt.pot : ratings.pot, split: player.train, abil, effort: ckpt && ckpt.effort || 0, wins: ckpt && ckpt.wins || 0, rolls: ckpt && ckpt.rolls ? ckpt.rolls.map(x => ({ ...x })) : [] };
  if (ckpt && ckpt.skipped) s.skipped = ckpt.skipped;
  if (player.rollSeed !== undefined) s.rollSeed = player.rollSeed;   /* #1092: only a created player has the secret; without it no rolls */
  while (s.day < days && ageOn(s) < RETIRE_AGE) {
    /* #1061 part 4: 比賽經驗 adds growth only; the day's 汗水 still comes from the mini-game bonus (or played), never from guild games */
    const b = bonusOn(player, s.day), x = expOn(player, s.day), e = effortOn(player, s.day), e0 = s.effort || 0, had = s.rolls.length, day = s.day;
    trainDay(s, dayRng(player.id, s.day), b + x, e === undefined && x > 0 ? Math.min(1, b / ACTIVE_BONUS) : e, teamOn(player, s.day));
    for (let i = had; i < s.rolls.length; i++) s.rolls[i].game = rollGame(e0, s.effort, s.rolls[i].k, day, player.played && player.played[day]);
  }
  return s;
}
/* #1035 / #1295: a 系統 filler now grows on the plain age curve too (functions/lib/agents.js grow, even split, no bonus, no rollSeed); this is only his age for a row that has no split to train:
 * he ages on the same 14-day season clock as a created one:
 * the age after `days` whole days is ageOn's, stopped at RETIRE_AGE like growTo. Display only. */
export const npcAgeAt = (age0, days) => Math.min(RETIRE_AGE, ageOn({ age0, day: Math.max(0, days) }));
export const checkpointOf = s => ({ day: s.day, abil: { ...s.abil }, effort: s.effort || 0, pot: s.pot, wins: s.wins || 0, rolls: (s.rolls || []).map(x => ({ ...x })), ...(s.skipped ? { skipped: s.skipped } : {}) });

export function viewOf(player, ratings, s) {
  if (s.day === 0) return { player: { ...player }, ratings: { ...ratings } };   /* day 0 = creation, exactly (the stored overall is from the raw numbers, not the rounded ones) */
  const out = { ...ratings }, whole = k => Math.round(s.abil[k]);
  for (const k of KEYS[s.pit ? 'pit' : 'bat']) out[k] = whole(k);
  out.ovr = overallOf({ ...s, abil: Object.fromEntries(Object.keys(s.abil).map(k => [k, whole(k)])) });
  const p = { ...player, age: ageOn(s), lift: liftOf(s.effort), effort: Math.floor(s.effort || 0), rolls: (s.rolls || []).map(x => ({ ...x })) };   /* #1072: 汗水 in whole points; the potential itself never leaves */
  if (player.pitches) p.pitches = Object.fromEntries(Object.keys(player.pitches).map(k => [k, whole(k)]));
  return { player: p, ratings: out };
}
