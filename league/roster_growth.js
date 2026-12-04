/* Lazy daily growth of a league-roster NPC (#1295 part 2). Pure: no DOM, network, clock or unseeded randomness; the caller says how many
 * whole days have passed since the snapshot (league/site/players.json). Same plain age curve as a 系統 filler (league/training.js `trainDay`,
 * even default split, bonus 0: no effort lift, no 覺醒), up to his own potential (`abilities.pot`, the #1098 ceilings), stopped at RETIRE_AGE.
 * Display only (rule 10): nothing here touches ROSTERS, a game or the engine; the stored row is never changed.
 *
 *   rosterGrowTo(id, row, days)   a copy of the players.json row after `days` whole days: abilities, overall and age grown; pot, tier, team kept.
 *                                 Day N is the same numbers whether it is run once or twice (seeded by `dayRng(id, day)`). */
import { dayRng } from './growth.js';
import { trainDay, defaultSplit, overallOf, ageOn, KEYS } from './training.js';
import { RETIRE_AGE } from './callup.js';

export function rosterGrowTo(id, row, days) {
  const pit = row.role === 'P', keys = KEYS[pit ? 'pit' : 'bat'];
  const s = { pit, age0: row.age, day: 0, pot: row.abilities.pot, split: defaultSplit(pit ? 'pit' : 'bat', row.pos), abil: Object.fromEntries(keys.map(k => [k, row.abilities[k]])) };
  while (s.day < Math.max(0, days) && ageOn(s) < RETIRE_AGE) trainDay(s, dayRng(id, s.day), 0);
  if (s.day === 0) return structuredClone(row);
  const abilities = { ...row.abilities };
  for (const k of keys) abilities[k] = Math.round(s.abil[k]);
  return { ...structuredClone(row), age: Math.min(RETIRE_AGE, ageOn({ age0: row.age, day: Math.max(0, days) })), abilities,
    overall: overallOf({ ...s, abil: Object.fromEntries(keys.map(k => [k, abilities[k]])) }) };
}

/* #1295 part 3: the site read. ROSTER_SNAPSHOT_DAY = the Taipei day league/site/players.json was last regenerated (day 0 of the NPC clock);
 * regenerating the file moves this date with it. `rosterDays(today)` = whole days since then (0 before it, never negative; bad input 0).
 * `growRoster(players, today)` = a new { id: row } map with every row grown by `rosterGrowTo`; 0 days returns the same rows untouched. */
export const ROSTER_SNAPSHOT_DAY = '2026-11-29';
const DAY_MS = 86400000;
export const rosterDays = (today, from = ROSTER_SNAPSHOT_DAY) => { const d = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS; return Number.isFinite(d) && d > 0 ? Math.floor(d) : 0; };
export function growRoster(players, today) {
  const days = rosterDays(today);
  if (!days || !players || typeof players !== 'object') return players;
  return Object.fromEntries(Object.entries(players).map(([id, row]) => [id, row && row.abilities ? rosterGrowTo(id, row, days) : row]));
}
