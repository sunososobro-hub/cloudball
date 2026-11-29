/* #627 part 1: a fan claims an existing player instead of creating one. Pure, browser-safe, no RNG draw (same input = same bytes).
 * `players` = the object league/site/players.json holds ({ id: { name, age, role, pos, team, tier, system?, fan? } }).
 * Claimable: a 自由市場 player (tier 3) or a 系統 二軍 player (tier 2, `system: true`). Never a 一軍 player (tier 1, factory or 系統):
 * a 一軍 seat is reached only by call-up on ability (#500). Never a retired player (age >= RETIRE_AGE) or one another fan holds.
 *
 * claimPlayer(players, { fan, playerId, team, owns }) -> { players, claimed, replaced, reason }
 *   fan       the fan's id (stored on the player as `fan`)
 *   playerId  the player to claim
 *   team      the team whose 二軍 a 自由市場 player joins (ignored for a 系統 二軍 claim: he keeps his team slot)
 *   owns      true when the fan already has a created player (the store knows; a claimed one is found in `players`)
 * Success: `claimed` = playerId, the claimed row keeps name, num, age, abilities, overall and (二軍) team; it gains `fan` and loses `system`.
 *   A 系統 二軍 claim takes that 系統 seat (the placeFan rule of #437); a 自由市場 claim joins `team`'s 二軍 (tier 2) only when a seat of his
 *   position is open, otherwise a 系統 二軍 filler of his position (else of his kind) on that team is replaced (`replaced` = its id; that row
 *   leaves `players`, as placeFan drops a filler). No ability, record or game result changes (rule 10).
 * Refusal: `players` is the input object itself, `claimed` null, `reason` one of REFUSED. The input is never changed. */
import { RETIRE_AGE } from './callup.js';
import { BAT_POSITIONS } from './needs.js';
import { ROTATION_SIZE } from '../engine/constants.js';
import { CREATE, presetHt } from './freeagents.js';

export const TIER = { FIRST: 1, SECOND: 2, FREE: 3 };   /* same numbers as league/tools/site.mjs TIER */
export const SECOND_BULLPEN = 4;                         /* relievers per 二軍, same as league/tools/site.mjs SECOND_BULLPEN (claim check) */
export const REFUSED = {
  unknown: 'no such player',
  first: '一軍 players cannot be claimed: a 一軍 seat comes only by call-up',
  retired: 'retired players cannot be claimed',
  taken: 'another fan already holds this player',
  owned: 'one claimed or created player per fan',
  team: 'a 自由市場 claim needs a team',
  full: 'no open 二軍 seat of his position on that team',
  fan: 'no fan id',
};

const isPit = p => p.role === 'P';
const relief = p => isPit(p) && p.pos !== 'SP';
/* the 二軍 seat group of a player and how many seats it has: one batter per lineup position, ROTATION_SIZE starters, SECOND_BULLPEN relievers */
export function seatOf(p) {
  if (!isPit(p)) return { group: p.pos, seats: BAT_POSITIONS.includes(p.pos) ? 1 : 0, same: q => !isPit(q) && q.pos === p.pos };
  if (p.pos === 'SP') return { group: 'SP', seats: ROTATION_SIZE, same: q => isPit(q) && q.pos === 'SP' };
  return { group: 'relief', seats: SECOND_BULLPEN, same: relief };
}

/* why `playerId` cannot be claimed by `fan` (a REFUSED key), or null when the claim is allowed before the seat test */
export function refusal(players, { fan, playerId, owns } = {}) {
  if (!fan) return 'fan';
  const p = players && Object.hasOwn(players, playerId) ? players[playerId] : null;
  if (!p) return 'unknown';
  if (p.tier === TIER.FIRST) return 'first';
  if (p.age >= RETIRE_AGE) return 'retired';
  if (p.fan) return 'taken';
  if (owns || Object.values(players).some(q => q && q.fan === fan)) return 'owned';
  if (p.tier === TIER.SECOND && p.system === true) return null;
  if (p.tier === TIER.FREE) return null;
  return 'first';   /* a 二軍 player who is not 系統 is a fan's or a factory one: not claimable, same as 一軍 */
}

const take = (p, fan, extra = {}) => { const { system, ...rest } = p; return { ...rest, ...extra, fan }; };

export function claimPlayer(players, opts = {}) {
  const no = reason => ({ players, claimed: null, replaced: null, reason });
  const why = refusal(players, opts);
  if (why) return no(why);
  const { fan, playerId, team } = opts, p = players[playerId];
  if (p.tier === TIER.SECOND) return { players: { ...players, [playerId]: take(p, fan) }, claimed: playerId, replaced: null, reason: null };
  if (!team) return no('team');
  const seat = seatOf(p), ids = Object.keys(players).sort();
  const mine = ids.filter(i => players[i].team === team && players[i].tier === TIER.SECOND && seat.same(players[i]));
  const out = { ...players, [playerId]: take(p, fan, { team, tier: TIER.SECOND }) };
  if (mine.length < seat.seats) return { players: out, claimed: playerId, replaced: null, reason: null };
  const sys = i => players[i].system === true && !players[i].fan;
  const kind = ids.filter(i => players[i].team === team && players[i].tier === TIER.SECOND && isPit(players[i]) === isPit(p));
  const gone = mine.find(sys) || kind.find(sys);
  if (!gone) return no('full');
  delete out[gone];
  return { players: out, claimed: playerId, replaced: gone, reason: null };
}

/* #627 part 4: a 自由市場 player of the day-1 snapshot (league/site/players.json, tier 3) is not a D1 row yet. snapshotRow turns him into the row a
 * fan holds: same name, number, age, position / role, hand and overall; his abilities become the row's ratings as they are (no draw, no change);
 * the standard build and look (the page needs them); no `train`, so he does not grow (as a 系統 filler: his numbers are the day-1 numbers).
 * He joins no team seat: like a created player he is placed by `place` (#438, default 自由市場). Pure. */
export const SNAPSHOT_BUILD = 'normal', SNAPSHOT_LOOK = { head: 0, skin: 0, hair: 0 };
export function snapshotRow(id, p) {
  const pit = isPit(p), { abilities, overall } = p;
  const player = { id, name: p.name, num: p.num, age: p.age, ...abilities, build: SNAPSHOT_BUILD, body: { ...CREATE.builds[SNAPSHOT_BUILD].body }, ht: presetHt(SNAPSHOT_BUILD), look: { ...SNAPSHOT_LOOK } };
  if (pit) Object.assign(player, { role: p.pos, throws: p.hand });
  else Object.assign(player, { pos: p.pos, hand: p.hand });
  return { kind: pit ? 'pit' : 'bat', name: p.name, ovr: overall, player, ratings: { ovr: overall, ...abilities } };
}
