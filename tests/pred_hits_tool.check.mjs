/* league/tools/pred_hits.mjs hitsOf (#1208 part 5): the nightly 預測 recompute over the export. Fails when
 *   - a lock against a computer team or a guild is not replayed on the matchup the browser box built (friendlyLink seed 0 -> matchupOf),
 *     i.e. its entry differs from replayLock on that matchup, or the shard is not hitsShard of those entries,
 *   - the guild opponent is read from another lock file than the one in force at lockedAt (newest night whose 20:00 Taipei kickoff
 *     is at or before lockedAt),
 *   - a lock whose guild changed its batting order since, whose round has no beacon, or whose guild is missing from the export
 *     is judged instead of void, or a lock of another day is kept,
 *   - the same input gives other bytes (rule 11).
 * Usage: node tests/pred_hits_tool.check.mjs */
import * as engine from '../engine/index.js';
import { hitsOf, lockInForce, kickoffMs } from '../league/tools/pred_hits.mjs';
import { replayLock, locksOf, hitsShard } from '../league/pred_hits.js';
import { friendlyLink, exportView } from '../league/friendly_link.js';
import { versusOpponents } from '../league/guild_versus.js';
import { matchupOf } from '../ui/friendly_pick.js';
import { lineupHash } from '../league/odds.js';
import { utc8Day } from '../league/effort.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('pred_hits_tool.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), commit = 'c'.repeat(40), SIMS = 30, DATE = '2026-12-01', BEACON = 'ab'.repeat(32);
const at = hhmm => Date.parse(`${DATE}T${hhmm}:00+08:00`);

const mem = (name, kind, pos, ovr, extra = {}) => ({ leader: false, coach: false, player: { name, kind, pos, ovr }, ...extra });
const members = [mem('Ann Tester', 'bat', ROSTERS[1].bat[3].pos, 77, { leader: true }), mem('Cy Tester', 'bat', 'C', 64), mem('Bo Tester', 'pit', 'SP', 70, { coach: true })];
const exp = { id: 'abcdef012345', name: 'Testers', base: teamIds[1], settings: null, sp: 1, bo: [8, 7, 6, 5, 4, 3, 2, 1, 0], members };
const rival = (bo, name) => ({ id: 'fedcba987654', name: 'Rivals', base: teamIds[3], sp: 1, bo, members: [mem(name, 'bat', 'SS', 72), mem('Flo Rival', 'pit', 'SP', 69)] });
const lockFiles = { '2026-11-30': { guilds: [rival([0, 1, 2, 3, 4, 5, 6, 7, 8], 'Ed Rival')] }, [DATE]: { guilds: [rival([1, 0, 2, 3, 4, 5, 6, 7, 8], 'Hal Rival')] } };

/* the matchup the browser built: the export guild as the page shows it, the lock file the page read */
const built = (oppId, lockFile) => {
  const g = exportView(exp), [kind, id] = oppId.split(':'), pick = kind === 'team' ? { kind, id: Number(id) } : { kind, id };
  const r = friendlyLink({ g, pick, opps: versusOpponents(lockFile, g), median: undefined, seed: 0, commit, teamIds });
  return matchupOf(r.link, ROSTERS);
};
const row = (pid, n, lockedAt, oppId, lockFile, extra = {}) => {
  const m = built(oppId, lockFile);
  return { d: utc8Day(lockedAt), pid, guild: exp.id, n, lockedAt, roles: ['leader'],
    pick: { id: 'win', p: 0.5, game: { opp: oppId, guild: exp.id, date: DATE, hash: lineupHash(m.rosters[0]), slot: null, sp: false, commit } }, ...extra };
};
const rows = [
  row('p1', 1, at('10:00'), 'team:2', null),                        /* computer opponent */
  row('p1', 2, at('13:00'), 'guild:fedcba987654', lockFiles['2026-11-30']),   /* before tonight's kickoff: yesterday's lock */
  row('p2', 1, at('21:00'), 'guild:fedcba987654', lockFiles[DATE]),           /* after tonight's kickoff: tonight's lock */
  row('p3', 1, at('11:00'), 'team:2', null),                        /* no beacon for its round */
  row('p4', 1, at('11:30'), 'team:2', null, { guild: 'nothere12345' }),       /* guild gone from the export */
  row('p5', 1, at('12:00'), 'team:2', null, { d: utc8Day(at('12:00')) - 1 }), /* another day */
];
const noBeacon = locksOf([{ preds: [rows[3]] }], utc8Day(at('11:00')))[0].round;
const beaconOf = async r => (r === noBeacon ? null : BEACON);
const pages = [{ guilds: [exp], preds: rows }];

if (lockInForce(lockFiles, at('19:59')) !== lockFiles['2026-11-30'] || lockInForce(lockFiles, kickoffMs(DATE)) !== lockFiles[DATE]) fail('lockInForce does not switch at the 20:00 Taipei kickoff');

const shard = await hitsOf({ pages, date: DATE, commit, engine, beaconOf, lockFiles, players: null, teamIds, sims: SIMS });
const want = [];
for (const l of locksOf(pages, utc8Day(at('00:00')))) {
  const ok = l.guildId === exp.id && l.round !== noBeacon;
  const r = rows.find(x => x.pid === l.pid && x.n === l.n);
  const lf = r.lockedAt >= kickoffMs(DATE) ? lockFiles[DATE] : lockFiles['2026-11-30'];
  want.push(replayLock(l, { engine, commit, beacon: l.round === noBeacon ? null : BEACON, matchup: ok ? built(r.pick.game.opp, r.pick.game.opp.startsWith('guild') ? lf : null) : null, sims: SIMS }));
}
const wantShard = hitsShard(DATE, commit, want);
if (JSON.stringify(shard) !== JSON.stringify(wantShard)) fail('shard is not the replay of the browser matchups: ' + JSON.stringify(shard.players) + ' != ' + JSON.stringify(wantShard.players));
const judged = pid => (shard.players[pid] || []).filter(x => !x.void).length;
if (judged('p1') !== 2) fail('p1: both games (team and guild opponent) should be judged, got ' + JSON.stringify(shard.players.p1));
if (judged('p2') !== 1) fail('p2: a lock after kickoff should read tonight\'s lock file, got ' + JSON.stringify(shard.players.p2));
for (const pid of ['p3', 'p4']) if (!shard.players[pid] || judged(pid) !== 0) fail(pid + ' should be void: ' + JSON.stringify(shard.players[pid]));
if (shard.players.p5) fail('a lock of another day was kept');

/* a lineup changed since the lock: same pages with another batting order -> void */
const moved = await hitsOf({ pages: [{ guilds: [{ ...exp, bo: [0, 1, 2, 3, 4, 5, 6, 7, 8] }], preds: [rows[0]] }], date: DATE, commit, engine, beaconOf, lockFiles, players: null, teamIds, sims: SIMS });
if (!moved.players.p1 || !moved.players.p1[0].void) fail('a changed batting order was judged: ' + JSON.stringify(moved.players.p1));

const again = await hitsOf({ pages, date: DATE, commit, engine, beaconOf, lockFiles, players: null, teamIds, sims: SIMS });
if (JSON.stringify(again) !== JSON.stringify(shard)) fail('same input gave other bytes (rule 11)');

if (bad) process.exit(1);
console.log('pred_hits_tool.check: ok (team + guild opponents replayed, lock file by kickoff, voids, deterministic)');
