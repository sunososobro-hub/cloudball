/* 比賽經驗 (#1061 part 1): a guild player grows from 公會賽 he actually played, on top of training; a free-market player trains only.
 * Pure: no DOM, network, clock or randomness; nothing in engine/ (rule 10). The engine stays the referee: the units come from the
 * real box line (plate appearances for a batter, batters faced for a pitcher), never invented. Display only until a server credit exists.
 *
 *   experienceBonus(kind, units)   the plain bonus number of one day (same unit as the mini-game bonus, league/growth.js bonusOn):
 *                                  EXP_BONUS * min(1, units / full game), so a day is capped at EXP_BONUS however many games he plays
 *                                  (owner rule 2026-11-22: frequent visitors gain no edge); 0 units = 0.
 *   withExperience(player, played) a copy of the player whose `exp` holds the experience of each day (part 4: apart from the mini-game
 *                                  `bonus`, so guild games give growth but never 汗水 / 覺醒 rolls; growth.js expOn): played = { "<day>": units }.
 *                                  It is computed on each read from the real lines and never stored. Free market: leave `played` empty.
 *   playedFromLines(shard, key, kind, dayOf)  part 2: { "<day>": units } from a guild_night line shard (guild_lines.js shape): [night, ...LINE_COLS] rows give `pa`
 *                                  (kind 'bat'), [night, ...PIT_COLS] rows give `bf` (kind 'pit'); rows of the same day add up; a bad row, shard or
 *                                  key gives nothing. `dayOf(night)` maps a night to the growth day (default: the night itself).
 *   growthDayOfNight(createdAt, date)  part 3: the growth day (league/growth.js: whole 24 h days since created_at) a guild night counts on: the
 *                                  kickoff of `date` (Taipei date of a night file, KICKOFF_UTC_HOUR 12 UTC). Before his creation = null.
 *   playedByGrowthDay(shard, key, kind, createdAt, dateOf)  { "<growth day>": units } of a member: playedFromLines with each night mapped through
 *                                  `dateOf(night)` (night files: { season, night, date }) to its growth day; an unknown night, a night before he
 *                                  existed or a bad date gives nothing. Feed it to withExperience. The server wiring (agents.js) is left.
 *   dateOfStandings(standings, season)  part 6: the `dateOf` for playedByGrowthDay from guilds/standings.json `dates` ({ "<night>": date }, written by
 *                                  guild_night.js); another season, no `dates` or a bad file gives a function that knows no night.
 * growTo's own DAILY_CAP still limits the whole day (training + mini-game + experience). */
import { BASE_GAIN } from './training.js';
import { LINE_COLS, PIT_COLS } from './guild_night.js';
import { KICKOFF_UTC_HOUR } from './guild_nightly.js';

export const EXP_BONUS = BASE_GAIN * 0.5;     /* first guess, not tuned: half a base training day on top of it, at most once a day */
export const FULL_GAME = { bat: 4, pit: 18 };  /* a full game's worth of units: 4 plate appearances / 18 batters faced; more adds nothing */

export function experienceBonus(kind, units) {
  const full = FULL_GAME[kind];
  if (!full || !(units > 0)) return 0;
  return EXP_BONUS * Math.min(1, units / full);
}

export function withExperience(player, played = {}) {
  const kind = player.role ? 'pit' : 'bat', exp = {};
  for (const [day, units] of Object.entries(played)) {
    const e = experienceBonus(kind, units);
    if (e > 0) exp[day] = (exp[day] || 0) + e;
  }
  return { ...player, exp };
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

const DAY_MS = 86400000;
export function growthDayOfNight(createdAt, date) {
  const t = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T${String(KICKOFF_UTC_HOUR).padStart(2, '0')}:00:00Z`) : NaN;
  if (!Number.isFinite(t) || !Number.isFinite(createdAt) || t < createdAt) return null;
  return Math.floor((t - createdAt) / DAY_MS);
}

export function playedByGrowthDay(shard, key, kind, createdAt, dateOf) {
  const byNight = playedFromLines(shard, key, kind), out = {};
  for (const [night, units] of Object.entries(byNight)) {
    const day = growthDayOfNight(createdAt, typeof dateOf === 'function' ? dateOf(Number(night)) : undefined);
    if (day !== null) out[day] = (out[day] || 0) + units;
  }
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export function dateOfStandings(standings, season) {
  const ok = standings && typeof standings === 'object' && standings.season === season && standings.dates && typeof standings.dates === 'object' && !Array.isArray(standings.dates);
  const dates = ok ? standings.dates : {};
  return night => (Number.isInteger(night) && night >= 0 && Object.prototype.hasOwnProperty.call(dates, night) && DATE.test(dates[night]) ? dates[night] : undefined);
}
