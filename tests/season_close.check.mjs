/* Guild season close of the display league, #1310 part 2 (#1320): league/season_close.js closeFirstTier on league/site/players.json.
 * Fails when
 *   - a 一軍 player is not exactly one year older, or one at or past RETIRE_AGE is still in the data;
 *   - the 一軍 seats per team and slot position change, or a new player is not 一軍 of that team;
 *   - any 二軍 / 自由市場 row changes (they live in D1: the guild path never touches them);
 *   - an id or a name repeats, or the input object is changed;
 *   - the same input twice gives different bytes (rule 11), or two seasons give the same rookies;
 *   - several closes in a row do not keep the seats (the league keeps running).
 * Usage: node tests/season_close.check.mjs */
import { readFileSync } from 'node:fs';
import { closeFirstTier } from '../league/season_close.js';
import { RETIRE_AGE, FIRST_TIER, slotPos } from '../league/callup.js';

const problems = [], bad = m => problems.push(m);
const players = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8'));
const before = JSON.stringify(players);
const seats = ps => JSON.stringify(Object.values(ps).filter(p => p.tier === FIRST_TIER).map(p => `${p.team}/${slotPos(p)}`).sort());
const first = Object.keys(players).filter(i => players[i].tier === FIRST_TIER);

const r = closeFirstTier(players, { season: 1 });
if (JSON.stringify(players) !== before) bad('closeFirstTier changed its input');
for (const i of first) {
  const old = players[i], now = r.players[i];
  if (old.age + 1 >= RETIRE_AGE) { if (now) bad(`${i} reached ${old.age + 1} >= RETIRE_AGE ${RETIRE_AGE} and is still there`); if (!r.retired.includes(i)) bad(`${i} not listed as retired`); }
  else if (!now || now.age !== old.age + 1) bad(`${i} age ${old.age} -> ${now && now.age}, want +1`);
}
for (const [i, p] of Object.entries(players)) if (p.tier !== FIRST_TIER && JSON.stringify(r.players[i]) !== JSON.stringify(p)) bad(`non-一軍 row ${i} changed`);
if (seats(r.players) !== seats(players)) bad('一軍 seats per team and position changed');
if (r.rookies.length !== r.retired.length) bad(`${r.retired.length} retired but ${r.rookies.length} new players`);
for (const id of r.rookies) { const p = r.players[id]; if (!p || p.tier !== FIRST_TIER || players[id]) bad(`new player ${id} is not a fresh 一軍 row`); }
const names = Object.values(r.players).map(p => p.name);
if (new Set(names).size !== names.length) bad('a name repeats after the close');
if (Object.keys(r.players).length !== Object.keys(players).length) bad('the player count changed');
if (r.retired.length === 0) bad('nobody retired from the shipped players.json: the check proves nothing about seats');
if (JSON.stringify(closeFirstTier(players, { season: 1 })) !== JSON.stringify(r)) bad('same input, different bytes');
const r2 = closeFirstTier(players, { season: 2 });
if (r.rookies.length && JSON.stringify(r2.rookies) === JSON.stringify(r.rookies)) bad('season 2 makes the same rookies as season 1');
/* ten seasons in a row: seats, counts and the 二軍 / 自由市場 rows hold */
let ps = players;
for (let s = 1; s <= 10; s++) ps = closeFirstTier(ps, { season: s }).players;
if (seats(ps) !== seats(players)) bad('seats changed after 10 closes');
if (Object.values(ps).some(p => p.tier === FIRST_TIER && p.age >= RETIRE_AGE)) bad('a 一軍 player at RETIRE_AGE after 10 closes');
for (const [i, p] of Object.entries(players)) if (p.tier !== FIRST_TIER && JSON.stringify(ps[i]) !== JSON.stringify(p)) bad(`non-一軍 row ${i} changed after 10 closes`);
try { closeFirstTier(players, { season: 0 }); bad('season 0 accepted'); } catch (e) { /* refused */ }

if (problems.length) { console.error(`season_close: ${problems.length} problem(s)\n  ` + problems.slice(0, 20).join('\n  ')); process.exit(1); }
console.log(`season_close: OK (${first.length} 一軍 aged, ${r.retired.length} retired and replaced in season 1, seats hold over 10 closes)`);
