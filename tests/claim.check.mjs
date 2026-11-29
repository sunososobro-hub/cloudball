/* Claiming an existing player (league/claim.js, #627 part 1). Fails when
 *   - a 一軍 player (factory or 系統), a retired player, a player another fan holds, a non-系統 二軍 player, an unknown id,
 *     a second player for the same fan (claimed or created), a 自由市場 claim with no team, or one with no seat and no 系統 filler
 *     to replace is accepted, or refused without its named reason;
 *   - a 系統 二軍 claim does not keep the player's name, age, abilities, overall and team, or keeps the system flag, or touches another row;
 *   - a 自由市場 claim does not land on the chosen team's 二軍 (an open seat, else replacing a 系統 filler of his position, else of his kind);
 *   - the same input does not give the same bytes, or the input object changes;
 *   - claim.js seat numbers drift from league/tools/site.mjs (TIER, SECOND_BULLPEN);
 *   - on the real league/site/players.json no 系統 二軍 or 自由市場 player is claimable, or a 一軍 one is.
 * Usage: node tests/claim.check.mjs */
import { readFileSync } from 'node:fs';
import { claimPlayer, refusal, REFUSED, TIER, SECOND_BULLPEN } from '../league/claim.js';
import { TIER as SITE_TIER, SECOND_BULLPEN as SITE_BULLPEN } from '../league/tools/site.mjs';
import { RETIRE_AGE } from '../league/callup.js';

const problems = [], bad = m => problems.push(m);
const ab = { con: 50, pow: 50, eye: 50, spd: 50, arm: 50, pot: 60 };
const B = (pos, team, tier, extra = {}) => ({ name: 'N' + pos + team + tier, num: 9, age: 24, role: 'B', pos, hand: 'R', overall: 55, abilities: ab, team, tier, ...extra });
const P = (pos, team, tier, extra = {}) => ({ ...B(pos, team, tier, extra), role: 'P', pos });

const base = {
  f1: B('SS', 'owls', 1),                                    // factory 一軍
  s1: B('2B', 'owls', 1, { system: true }),                  // 系統 一軍
  s2: B('LF', 'owls', 2, { system: true }),                  // 系統 二軍 batter
  s3: B('C', 'owls', 2, { system: true }),                   // 系統 二軍 batter, other position
  s4: P('SP', 'owls', 2, { system: true }),                  // 系統 二軍 starter
  x2: B('CF', 'owls', 2),                                    // 二軍 fan / factory player, not 系統
  h2: B('RF', 'owls', 2, { system: true, fan: 'other' }),    // held by another fan
  m1: B('LF', null, 3, { system: true }),                    // 自由市場 batter
  m2: B('1B', null, 3),                                      // 自由市場 batter, 1B seat open on owls
  m3: P('RP', null, 3),                                      // 自由市場 reliever
  m4: B('LF', null, 3, { age: RETIRE_AGE }),                 // retired
  q1: B('LF', 'cats', 2),                                    // cats 二軍 LF, not 系統: seat full, no filler of the kind
};
const frozen = JSON.stringify(base);
const want = (opts, key, label) => {
  const r = claimPlayer(base, opts);
  if (r.reason !== key || r.claimed !== null || r.players !== base) bad(`${label}: want refusal ${key}, got ${r.reason} / ${r.claimed}`);
  if (!REFUSED[key]) bad(`${key} has no named reason`);
};
want({ fan: 'a', playerId: 'f1' }, 'first', 'factory 一軍');
want({ fan: 'a', playerId: 's1' }, 'first', '系統 一軍');
want({ fan: 'a', playerId: 'x2' }, 'first', 'non-系統 二軍');
want({ fan: 'a', playerId: 'm4', team: 'owls' }, 'retired', 'retired');
want({ fan: 'a', playerId: 'h2' }, 'taken', 'held by another fan');
want({ fan: 'a', playerId: 'zz' }, 'unknown', 'unknown id');
want({ fan: 'a', playerId: 'toString' }, 'unknown', 'prototype key');
want({ playerId: 's2' }, 'fan', 'no fan');
want({ fan: 'a', playerId: 's2', owns: true }, 'owned', 'fan with a created player');
want({ fan: 'other', playerId: 's2' }, 'owned', 'fan who already claimed one');
want({ fan: 'a', playerId: 'm1' }, 'team', 'free claim without team');
want({ fan: 'a', playerId: 'm1', team: 'cats' }, 'full', 'no seat, no filler');

/* 系統 二軍 claim keeps the seat */
{ const r = claimPlayer(base, { fan: 'a', playerId: 's2', team: 'cats' }), p = r.players.s2;
  if (r.claimed !== 's2' || r.replaced !== null || r.reason !== null) bad('系統 二軍 claim refused');
  if (p.fan !== 'a' || 'system' in p) bad('claimed 系統 player: fan set, system dropped');
  for (const k of ['name', 'num', 'age', 'role', 'pos', 'hand', 'overall', 'abilities', 'team', 'tier'])
    if (JSON.stringify(p[k]) !== JSON.stringify(base.s2[k])) bad(`系統 二軍 claim changed ${k}`);
  if (Object.keys(r.players).length !== Object.keys(base).length) bad('系統 二軍 claim added or removed a row');
  for (const k of Object.keys(base)) if (k !== 's2' && r.players[k] !== base[k]) bad(`系統 二軍 claim touched ${k}`);
  if (JSON.stringify(claimPlayer(base, { fan: 'a', playerId: 's2' })) !== JSON.stringify(r)) bad('same input, different bytes');
  if (claimPlayer(r.players, { fan: 'a', playerId: 's3' }).reason !== 'owned') bad('second claim of the same fan accepted'); }

/* 自由市場 claims */
{ const r = claimPlayer(base, { fan: 'a', playerId: 'm2', team: 'owls' });   // 1B seat open
  if (r.claimed !== 'm2' || r.replaced !== null || r.players.m2.team !== 'owls' || r.players.m2.tier !== TIER.SECOND) bad('open-seat free claim');
  if (r.players.m2.abilities !== base.m2.abilities || r.players.m2.age !== base.m2.age) bad('free claim changed abilities or age'); }
{ const r = claimPlayer(base, { fan: 'a', playerId: 'm1', team: 'owls' });   // LF seat taken by 系統 s2
  if (r.claimed !== 'm1' || r.replaced !== 's2' || 's2' in r.players || !('s3' in r.players)) bad('full seat: the 系統 filler of his position goes');
  if ('system' in r.players.m1 || r.players.m1.fan !== 'a') bad('free claim keeps system / lacks fan'); }
{ const rp = Array.from({ length: SECOND_BULLPEN }, (_, i) => [`r${i}`, P(['MR', 'RP', 'CL'][i % 3], 'owls', 2, i === 2 ? { system: true } : {})]);
  const pool = { ...base, ...Object.fromEntries(rp) }, r = claimPlayer(pool, { fan: 'a', playerId: 'm3', team: 'owls' });
  if (r.replaced !== 'r2') bad(`full bullpen: the 系統 reliever goes, got ${r.replaced}`);
  const r2 = claimPlayer({ ...pool, r2: { ...pool.r2, system: undefined } }, { fan: 'a', playerId: 'm3', team: 'owls' });
  if (r2.replaced !== 's4') bad(`full bullpen, no 系統 reliever: the 系統 pitcher of his kind goes, got ${r2.replaced}`); }
if (JSON.stringify(base) !== frozen) bad('claimPlayer changed its input');

/* drift with the export */
if (JSON.stringify(TIER) !== JSON.stringify(SITE_TIER)) bad('TIER differs from site.mjs');
if (SECOND_BULLPEN !== SITE_BULLPEN) bad('SECOND_BULLPEN differs from site.mjs');

/* real data */
const site = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8'));
const ok = Object.keys(site).filter(i => refusal(site, { fan: 'a', playerId: i }) === null);
const firstOk = ok.filter(i => site[i].tier === TIER.FIRST);
const sys2 = ok.filter(i => site[i].tier === TIER.SECOND), free = ok.filter(i => site[i].tier === TIER.FREE);
if (firstOk.length) bad(`${firstOk.length} 一軍 players claimable`);
if (!sys2.length || !free.length) bad(`real data: ${sys2.length} 系統 二軍, ${free.length} 自由市場 claimable`);
const teams = [...new Set(Object.values(site).map(p => p.team).filter(Boolean))].sort();
const landed = free.filter(i => claimPlayer(site, { fan: 'a', playerId: i, team: teams[0] }).claimed === i).length;
if (free.length && !landed) bad('real data: no 自由市場 player can join a team');

console.log(`claim: real data ${sys2.length} 系統 二軍 + ${free.length} 自由市場 claimable (${landed} land on ${teams[0]}), 0 一軍`);
if (problems.length) { console.error(`claim.check FAILED: ${problems.length} problem(s)`); for (const p of problems) console.error('  ' + p); process.exit(1); }
console.log('claim.check OK');
