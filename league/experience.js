/* 比賽經驗 (#1061 part 1): a guild player grows from 公會賽 he actually played, on top of training; a free-market player trains only.
 * Pure: no DOM, network, clock or randomness; nothing in engine/ (rule 10). The engine stays the referee: the units come from the
 * real box line (plate appearances for a batter, batters faced for a pitcher), never invented. Display only until a server credit exists.
 *
 *   experienceBonus(kind, units)   the plain bonus number of one day (same unit as the mini-game bonus, league/growth.js bonusOn):
 *                                  EXP_BONUS * min(1, units / full game), so a day is capped at EXP_BONUS however many games he plays
 *                                  (owner rule 2026-11-22: frequent visitors gain no edge); 0 units = 0.
 *   withExperience(player, played) a copy of the player whose `bonus` holds the mini-game bonus plus the experience of each day:
 *                                  played = { "<day>": units }. Free market: leave `played` empty (or do not call this).
 *   playedFromLines(shard, key, kind, dayOf)  part 2: { "<day>": units } from a guild_night line shard (guild_lines.js shape): [night, ...LINE_COLS] rows give `pa`
 *                                  (kind 'bat'), [night, ...PIT_COLS] rows give `bf` (kind 'pit'); rows of the same day add up; a bad row, shard or
 *                                  key gives nothing. `dayOf(night)` maps a night to the growth day (default: the night itself).
 * growTo's own DAILY_CAP still limits the whole day (training + mini-game + experience). */
import { BASE_GAIN } from './training.js';
import { LINE_COLS, PIT_COLS } from './guild_night.js';

export const EXP_BONUS = BASE_GAIN * 0.5;     /* first guess, not tuned: half a base training day on top of it, at most once a day */
export const FULL_GAME = { bat: 4, pit: 18 };  /* a full game's worth of units: 4 plate appearances / 18 batters faced; more adds nothing */

export function experienceBonus(kind, units) {
  const full = FULL_GAME[kind];
  if (!full || !(units > 0)) return 0;
  return EXP_BONUS * Math.min(1, units / full);
}

export function withExperience(player, played = {}) {
  const kind = player.role ? 'pit' : 'bat', bonus = { ...(player.bonus || {}) };
  for (const [day, units] of Object.entries(played)) {
    const e = experienceBonus(kind, units);
    if (e > 0) bonus[day] = (typeof bonus[day] === 'number' && bonus[day] > 0 ? bonus[day] : 0) + e;
  }
  return { ...player, bonus };
}

const UNIT_COL = { bat: LINE_COLS.indexOf('pa') + 1, pit: PIT_COLS.indexOf('bf') + 1 };   /* +1: column 0 of a shard row is the night */
const ROW_LEN = { bat: LINE_COLS.length + 1, pit: PIT_COLS.length + 1 };

export function playedFromLines(shard, key, kind, dayOf = n => n) {
  const rows = shard && typeof shard === 'object' && Array.isArray(shard[key]) ? shard[key] : [], out = {};
  if (!UNIT_COL[kind]) return out;
  for (const r of rows) {
    if (!Array.isArray(r) || r.length !== ROW_LEN[kind] || !r.every(Number.isInteger) || r[0] < 0) continue;
    const units = r[UNIT_COL[kind]], day = dayOf(r[0]);
    if (units > 0 && Number.isInteger(day) && day >= 0) out[day] = (out[day] || 0) + units;
  }
  return out;
}
