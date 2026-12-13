/* 預測 verify + hits shard (#1208 T6a, league/pred_hits.js). Fails when
 *   - over the odds seeds of a matchup, the share of games where a pick hits (pickHit on gameOutcome of the replayed engine game)
 *     differs from the p league/odds.js computeOdds gives that pick (the verifier and the odds would not agree on what a hit is),
 *   - the same game replayed twice gives another outcome (rule 11), or an undecidable pick (unknown id, batter pick without a slot,
 *     starter pick without a starter line) is not null,
 *   - the shard is not keyed by guild and role: a hit of a 'coach' lock misses guilds[g].coach, a holder of both roles is not paid as
 *     leader only, a miss lands in a role list, a member with a counted game misses `played`,
 *   - a game that could not be recomputed is not void, a game past PRED_GAMES or a duplicate game n is kept,
 *   - #1303 part 5: a playerless 領隊's lock (pid LEAD_PID(guild)) is not judged as that guild's 領隊 row: its hit misses guilds[g].leader
 *     or 人氣 (league/guild_pop.js popOf), it lands in `played` or pays a member's own / team draw (league/pred_fold.js jackDraws), or a lead
 *     pid of another guild, without a guild or with a non-team pick is not void,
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
import { computeOdds, oddsSeed, gameSeed, lineupHash, ratingsHash } from '../league/odds.js';
import { cleanGame } from '../functions/lib/agents.js';
import { menu, PRED_GAMES } from '../league/predict.js';
import { gameOutcome, pickHit, paidRoles, hitsShard, locksOf, replayLock } from '../league/pred_hits.js';
import { lockRound, predSeed, LEAD_PID } from '../league/effort.js';
import { isLeadPid } from '../league/pred_hits.js';
import { popOf } from '../league/guild_pop.js';
import { jackDraws } from '../league/pred_fold.js';
import { pay, POP_SCALE } from '../league/predict.js';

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

/* 3b. #1303 part 5: a playerless 領隊's locks are his guild's 領隊 rows, and pay nobody's own player */
const LG = 'g9', LP = LEAD_PID(LG);
const leadEntries = [
  { pid: LP, guildId: LG, n: 1, pick: { id: 'win', p: 0.4 }, roles: ['leader'], slot: null, outcome: W },
  { pid: LP, guildId: LG, n: 2, pick: { id: 'runs-over-6.5', p: 0.5 }, roles: [], slot: null, outcome: L },
  { pid: LP, guildId: LG, n: 3, pick: { id: 'hit', p: 0.6 }, roles: ['leader'], slot: 2, outcome: W },
  { pid: LEAD_PID('g1'), guildId: LG, n: 1, pick: { id: 'win', p: 0.4 }, roles: ['leader'], slot: null, outcome: W },
  { pid: LEAD_PID('g8'), guildId: null, n: 1, pick: { id: 'win', p: 0.4 }, roles: ['leader'], slot: null, outcome: W },
  { pid: 'pm9', guildId: LG, n: 1, pick: { id: 'win', p: 0.5 }, roles: [], slot: 4, outcome: W },
];
const ls = hitsShard('2026-12-02', 'abc1234', leadEntries), g9 = ls.guilds[LG];
if (!isLeadPid(LP) || isLeadPid('pm9') || isLeadPid(null)) fail('isLeadPid');
if (!g9 || JSON.stringify(g9.leader) !== JSON.stringify([{ pid: LP, n: 1, p: 0.4 }])) fail(`a 領隊 lock hit (roles even empty) must pay g9 leader only once: ${JSON.stringify(g9 && g9.leader)}`);
if (g9.coach.length) fail('a 領隊 lock must never pay the coach row');
if (JSON.stringify(g9.played) !== '["pm9"]') fail(`the playerless 領隊 is not a member who played: ${JSON.stringify(g9.played)}`);
if (JSON.stringify(ls.players[LP]) !== JSON.stringify([{ n: 1, p: 0.4, hit: true, id: 'win' }, { n: 2, p: 0.5, hit: false, id: 'runs-over-6.5' }, { n: 3, void: true }])) fail(`a 領隊 batter pick must be void: ${JSON.stringify(ls.players[LP])}`);
if (!ls.players[LEAD_PID('g1')][0].void || (ls.guilds.g1 && ls.guilds.g1.leader.length)) fail('a lead pid of another guild must be void and pay nobody');
if (!ls.players[LEAD_PID('g8')][0].void || Object.keys(ls.guilds).includes('null')) fail('a lead pid without a guild must be void');
if (popOf([ls], LG, '2026-12-02') !== Math.round(pay(0.4) * POP_SCALE)) fail(`人氣 of g9 must count the 領隊 hit: ${popOf([ls], LG, '2026-12-02')}`);
const md = jackDraws('seed-m', 20789, 'pm9', ls);
if (md.length !== 1 || md[0].src !== 'own' || md[0].n !== 1) fail(`the 領隊 hit must give the member no own or team 大覺醒 draw: ${JSON.stringify(md)}`);
if (JSON.stringify(hitsShard('2026-12-02', 'abc1234', [...leadEntries].reverse())) !== JSON.stringify(ls)) fail('a 領隊 shard: entry order changed the bytes');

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
const leadLockRow = { ...locks[0], pid: LEAD_PID('g1'), roles: ['leader'] };
const leadOut = replayLock(leadLockRow, A);
if (JSON.stringify(leadOut.outcome) !== JSON.stringify(gameOutcome(engine.simGame(predSeed(BEACON, LEAD_PID('g1'), 1), {}, { teams: [0, 1], starters: M.starters, rosters })))) fail('replayLock: a 領隊 lock is the game seeded predSeed(beacon, lead pid, n)');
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

/* #1654: a lock carries ratingsHash; a member whose ability moved by one point after the game voids it, never judges another game */
const GAME_OVR = { ...GAME, ovr: ratingsHash(rosters[0]) }, lockOvr = { ...locks[0], pick: { id: 'win', p: 0.31, game: GAME_OVR } };
const grown = { ...rosters[0], bat: rosters[0].bat.map((b, i) => (i === 3 ? { ...b, con: b.con + 0.01 } : b)) };
if (lineupHash(grown) !== lineupHash(rosters[0])) fail('this case must keep the nine\'s names (the old hash alone cannot see it)');
if (ratingsHash(grown) === ratingsHash(rosters[0])) fail('ratingsHash ignores a changed ability');
if (replayLock(lockOvr, A).outcome === null) fail('replayLock: a lock with the unchanged roster abilities must still be judged');
const movedE = replayLock(lockOvr, { ...A, matchup: { rosters: [grown, rosters[1]], starters: M.starters } });
if (movedE.outcome !== null || movedE.pick.p !== null) fail('replayLock: a roster whose ability moved since the lock must be void (not judged as a third game)');
if (replayLock(locks[0], { ...A, matchup: { rosters: [grown, rosters[1]], starters: M.starters } }).outcome === null) fail('replayLock: an older lock without ovr keeps being judged');
const SRV = { ...GAME, guild: 'sys-owls', opp: 'team:2', commit: 'c'.repeat(40) }, SRV_OVR = { ...SRV, ovr: GAME_OVR.ovr };
if (!cleanGame(SRV_OVR) || cleanGame(SRV_OVR).ovr !== GAME_OVR.ovr) fail('server cleanGame lost ovr');
if (cleanGame({ ...SRV_OVR, ovr: 'xyz' }) !== null) fail('server cleanGame kept a malformed ovr');
if (!cleanGame(SRV) || 'ovr' in cleanGame(SRV)) fail('server cleanGame invented ovr for an older lock');

const src = readFileSync(path.join(ROOT, 'league/pred_hits.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const w of ['Math.random', 'Date.now', 'new Date', 'fetch(', 'localStorage', 'XMLHttpRequest', 'import(']) if (src.includes(w)) fail(`league/pred_hits.js uses ${w}`);

if (bad.length) { console.error(bad.map(m => `FAIL: ${m}`).join('\n')); process.exit(1); }
console.log(`pred_hits.check: ok (${all.length} picks agree with the odds over ${SIMS} seeds)`);
