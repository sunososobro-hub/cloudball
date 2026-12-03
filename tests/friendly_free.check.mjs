/* 友誼賽 of a guildless player (#1307 part 3a, league/friendly_free.js). Fails when
 *   - the same UTC+8 day + pid does not draw the same slate, or another pid / day draws the same one every time,
 *   - a guildless player's lock (guild 'free-<pid>') is not rebuilt at night (league/tools/pred_hits.mjs hitsOf over a page-level `free`
 *     entry) on the same game the browser box built (freeView -> friendlyLink seed 0 -> matchupOf), byte for byte, or is judged void,
 *   - that lock is judged when his entry is missing from the export, or a malformed 'free-' id is read,
 *   - the server's lock shape (functions/lib/agents.js cleanGame) drops a 'free-<pid>' guild or keeps a malformed one,
 *   - (part 3b) freeMine (GET /api/guild `free` -> the ui/guild.js box's view) does not mark him as member 0, builds another link than freeView,
 *     or accepts a guild entry / junk,
 *   - the same input gives other bytes (rule 11).
 * Usage: node tests/friendly_free.check.mjs */
import * as engine from '../engine/index.js';
import { hitsOf } from '../league/tools/pred_hits.mjs';
import { replayLock, locksOf, hitsShard } from '../league/pred_hits.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, isFreeGuildId, freeExport, freeView, freeMine } from '../league/friendly_free.js';
import { myMemberIndex } from '../league/practice_guild.js';
import { friendlySlate, opponentForGame } from '../league/friendly_slate.js';
import { matchupOf } from '../ui/friendly_pick.js';
import { lineupHash } from '../league/odds.js';
import { utc8Day } from '../league/effort.js';
import { cleanGame } from '../functions/lib/agents.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_free.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), commit = 'c'.repeat(40), SIMS = 30, DATE = '2026-12-01', BEACON = 'ab'.repeat(32);
const at = hhmm => Date.parse(`${DATE}T${hhmm}:00+08:00`);
const PID = 'fa-1a2b3c', player = { name: 'Fay Free', kind: 'bat', ovr: 71, pos: 'SS' };

/* ids */
if (freeGuildId(PID) !== 'free-fa-1a2b3c' || !isFreeGuildId(freeGuildId(PID))) fail('freeGuildId of a pid');
for (const p of ['', 'FA-X', 'a b', 'x'.repeat(41)]) if (freeGuildId(p) !== null) fail('freeGuildId accepted ' + JSON.stringify(p));
if (isFreeGuildId('abcdef012345') || isFreeGuildId('sys-hawks')) fail('a guild id read as a free one');

/* slate: keyed by day + pid */
const pool = teamIds.map((t, i) => ({ kind: 'team', id: i }));
const slate = (pid, day) => friendlySlate({ day, guildId: freeGuildId(pid), pool, exclude: [] });
if (JSON.stringify(slate(PID, DATE)) !== JSON.stringify(slate(PID, DATE))) fail('same day + pid gave another slate');
const others = ['fa-1', 'fa-2', 'fa-3', 'fa-4', 'fa-5'].map(p => JSON.stringify(slate(p, DATE)));
if (others.every(s => s === JSON.stringify(slate(PID, DATE)))) fail('every pid draws the same slate');
if (['2026-12-02', '2026-12-03', '2026-12-04'].every(d => JSON.stringify(slate(PID, d)) === JSON.stringify(slate(PID, DATE)))) fail('every day draws the same slate');

/* the browser box: his one-member 球團 on stand-ins against game 1's computer opponent */
const opp = opponentForGame({ day: DATE, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
const oppId = `team:${opp.id}`;
const built = () => matchupOf(friendlyLink({ g: freeView(PID, player), pick: { kind: 'team', id: Number(opp.id) }, opps: [], median: undefined, seed: 0, commit, teamIds }).link, ROSTERS);
const m = built();
if (JSON.stringify(built()) !== JSON.stringify(m)) fail('the browser matchup is not the same bytes twice');
const game = { opp: oppId, guild: freeGuildId(PID), date: DATE, hash: lineupHash(m.rosters[0]), slot: null, sp: false, commit };
if (JSON.stringify(cleanGame(game)) !== JSON.stringify(game)) fail('cleanGame dropped a free-<pid> lock: ' + JSON.stringify(cleanGame(game)));
if (cleanGame({ ...game, guild: 'free-' }) || cleanGame({ ...game, guild: 'free-A B' })) fail('cleanGame kept a malformed free guild');
const row = { d: utc8Day(at('10:00')), pid: PID, guild: freeGuildId(PID), n: 1, lockedAt: at('10:00'), roles: [], pick: { id: 'win', p: 0.5, game } };

/* the night: his entry rides as page-level `free` */
const pages = [{ guilds: [], free: [freeExport(PID, player)], preds: [row] }];
const run = p => hitsOf({ pages: p, date: DATE, commit, engine, beaconOf: async () => BEACON, lockFiles: {}, players: null, teamIds, sims: SIMS });
const shard = await run(pages);
const want = replayLock(locksOf(pages, row.d)[0], { engine, commit, beacon: BEACON, matchup: m, sims: SIMS });
const got = (shard.players[PID] || [])[0];
if (!got || got.void) fail('the guildless lock was not judged: ' + JSON.stringify(shard.players[PID]));
if (JSON.stringify(hitsShard(DATE, commit, [want])) !== JSON.stringify(shard)) fail('the night did not replay the browser matchup');
if (want.outcome === null) fail('replayLock on the browser matchup is void: ' + JSON.stringify(want));
if (JSON.stringify(await run(pages)) !== JSON.stringify(shard)) fail('same input gave other bytes (rule 11)');
const gone = await run([{ guilds: [], free: [], preds: [row] }]);
if (!gone.players[PID] || !gone.players[PID][0].void) fail('a lock with no export entry was judged: ' + JSON.stringify(gone.players[PID]));
const badId = await run([{ guilds: [], free: [{ ...freeExport(PID, player), id: 'free-A B' }], preds: [{ ...row, guild: 'free-A B', pick: { ...row.pick, game: { ...game, guild: 'free-A B' } } }] }]);
if (Object.values(badId.players).flat().some(x => !x.void)) fail('a malformed free id was read');

/* part 3b: the box's view (freeMine) plays the same game as freeView and seats him as member 0 */
const mine = freeMine(freeExport(PID, player));
if (!mine || mine.id !== freeGuildId(PID) || myMemberIndex(mine) !== 0) fail('freeMine must mark him as member 0: ' + JSON.stringify(mine));
const linkOf = g => friendlyLink({ g, pick: { kind: 'team', id: Number(opp.id) }, opps: [], median: undefined, seed: 7, commit, teamIds }).link;
if (mine && linkOf(mine) !== linkOf(freeView(PID, player))) fail('freeMine builds another link than freeView');
for (const x of [null, {}, { ...freeExport(PID, player), id: 'abcdef012345' }, { ...freeExport(PID, player), members: [] }]) if (freeMine(x) !== null) fail('freeMine accepted ' + JSON.stringify(x));

if (bad) process.exit(1);
console.log(`friendly_free.check: ok (slate per day + pid, ${PID} lock rebuilt and judged)`);
