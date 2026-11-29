/* Leavers' day -> night mapping and destinations (#978 part 2): league/tools/guild_night.mjs nightJoined / leaverMoves / withoutLeavers(date).
 * Fails when
 *   - `player.joined` (a UTC day) is not turned into a night index (before the season = 0, fans and no date untouched);
 *   - a member who joined late is judged from the first night (he must not leave early);
 *   - a leaver is placed twice, not on the lowest short 系統工會 seat, not on the 自由市場 when none is short, or leaves on a night he is not due;
 *   - same input = different output.
 * Usage: node tests/npc_leave_move.check.mjs */
import * as L from '../league/npc_leave.js';
import { GUILD_SEATS } from '../league/guild_seats.js';   /* #1046: a 系統工會 holds GUILD_SEATS (26); the fixtures are one short / full */
import { nightJoined, leaverMoves, withoutLeavers, DAY_MS } from '../league/tools/guild_night.mjs';

const problems = [], bad = m => problems.push(m);
const W = L.WINDOW_NIGHTS, day = s => Math.floor(Date.parse(s) / DAY_MS);
const DATE = '2026-12-15', NIGHT = 2 * W;                       /* night 14 plays on 2026-12-15, so night 0 was 2026-12-01 */
const npc = (name, ovr, joined) => ({ leader: false, coach: false, player: { name, kind: 'bat', ovr, pos: 'LF', npc: true, joined } });
const fan = { leader: true, coach: false, player: { name: 'Fan', kind: 'bat', ovr: 99, pos: 'C', joined: day('2026-12-05') } };

/* 1. day -> night */
const g0 = { id: 'g', members: [npc('Old', 70, day('2026-11-01')), npc('Mid', 70, day('2026-12-08')), fan] };
const j = nightJoined(g0, NIGHT, DATE).members.map(m => m.player.joined);
if (j.join() !== `0,7,${day('2026-12-05')}`) bad(`joined nights = ${j}`);
if (nightJoined(g0, NIGHT, 'x') !== g0) bad('an invalid date must leave the guild as it is');

/* 2. two dormant windows; Late joined at night 7, so he has only one short window and stays */
const nights = [];
for (let n = 0; n < NIGHT; n++) nights.push({ season: 1, night: n, marks: { a: 'dormant', b: 'play', 'sys-x': 'play' } });

const exp = { guilds: [
  { id: 'a', name: 'a', base: 'TPE', members: [npc('Ai', 90, day('2026-12-01')), npc('Late', 60, day('2026-12-08')), fan] },
  { id: 'b', name: 'b', base: 'TPE', members: [npc('Bo', 60, day('2026-12-01'))] },
  { id: 'sys-x', name: 'x', base: 'TPE', members: Array.from({ length: GUILD_SEATS - 1 }, (_, i) => npc('S' + i, 50, day('2026-12-01'))) },
  { id: 'sys-y', name: 'y', base: 'TPE', members: Array.from({ length: GUILD_SEATS }, (_, i) => npc('T' + i, 50, day('2026-12-01'))) },
] };
const mv = leaverMoves(exp, nights, NIGHT, DATE);
if (JSON.stringify(mv) !== JSON.stringify([{ guild: 'a', id: 'Ai', to: 'sys-x' }])) bad(`moves at night ${NIGHT} = ${JSON.stringify(mv)}`);
if (leaverMoves(exp, nights, NIGHT - 1, DATE).length) bad('a leaver on a night that is not a window end');
if (leaverMoves(exp, nights, NIGHT, DATE).length !== 1) bad('Late (joined at night 7) left with Ai');
/* no short 系統工會 seat -> 自由市場 */
const full = { guilds: exp.guilds.map(g => (g.id === 'sys-x' ? { ...g, members: g.members.concat(npc('S' + (GUILD_SEATS - 1), 50, 0)) } : g)) };
const mv2 = leaverMoves(full, nights, NIGHT, DATE);
if (mv2.length !== 1 || mv2[0].to !== 'free') bad(`full 系統工會 -> ${JSON.stringify(mv2)}`);
/* a leaver is placed once: the seat Ai takes is not offered twice */
const two = { guilds: [{ id: 'a', name: 'a', base: 'TPE', members: [npc('Ai', 90, day('2026-12-01'))] }, { id: 'c', name: 'c', base: 'TPE', members: [npc('Cy', 80, day('2026-12-01'))] }, exp.guilds[2]] };
const nights2 = nights.map(n => ({ ...n, marks: { ...n.marks, c: 'dormant' } }));
const mv3 = leaverMoves(two, nights2, NIGHT, DATE);
if (mv3.map(m => m.to).join() !== 'sys-x,free') bad(`one seat, two leavers -> ${mv3.map(m => m.to)}`);
/* a 系統工會 NPC who leaves for being benched does not bounce back into the seat he just freed (cooldown) */
const sysExp = { guilds: [{ id: 'sys-a', name: 'a', base: 'TPE', members: [npc('Za', 90, day('2026-12-01'))] }, { id: 'sys-b', name: 'b', base: 'TPE', members: Array.from({ length: GUILD_SEATS }, (_, i) => npc('U' + i, 50, day('2026-12-01'))) }] };
const nightsA = nights.map(n => ({ ...n, marks: { 'sys-a': 'dormant', 'sys-b': 'play' } }));
const mv4 = leaverMoves(sysExp, nightsA, NIGHT, DATE);
if (mv4.length !== 1 || mv4[0].to !== 'free') bad(`a leaver bounced back to his own guild or sys-b is full: ${JSON.stringify(mv4)}`);
if (L.destinations([{ id: 'Z', from: 'sys-a' }], [{ id: 'sys-a', open: 1 }, { id: 'sys-b', open: 1 }])[0].to !== 'sys-b') bad('destinations must skip the guild he left');
/* 3. withoutLeavers(date) takes the leaver out of the lock export, fans stay */
const names = withoutLeavers(exp, nights, NIGHT, DATE).guilds[0].members.map(m => m.player.name);
if (names.includes('Ai') || !names.includes('Late') || !names.includes('Fan')) bad(`lock members = ${names}`);
if (JSON.stringify(leaverMoves(exp, nights, NIGHT, DATE)) !== JSON.stringify(leaverMoves(structuredClone(exp), structuredClone(nights), NIGHT, DATE))) bad('same input, different moves');

if (problems.length) { console.error('npc_leave_move check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('npc_leave_move check OK');
