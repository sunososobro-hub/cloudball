/* Lazy daily growth of a league-roster NPC (#1295 part 2). Pure: no DOM, network, clock or unseeded randomness; the caller says how many
 * whole days have passed since the snapshot (league/site/players.json). Same plain age curve as a 系統 filler (league/training.js `trainDay`,
 * even default split, bonus 0: no effort lift, no 覺醒), up to his own potential (`abilities.pot`, the #1098 ceilings), stopped at RETIRE_AGE.
 * Display only (rule 10): nothing here touches ROSTERS, a game or the engine; the stored row is never changed.
 *
 *   rosterGrowTo(id, row, days)   a copy of the players.json row after `days` whole days: abilities, overall and age grown; pot, tier, team kept.
 *                                 Day N is the same numbers whether it is run once or twice (seeded by `dayRng(id, day)`).
 *   growRoster(players, start, today)   #1295 part 3: every players.json row grown by the whole days from `start` (league/site/season.json `start`,
 *                                 the day of the snapshot) to `today` ('YYYY-MM-DD', Taipei); a bad date, a day before `start` or a row without
 *                                 age / abilities.pot = the row as published. A new object; `players` is never changed. */
import { dayRng } from './growth.js';
import { dayIndex } from './season_site.js';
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

const growable = r => r && typeof r === 'object' && (r.role === 'P' || r.role === 'B') && Number.isFinite(r.age) && r.abilities && Number.isFinite(r.abilities.pot);
export function growRoster(players, start, today) {
  const days = dayIndex(start, today), out = {};
  for (const [id, row] of Object.entries(players && typeof players === 'object' ? players : {})) out[id] = days > 0 && growable(row) ? rosterGrowTo(id, row, days) : row;
  return out;
}
