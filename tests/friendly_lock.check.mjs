/* 友誼賽 choice in the 預測 lock and its nightly rebuild (#1299 part b1 lock). Fails when
 *   - lockGame with no choice (or 平衡 in his own band) does not give today's lock shape and hash,
 *   - a lock with a choice does not survive the server's cleanGame byte for byte, or cleanGame keeps a malformed band / ap,
 *   - for any band x 打法 (and each 投法 of a starter) the nightly replayLock does not play the same game, byte for byte, as the
 *     engine on applyChoice seeded predSeed (rule 11), or judges another slot than the one he batted in,
 *   - a lock whose hash or choice does not match what he could play is not void,
 *   - the browser odds cache key does not tell the presets apart.
 * Usage: node tests/friendly_lock.check.mjs */
import * as engine from '../engine/index.js';
import { BANDS, PRESETS, bandOf, applyChoice, playSlot } from '../league/friendly_choice.js';
import { lineupHash, oddsKey, ratingsHash } from '../league/odds.js';
import { replayLock, gameOutcome } from '../league/pred_hits.js';
import { predSeed } from '../league/effort.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { matchupOf, whoOf, lockGame } from '../ui/friendly_pick.js';
import { cleanGame } from '../functions/lib/agents.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_lock.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), COMMIT = 'c'.repeat(40), DATE = '2026-12-01', SIMS = 40, BEACON = 'ab'.repeat(32);
const PID = 'fa-1a2b3c', player = { name: 'Fay Free', kind: 'bat', ovr: 71, pos: 'SS' }, GUILD = freeGuildId(PID);

const pool = teamIds.map((t, i) => ({ kind: 'team', id: i }));
const opp = opponentForGame({ day: DATE, guildId: GUILD, pool, exclude: [] }, 1);
const fv = freeView(PID, player), view = { ...fv, members: fv.members.map(x => ({ ...x, me: true })) };
const m = matchupOf(friendlyLink({ g: fv, pick: { kind: 'team', id: Number(opp.id) }, opps: [], median: undefined, seed: 0, commit: COMMIT, teamIds }).link, ROSTERS);
if (!m) { console.error('friendly_lock.check FAIL: no matchup'); process.exit(1); }
const who = whoOf(m, view), A = { oppId: `team:${opp.id}`, guildId: GUILD, date: DATE, commit: COMMIT };
if (!Number.isInteger(who.slot)) fail('test player is not in the nine');

/* no choice = today's lock */
const plain = lockGame(m, view, A);
const today = { opp: A.oppId, guild: GUILD, date: DATE, hash: lineupHash(m.rosters[0]), slot: who.slot, sp: false, commit: COMMIT, ovr: ratingsHash(m.rosters[0]) };   /* #1654: + ovr */
if (JSON.stringify(plain) !== JSON.stringify(today)) fail('lock without a choice changed shape: ' + JSON.stringify(plain));
if (JSON.stringify(lockGame(m, view, A, { band: bandOf(who.slot), ap: 'balanced' })) !== JSON.stringify(today)) fail('平衡 in his band is not today\'s lock');

/* malformed choices never pass the server */
for (const x of [{ band: 'x' }, { ap: 'turbo' }, { band: 1 }, { ap: null }]) if (cleanGame({ ...today, ...x })) fail('cleanGame kept ' + JSON.stringify(x));

const lockOf = (game, n) => ({ pid: PID, guildId: GUILD, n, pick: { id: 'win', p: 0.5, game }, roles: [] });
const R = { engine, commit: COMMIT, beacon: BEACON, matchup: m, sims: SIMS };
const direct = (a, n) => JSON.stringify(gameOutcome(engine.simGame(predSeed(BEACON, PID, n), {}, { teams: [0, 1], starters: a.starters, rosters: a.rosters, ...(a.agents ? { agents: a.agents } : {}) })));

/* every band x 打法: lock -> server -> nightly replay = the game he played */
let n = 0;
const outcomes = new Set();
for (const band of [null, ...Object.keys(BANDS)]) for (const ap of Object.keys(PRESETS.bat)) {
  const c = { band, ap }, g = lockGame(m, view, A, c);
  if (JSON.stringify(cleanGame(g)) !== JSON.stringify(g)) fail(`cleanGame changed the lock of ${JSON.stringify(c)}: ${JSON.stringify(cleanGame(g))}`);
  const a = applyChoice(m, who, c);
  if (g.hash !== lineupHash(a.rosters[0])) fail(`${JSON.stringify(c)}: hash is not the played nine`);
  const e = replayLock(lockOf(cleanGame(g), ++n), R);
  if (e.outcome === null) { fail(`${JSON.stringify(c)}: replay voided`); continue; }
  if (JSON.stringify(e.outcome) !== direct(a, n)) fail(`${JSON.stringify(c)}: replay is not the game he played`);
  if (e.slot !== playSlot(who, c)) fail(`${JSON.stringify(c)}: judged slot ${e.slot}, he batted ${playSlot(who, c)}`);
  if (JSON.stringify(replayLock(lockOf(cleanGame(g), n), R)) !== JSON.stringify(e)) fail(`${JSON.stringify(c)}: replayed twice, other bytes`);
  outcomes.add(direct(a, 1));
}
if (outcomes.size < 2) fail('choices never changed the game on one seed');

/* the starter's 投法 */
const spLock = ap => ({ ...today, slot: null, sp: true, ...(ap !== 'balanced' ? { ap } : {}) });
for (const ap of Object.keys(PRESETS.pit)) {
  const e = replayLock(lockOf(spLock(ap), ++n), R), a = applyChoice(m, { slot: null, isSP: true }, { ap });
  if (e.outcome === null || JSON.stringify(e.outcome) !== direct(a, n)) fail(`starter ${ap}: replay is not the game he played`);
}

/* 後援 (#1299 b1 rest): a team pick replays the game he played in relief; a starter pick is not offered (void) */
{
  const a = applyChoice(m, { slot: null, isSP: true }, { band: 'pen' }), pen = { ...spLock('balanced'), band: 'pen', ovr: ratingsHash(a.rosters[0]) };   /* #1654: ovr of the roster he played */
  const e = replayLock(lockOf(pen, ++n), R);
  if (e.outcome === null || JSON.stringify(e.outcome) !== direct(a, n)) fail('後援: replay is not the game he played');
  const kPick = g => ({ ...lockOf(g, n), pick: { id: 'k-over-4.5', p: 0.5, game: g } });
  if (replayLock(kPick(spLock('balanced')), R).outcome === null) fail('先發: the 5K+ starter pick is not judged');
  if (replayLock(kPick(pen), R).outcome !== null) fail('後援: a starter pick was judged');
  if (oddsKey({ date: DATE, guildId: GUILD, oppId: A.oppId, rosters: m.rosters, pen: true }) === oddsKey({ date: DATE, guildId: GUILD, oppId: A.oppId, rosters: m.rosters })) fail('odds cache key does not tell 後援 apart');
}

/* void: a band whose hash is the unchanged nine, a choice he could not make */
const other = Object.keys(BANDS).find(b => b !== bandOf(who.slot));
if (replayLock(lockOf({ ...today, band: other }, 1), R).outcome !== null) fail('a band lock with the unchanged nine hash is not void');
if (replayLock(lockOf({ ...today, ap: 'power' }, 1), R).outcome !== null) fail('a batter lock with a pitcher preset is not void');

/* browser cache: one table per preset */
const keyOf = ap => oddsKey({ date: DATE, guildId: GUILD, oppId: A.oppId, rosters: m.rosters, ap });
if (keyOf('balanced') !== oddsKey({ date: DATE, guildId: GUILD, oppId: A.oppId, rosters: m.rosters })) fail('平衡 changed the odds cache key');
if (new Set(Object.keys(PRESETS.bat).map(keyOf)).size !== 3) fail('odds cache key does not tell the presets apart');

if (bad) process.exit(1);
console.log('friendly_lock.check OK');
