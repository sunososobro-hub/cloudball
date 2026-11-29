/* Leaver moves recorded and applied across nights (#978 part 5): league/npc_leave.js movesFrom / avoidFor / seatMoved, tools/guild_night.mjs moveRecords / withoutLeavers,
 * league/guild_night.js `moves` in the night file. Fails when
 *   - the night file lacks `moves` when given some, or gains a key when none (old files must stay byte for byte);
 *   - a leaver who went to a 系統工會 is not seated there on later nights (once), or a 'free' leaver is seated anywhere;
 *   - the seat he takes is offered to a second leaver on a later night (open seats must count him);
 *   - he is sent back to a guild he left less than REJOIN_COOLDOWN_WINDOWS windows ago, or is held out after the cooldown;
 *   - same input = different output.
 * Usage: node tests/npc_leave_seat.check.mjs */
import * as L from '../league/npc_leave.js';
import { guildNight } from '../league/guild_night.js';
import { leaverMoves, moveRecords, withoutLeavers, DAY_MS } from '../league/tools/guild_night.mjs';

const problems = [], bad = m => problems.push(m);
const W = L.WINDOW_NIGHTS, day = s => Math.floor(Date.parse(s) / DAY_MS);
const DATE = '2026-12-15', NIGHT = 2 * W;
const npc = (name, ovr, joined) => ({ leader: false, coach: false, player: { name, kind: 'bat', ovr, pos: 'LF', npc: true, joined } });
const nights = [];
for (let n = 0; n < NIGHT; n++) nights.push({ season: 1, night: n, marks: { a: 'dormant', 'sys-x': 'play', 'sys-y': 'play' } });
const exp = { guilds: [
  { id: 'a', name: 'a', base: 'TPE', members: [npc('Ai', 90, day('2026-12-01'))] },
  { id: 'sys-x', name: 'x', base: 'TPE', members: Array.from({ length: 9 }, (_, i) => npc('S' + i, 50, day('2026-12-01'))) },
] };

/* 1. the record: a move carries the night and the leaver's player (without `joined`) */
const mv = leaverMoves(exp, nights, NIGHT, DATE), rec = moveRecords(exp, mv, NIGHT);
if (rec.length !== 1 || rec[0].to !== 'sys-x' || rec[0].night !== NIGHT || !rec[0].player || rec[0].player.name !== 'Ai' || 'joined' in rec[0].player) bad(`record = ${JSON.stringify(rec)}`);

/* 2. the night file: moves in it when given, no key when none */
const play = () => ({ score: [1, 0], players: [{}, {}], pitchers: [{}, {}] });
const run = moves => guildNight({ exp: { guilds: exp.guilds.slice(0, 2) }, date: DATE, commit: 'c', season: 1, night: NIGHT, play, rosterOf: g => g, ...(moves ? { moves } : {}) });
const key = f => Object.keys(f).find(k => /night-/.test(k));
const withMoves = JSON.parse(run(rec)[key(run(rec))]), none = JSON.parse(run()[key(run())]), empty = JSON.parse(run([])[key(run([]))]);
if (JSON.stringify(withMoves.moves) !== JSON.stringify(rec)) bad('night file lost its moves');
if ('moves' in none || 'moves' in empty) bad('a night with no move must not get a `moves` key');

/* 3. later nights: Ai sits in sys-x once, is out of `a`, and takes the seat (sys-x is full again) */
const later = nights.concat([{ season: 1, night: NIGHT, marks: { a: 'dormant', 'sys-x': 'play' }, moves: rec }]);
const next = withoutLeavers(exp, later, NIGHT + 1, '2026-12-16');
const names = id => next.guilds.find(g => g.id === id).members.map(m => m.player.name);
if (names('a').includes('Ai')) bad('Ai still in his old guild');
if (names('sys-x').filter(n => n === 'Ai').length !== 1) bad(`Ai seated ${names('sys-x').filter(n => n === 'Ai').length} times in sys-x`);
if (JSON.stringify(withoutLeavers(next, later, NIGHT + 1, '2026-12-16').guilds[1].members.filter(m => m.player.name === 'Ai').length) !== '1') bad('seating twice');
const seated = next.guilds[1].members.find(m => m.player.name === 'Ai').player;
if (seated.ovr !== 90 || seated.npc !== true || Number.isInteger(seated.joined)) bad(`seated player = ${JSON.stringify(seated)}`);
if (leaverMoves({ guilds: [exp.guilds[0], ...next.guilds.slice(1)] }, later, NIGHT + 1, '2026-12-16').length) bad('a leaver on a night that is not a window end');
const free = [{ guild: 'a', id: 'Ai', to: 'free', night: NIGHT }];
if (withoutLeavers(exp, nights.concat([{ season: 1, night: NIGHT, moves: free }]), NIGHT + 1, '2026-12-16').guilds[1].members.some(m => m.player.name === 'Ai')) bad('a free-market leaver was seated');

/* 4. cooldown across nights: no return before REJOIN_COOLDOWN_WINDOWS windows, allowed after */
const hist = [{ guild: 'sys-x', id: 'Z', to: 'free', night: 14 }];
const cool = L.REJOIN_COOLDOWN_WINDOWS * W;
if (L.avoidFor(hist, 'Z', 14 + cool - 1).join() !== 'sys-x') bad('cooldown not applied inside the window');
if (L.avoidFor(hist, 'Z', 14 + cool).length) bad('cooldown held past the window');
if (L.avoidFor(hist, 'Q', 15).length) bad('cooldown for someone else');
if (L.destinations([{ id: 'Z', from: 'sys-y', avoid: ['sys-x'] }], [{ id: 'sys-x', open: 1 }, { id: 'sys-y', open: 1 }, { id: 'sys-z', open: 1 }])[0].to !== 'sys-z') bad('destinations must skip avoided guilds');
if (L.movesFrom([{ night: 3, moves: [{ guild: 'a', id: 'Q', to: 'free' }] }, { night: 20, moves: [{ guild: 'a', id: 'R', to: 'free' }] }], 10).map(m => m.id).join() !== 'Q') bad('movesFrom must stop before the night');

/* 5. deterministic */
if (JSON.stringify(withoutLeavers(exp, later, NIGHT + 1, '2026-12-16')) !== JSON.stringify(withoutLeavers(structuredClone(exp), structuredClone(later), NIGHT + 1, '2026-12-16'))) bad('same input, different export');

if (problems.length) { console.error('npc_leave_seat check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('npc_leave_seat check OK');
