/* Guild season close of the display league (#1310 part 2, #1320). Pure and seeded: no DOM, network, clock or Math.random; nothing here touches
 * the engine (rule 10). Works on the league/site/players.json format (id -> { team, tier, pos, role, age, overall, abilities, ... }).
 * Only the 一軍 (tier FIRST_TIER) moves: the 二軍 and the 自由市場 live in D1 (fans claim them, the server ages them on its own clock),
 * so every other row comes back byte for byte.
 *
 *   closeFirstTier(players, { season })   { players, aged, retired, rookies }:
 *     1. every 一軍 player is one year older (one season = one year, owner 2026-11-23);
 *     2. a 一軍 player at or past RETIRE_AGE (league/callup.js) leaves the data;
 *     3. his seat (same team, same slot position) gets a code-generated player (league/turnover.js makeRookie, seeded by season, team and seat)
 *        straight into the 一軍, so the 一軍 seats per team and position never change. Ids and names never repeat one already in the data. */
import { RETIRE_AGE, FIRST_TIER, slotPos } from './callup.js';
import { makeRookie, SEED_SALT } from './turnover.js';

const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const mix = (...n) => n.reduce((h, x) => Math.imul(h ^ (x >>> 0), SEED_SALT) >>> 0, 0x811c9dc5);
const fnv = s => { let h = 0x811c9dc5; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; return h; };
const MAX_BUMPS = 1000;

export function closeFirstTier(players, { season, retireAge = RETIRE_AGE } = {}) {
  if (!Number.isInteger(season) || season < 1) throw new Error('closeFirstTier: season must be a whole number >= 1');
  const next = structuredClone(players), ids = Object.keys(next).sort(byId);
  const first = ids.filter(i => next[i].tier === FIRST_TIER), aged = [], retired = [], rookies = [];
  for (const i of first) { next[i].age++; aged.push(i); }
  const taken = new Set(Object.values(next).map(p => p.name));
  for (const i of first) {
    if (next[i].age < retireAge) continue;
    const { team } = next[i], pos = slotPos(next[i]);
    delete next[i]; retired.push(i);
    const s = mix(season, fnv(team), fnv(i));
    let [id, row] = makeRookie(s, pos, team, taken);
    for (let bump = 1; next[id] || players[id]; bump++) {
      if (bump > MAX_BUMPS) throw new Error(`closeFirstTier: no free id for ${team} ${pos}`);
      [id, row] = makeRookie(mix(s, bump), pos, team, taken);
    }
    taken.add(row.name);
    next[id] = { ...row, tier: FIRST_TIER };
    rookies.push(id);
  }
  return { players: next, aged, retired, rookies };
}
