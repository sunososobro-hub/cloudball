/* 預測 verify + hits shard (#1208 T6a, league/pred_hits.js). Fails when
 *   - over the odds seeds of a matchup, the share of games where a pick hits (pickHit on gameOutcome of the replayed engine game)
 *     differs from the p league/odds.js computeOdds gives that pick (the verifier and the odds would not agree on what a hit is),
 *   - the same game replayed twice gives another outcome (rule 11), or an undecidable pick (unknown id, batter pick without a slot,
 *     starter pick without a starter line) is not null,
 *   - the shard is not keyed by guild and role: a hit of a 'coach' lock misses guilds[g].coach, a holder of both roles is not paid as
 *     leader only, a miss lands in a role list, a member with a counted game misses `played`,
 *   - a game that could not be recomputed is not void, a game past PRED_GAMES or a duplicate game n is kept,
 *   - the same entries in another order give other bytes, or league/pred_hits.js touches Math.random, Date, fetch or the network,
 *   - locksOf (part 3) keeps a lock of another day or a second lock of the same (pid, n), or its round is not lockRound(lockedAt),
 *   - replayLock judges a game it cannot rebuild as locked (no game, other guild / commit, no beacon, no matchup, changed lineup hash,
 *     a pick the nightly table does not offer) instead of voiding it, pays the browser's p instead of the nightly table's,
 *     or its outcome is not the engine game seeded predSeed(beacon, pid, n).
 * Usage: node tests/pred_hits.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { computeOdds, oddsSeed, gameSeed, lineupHash } from '../league/odds.js';
import { menu, PRED_GAMES } from '../league/predict.js';
import { gameOutcome, pickHit, paidRoles, hitsShard, locksOf, replayLock } from '../league/pred_hits.js';
import { lockRound, predSeed } from '../league/effort.js';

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
if (JSON.stringify(s.players.pm) !== JSON.stringify([{ n: 1, p: 0.2, hit: false, id: 'hr' }, { n: 2, void: true }])) fail(`pm: void / duplicate / past PRED_GAMES: ${JSON.stringify(s.players.pm)}`);
if (!s.players.pf || Object.keys(s.guilds).includes('null')) fail('a guildless player must still get his own record and no guild');
if (JSON.stringify(paidRoles(['coach', 'leader', 'admin'])) !== '["leader"]' || JSON.stringify(paidRoles(['coach'])) !== '["coach"]' || paidRoles(undefined).length) fail('paidRoles');
const shuffled = hitsShard('2026-12-02', 'abc1234', [...entries.slice(0, 4).reverse(), ...entries.slice(4)]);
if (JSON.stringify(shuffled) !== JSON.stringify(s)) fail('entry order changed the shard bytes');

/* 4. part 3: the export locks and the replay of one lock */
const T = Date.UTC(2026, 11, 2, 3), D8 = 20789, COMMIT = 'c'.repeat(40), BEACON = 'ab'.repeat(32);
const GAME = { opp: M.oppId, guild: M.guildId, date: M.date, hash: lineupHash(rosters[0]), slot: SLOT, sp: true, commit: COMMIT };
const row = (pid, n, d = D8, extra = {}) => ({ pid, guild: 'g1', d, n, pick: { id: 'win', p: 0.31, game: GAME }, lockedAt: T + n, roles: ['coach'], ...extra });
const locks = locksOf([{ guilds: [], preds: [row('pb', 2), row('pa', 1), row('pa', 1, D8, { lockedAt: T + 99 }), row('pa', 2, D8 - 1)] }, { guilds: [] }], D8);
if (JSON.stringify(locks.map(l => `${l.pid}${l.n}`)) !== '["pa1","pb2"]') fail(`locksOf: ${JSON.stringify(locks.map(l => `${l.pid}${l.n}`))}`);
if (locks[0].lockedAt !== T + 1 || locks[0].round !== lockRound(T + 1) || locks[0].guildId !== 'g1') fail('locksOf: the first lock of a game wins and carries lockRound');
const mu = { rosters, starters: M.starters }, A = { engine, commit: COMMIT, beacon: BEACON, matchup: mu, sims: SIMS };
const ok = replayLock(locks[0], A);
const want = gameOutcome(engine.simGame(predSeed(BEACON, 'pa', 1), {}, { teams: [0, 1], starters: M.starters, rosters }));
if (JSON.stringify(ok.outcome) !== JSON.stringify(want)) fail('replayLock: the outcome is not the game seeded predSeed(beacon, pid, n)');
if (ok.pick.p !== odds.team.win || ok.slot !== SLOT || ok.guildId !== 'g1') fail(`replayLock: p must be the nightly table's ${odds.team.win}, got ${ok.pick.p} (browser said 0.31)`);
if (JSON.stringify(replayLock(locks[0], A)) !== JSON.stringify(ok)) fail('replayLock: the same lock replayed twice differs (rule 11)');
const other = [rosters[0], engine.ROSTERS[2]], swapped = { ...rosters[0], bat: [rosters[0].bat[1], rosters[0].bat[0], ...rosters[0].bat.slice(2, 9)] };
const voids = {
  'no game': [{ ...locks[0], pick: { id: 'win', p: 0.3 } }, A],
  'other guild': [{ ...locks[0], guildId: 'g2' }, A],
  'other commit': [locks[0], { ...A, commit: 'd'.repeat(40) }],
  'no beacon': [locks[0], { ...A, beacon: null }],
  'no matchup': [locks[0], { ...A, matchup: null }],
  'changed lineup': [locks[0], { ...A, matchup: { rosters: [swapped, rosters[1]], starters: M.starters } }],
  'not offered': [{ ...locks[0], pick: { id: 'hit', p: 0.5, game: { ...GAME, slot: null } } }, A],
};
for (const [why, [l, a]] of Object.entries(voids)) {
  const e = replayLock(l, a);
  if (e.outcome !== null || e.pick.p !== null) fail(`replayLock must void a game with ${why}`);
  if (!hitsShard(M.date, COMMIT, [e]).players[e.pid][0].void) fail(`${why}: the shard must record a void game`);
}
if (replayLock(locks[0], { ...A, matchup: { rosters: other, starters: M.starters } }).outcome === null) fail('replayLock: another opponent lineup is still a rebuilt game (only his nine is hashed)');

const src = readFileSync(path.join(ROOT, 'league/pred_hits.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const w of ['Math.random', 'Date.now', 'new Date', 'fetch(', 'localStorage', 'XMLHttpRequest', 'import(']) if (src.includes(w)) fail(`league/pred_hits.js uses ${w}`);

if (bad.length) { console.error(bad.map(m => `FAIL: ${m}`).join('\n')); process.exit(1); }
console.log(`pred_hits.check: ok (${all.length} picks agree with the odds over ${SIMS} seeds)`);
