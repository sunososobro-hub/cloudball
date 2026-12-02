/* 預測 verify + hits shard (#1208 T6a, league/pred_hits.js). Fails when
 *   - over the odds seeds of a matchup, the share of games where a pick hits (pickHit on gameOutcome of the replayed engine game)
 *     differs from the p league/odds.js computeOdds gives that pick (the verifier and the odds would not agree on what a hit is),
 *   - the same game replayed twice gives another outcome (rule 11), or an undecidable pick (unknown id, batter pick without a slot,
 *     starter pick without a starter line) is not null,
 *   - the shard is not keyed by guild and role: a hit of a 'coach' lock misses guilds[g].coach, a holder of both roles is not paid as
 *     leader only, a miss lands in a role list, a member with a counted game misses `played`,
 *   - a game that could not be recomputed is not void, a game past PRED_GAMES or a duplicate game n is kept,
 *   - the same entries in another order give other bytes, or league/pred_hits.js touches Math.random, Date, fetch or the network.
 * Usage: node tests/pred_hits.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { computeOdds, oddsSeed, gameSeed, lineupHash } from '../league/odds.js';
import { menu, PRED_GAMES } from '../league/predict.js';
import { gameOutcome, pickHit, paidRoles, hitsShard } from '../league/pred_hits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], fail = m => bad.push(m);
const SIMS = 80, SLOT = 4;
const rosters = [engine.ROSTERS[0], engine.ROSTERS[1]];
const M = { engine, rosters, starters: [0, 0], date: '2026-12-02', guildId: 'g1', oppId: 'team:1', sims: SIMS };

/* 1. the verifier counts what the odds count: every menu pick, every seed */
const odds = computeOdds(M);
const base = oddsSeed(M.date, M.guildId, M.oppId, lineupHash(rosters[0]));
const outs = [];
for (let i = 0; i < SIMS; i++) outs.push(gameOutcome(engine.simGame(gameSeed(base, i), {}, { teams: [0, 1], starters: M.starters, rosters })));
const again = gameOutcome(engine.simGame(gameSeed(base, 0), {}, { teams: [0, 1], starters: M.starters, rosters }));
if (JSON.stringify(again) !== JSON.stringify(outs[0])) fail('the same seed replayed gave another outcome (rule 11)');
const wide = { team: { win: odds.team.win, runsOver: odds.team.runsOver }, bat: odds.bat, sp: odds.sp };
const all = [{ id: 'win', p: odds.team.win }, { id: 'lose', p: 1 - odds.team.win },
  ...Object.entries(odds.team.runsOver).flatMap(([l, p]) => [{ id: `runs-over-${l}`, p }, { id: `runs-under-${l}`, p: 1 - p }]),
  { id: 'hit', p: odds.bat[SLOT - 1].hit }, { id: 'no-hit', p: 1 - odds.bat[SLOT - 1].hit }, { id: 'tb2', p: odds.bat[SLOT - 1].tb2 }, { id: 'hr', p: odds.bat[SLOT - 1].hr },
  ...Object.entries(odds.sp.kOver).map(([l, p]) => ({ id: `k-over-${l}`, p })), ...Object.entries(odds.sp.raMax).map(([r, p]) => ({ id: `ra-max-${r}`, p }))];
for (const x of all) {
  const rate = outs.filter(o => pickHit(x.id, o, SLOT) === true).length / SIMS;
  if (Math.abs(rate - x.p) > 1e-9) fail(`${x.id}: verified hit rate ${rate} != odds p ${x.p}`);
  if (outs.some(o => typeof pickHit(x.id, o, SLOT) !== 'boolean')) fail(`${x.id}: not judged on a full outcome`);
}
const offered = menu(wide, SLOT, true).map(x => x.id);
for (const id of offered) if (!all.some(x => x.id === id)) fail(`menu() offers ${id}, which this check does not verify`);

/* 2. undecidable picks are void, never a miss */
for (const [id, slot, o] of [['nope', SLOT, outs[0]], ['hit', null, outs[0]], ['hr', 10, outs[0]], ['k-over-4.5', SLOT, { ...outs[0], sp: null }], ['win', 1, null]]) {
  if (pickHit(id, o, slot) !== null) fail(`pickHit(${id}, slot ${slot}) should be null (void)`);
}

/* 3. the shard: keyed by guild and role */
const W = { score: [5, 2], bat: Array.from({ length: 9 }, () => ({ h: 1, tb: 1, hr: 0 })), sp: { k: 6, r: 2 } };
const L = { ...W, score: [1, 4] };
const entries = [
  { pid: 'pc', guildId: 'g1', n: 1, pick: { id: 'win', p: 0.5 }, roles: ['coach'], slot: 3, outcome: W },
  { pid: 'pc', guildId: 'g1', n: 2, pick: { id: 'win', p: 0.5 }, roles: ['coach'], slot: 3, outcome: L },
  { pid: 'pb', guildId: 'g1', n: 1, pick: { id: 'hit', p: 0.6 }, roles: ['leader', 'coach'], slot: 2, outcome: W },
  { pid: 'pm', guildId: 'g1', n: 1, pick: { id: 'hr', p: 0.2 }, roles: [], slot: 5, outcome: W },
  { pid: 'pm', guildId: 'g1', n: 2, pick: { id: 'win', p: 0.5 }, roles: [], slot: 5, outcome: null },
  { pid: 'pm', guildId: 'g1', n: 2, pick: { id: 'win', p: 0.5 }, roles: [], slot: 5, outcome: W },
  { pid: 'pm', guildId: 'g1', n: PRED_GAMES + 1, pick: { id: 'win', p: 0.5 }, roles: [], slot: 5, outcome: W },
  { pid: 'px', guildId: 'g2', n: 1, pick: { id: 'lose', p: 0.5 }, roles: ['leader'], slot: null, outcome: L },
  { pid: 'pf', guildId: null, n: 1, pick: { id: 'win', p: 0.5 }, roles: [], slot: null, outcome: W },
];
const s = hitsShard('2026-12-02', 'abc1234', entries);
const g1 = s.guilds.g1;
if (!g1 || JSON.stringify(g1.coach) !== JSON.stringify([{ pid: 'pc', n: 1, p: 0.5 }])) fail(`coach hits of g1: ${JSON.stringify(g1 && g1.coach)}`);
if (JSON.stringify(g1.leader) !== JSON.stringify([{ pid: 'pb', n: 1, p: 0.6 }])) fail(`both roles must pay leader only: ${JSON.stringify(g1.leader)}`);
if (JSON.stringify(g1.played) !== JSON.stringify(['pb', 'pc', 'pm'])) fail(`played of g1: ${JSON.stringify(g1.played)}`);
if (JSON.stringify(s.guilds.g2.leader) !== JSON.stringify([{ pid: 'px', n: 1, p: 0.5 }])) fail('lose on a loss is a hit for the leader of g2');
if (JSON.stringify(s.players.pm) !== JSON.stringify([{ n: 1, p: 0.2, hit: false }, { n: 2, void: true }])) fail(`pm: void / duplicate / past PRED_GAMES: ${JSON.stringify(s.players.pm)}`);
if (!s.players.pf || Object.keys(s.guilds).includes('null')) fail('a guildless player must still get his own record and no guild');
if (JSON.stringify(paidRoles(['coach', 'leader', 'admin'])) !== '["leader"]' || JSON.stringify(paidRoles(['coach'])) !== '["coach"]' || paidRoles(undefined).length) fail('paidRoles');
const shuffled = hitsShard('2026-12-02', 'abc1234', [...entries.slice(0, 4).reverse(), ...entries.slice(4)]);
if (JSON.stringify(shuffled) !== JSON.stringify(s)) fail('entry order changed the shard bytes');

const src = readFileSync(path.join(ROOT, 'league/pred_hits.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const w of ['Math.random', 'Date.now', 'new Date', 'fetch(', 'localStorage', 'XMLHttpRequest', 'import(']) if (src.includes(w)) fail(`league/pred_hits.js uses ${w}`);

if (bad.length) { console.error(bad.map(m => `FAIL: ${m}`).join('\n')); process.exit(1); }
console.log(`pred_hits.check: ok (${all.length} picks agree with the odds over ${SIMS} seeds)`);
