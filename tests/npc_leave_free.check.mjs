/* NPC leavers listed in the 自由市場 (#978 part 6): league/npc_leave.js freeLeavers over the recorded night moves, ui/site/shared.js mergeLeavers, the fa tab.
 * Fails when
 *   - a leaver whose latest move went to 'free' is missing, listed twice, or listed after a later move seated him in a 系統工會;
 *   - a move without a `player` snapshot is listed (nothing to show), or the order is not newest night first, then name;
 *   - the 自由市場 tab does not show him (name, overall, 系統 tag), shows a second card for a name already on the site, or a team list gains him;
 *   - same input = different output.
 * Usage: node tests/npc_leave_free.check.mjs */
import * as L from '../league/npc_leave.js';
import { guildNight } from '../league/guild_night.js';
import { combine, mergeLeavers, render } from '../ui/site-data.js';

const problems = [], bad = m => problems.push(m);
const snap = (kind, ovr, pos) => ({ kind, ovr, pos, npc: true });
const nights = [
  { night: 7, moves: [{ guild: 'g-a', id: '林阿北', to: 'free', player: snap('bat', 61, 'SS') }, { guild: 'g-b', id: '王小投', to: 'sys-x', player: snap('pit', 58, 'SP') }] },
  { night: 14, moves: [{ guild: 'g-c', id: '陳離開', to: 'free', player: snap('pit', 66, 'CL') }, { guild: 'g-c', id: '無快照', to: 'free' }] },
  { night: 21, moves: [{ guild: 'sys-x', id: '王小投', to: 'free', player: snap('pit', 58, 'SP') }, { guild: 'g-a', id: '張再走', to: 'free', player: snap('bat', 50, 'CF') }] },
  { night: 28, moves: [{ guild: 'g-d', id: '林阿北', to: 'sys-y', player: snap('bat', 61, 'SS') }] },
];
const list = L.freeLeavers(L.movesFrom(nights, Infinity));
const names = list.map(l => l.name).join();
if (names !== '張再走,王小投,陳離開') bad(`free leavers must be the latest 'free' moves with a snapshot, newest night then name: got ${names}`);
if (list.some(l => l.name === '林阿北')) bad('a leaver seated in a 系統工會 by a later move must leave the 自由市場');
if (list.some(l => l.name === '無快照')) bad('a move without a player snapshot has nothing to show');
const w = list.find(l => l.name === '王小投');
if (!w || w.from !== 'sys-x' || w.night !== 21 || w.kind !== 'pit' || w.ovr !== 58) bad('a leaver keeps the guild he left last, the night, his kind and overall');
if (JSON.stringify(L.freeLeavers(L.movesFrom(nights, Infinity))) !== JSON.stringify(list)) bad('same input must give the same list');
if (L.freeLeavers(null).length || L.freeLeavers(L.movesFrom(nights, 10)).map(l => l.name).join() !== '林阿北') bad('history cut at a night must list only the moves before it');

/* the moves the night file writes are what the page reads back */
const file = guildNight({ exp: { guilds: [] }, date: '2026-12-01', commit: 'c', season: 1, night: 7, moves: nights[0].moves, play: () => null, rosterOf: () => null });
const text = Object.entries(file).find(([p]) => /night-/.test(p));
if (!text || L.freeLeavers(L.movesFrom([JSON.parse(text[1])], Infinity)).map(l => l.name).join() !== '林阿北') bad('a leaver written in a night file must come back from it');

const d = combine({ teams: { season: '1', teams: [{ id: 't1', name: '測試隊' }] }, players: { p1: { name: '陳離開', team: null, tier: 3, role: 'P', pos: 'RP', overall: 40, abilities: {} } } });
const m = mergeLeavers(d, list), fa = render('fa', m, '', 'p') + render('fa', m, '', 'b');   /* #1455 part 5: rows, 投手 / 野手 switch */
for (const n of ['張再走', '王小投']) if (!fa.includes(n)) bad(`the 自由市場 tab must show the leaver ${n}`);
if (fa.split('陳離開').length - 1 !== 1) bad('a leaver whose name is already on the site must not get a second card');
if (fa.includes('系統') || fa.includes('真人') || !fa.includes('>50<')) bad('a leaver row shows his overall and no tag (a 系統 tag is gone since #1455, 真人 is for a real person only)');
if (Object.values(m.players).some(p => p.team != null && p.left)) bad('a leaver joins no team');
if (mergeLeavers(d, null).players !== d.players && Object.keys(mergeLeavers(d, null).players).length !== 1) bad('no leavers = the site as it was');
if (d.players['left:張再走']) bad('mergeLeavers must not change its input');

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`npc_leave_free: ok (${list.length} free leavers)`);
