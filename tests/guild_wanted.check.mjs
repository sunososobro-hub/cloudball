/* Free market = waiting room (#1062 part 1, league/guild_wanted.js). Fixed fixtures, no network. Fails when
 *   - seatFor gives the wrong seat: 先發 for an uncovered position / DH / pitcher role group, 板凳 when it is held but his kind has room,
 *     null for a full guild or a kind with no room;
 *   - wantedBy lists a full guild, or its order is not 先發 first, fan guilds before 系統工會, more room first, then id;
 *   - recommendFor shows anything before RECOMMEND_AFTER_DAYS, lists a 系統工會 or a full guild, or more than RECOMMEND_MAX;
 *   - bad input (no list, bad rows, a player without a kind) gives anything but an empty answer.
 * Usage: node tests/guild_wanted.check.mjs */
import { seatFor, wantedBy, recommendFor, STARTER, BENCH, RECOMMEND_AFTER_DAYS, RECOMMEND_MAX } from '../league/guild_wanted.js';
import { FIELDER_SEATS, PITCHER_SEATS, SP_SEATS, GUILD_SEATS } from '../league/guild_seats.js';

const problems = [], bad = m => problems.push(m);
const bats = (...pos) => pos.map(pos => ({ kind: 'bat', pos })), pits = (...pos) => pos.map(pos => ({ kind: 'pit', pos }));
const fill = (kind, n, pos) => Array.from({ length: n }, () => ({ kind, pos }));
const G = (id, members, system = false) => ({ id, name: id, system, members });
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };

const ss = { kind: 'bat', pos: 'SS' }, dh = { kind: 'bat', pos: 'DH' }, sp = { kind: 'pit', pos: 'SP' }, cl = { kind: 'pit', pos: 'CL' };
eq(seatFor(G('a', []), ss), STARTER, 'empty guild, SS');
eq(seatFor(G('a', bats('SS')), ss), BENCH, 'SS held');
eq(seatFor(G('a', bats('C', '1B')), dh), STARTER, 'DH open');
eq(seatFor(G('a', bats('DH')), dh), BENCH, 'DH held');
eq(seatFor(G('a', bats('C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'C')), dh), STARTER, 'eight spots + a second C: DH still open');
eq(seatFor(G('a', fill('bat', FIELDER_SEATS, 'C')), ss), null, 'no fielder room');
eq(seatFor(G('a', fill('bat', FIELDER_SEATS, 'C')), sp), STARTER, 'fielders full, pitcher still fits');
eq(seatFor(G('a', fill('pit', SP_SEATS, 'SP')), sp), BENCH, 'rotation full');
eq(seatFor(G('a', fill('pit', SP_SEATS, 'SP')), cl), STARTER, 'closer open');
eq(seatFor(G('a', fill('pit', PITCHER_SEATS, 'RP')), sp), null, 'no pitcher room');
eq(seatFor(G('a', [...fill('bat', FIELDER_SEATS, 'C'), ...fill('pit', PITCHER_SEATS, 'RP')]), ss), null, 'full guild');
if (FIELDER_SEATS + PITCHER_SEATS !== GUILD_SEATS) bad('seat constants moved: recheck this file');
eq(seatFor(G('a', []), { kind: 'x', pos: 'SS' }), null, 'bad kind');
eq(seatFor(G('a', [null, 3, { kind: 'q' }]), ss), STARTER, 'bad member rows are ignored');

const guilds = [
  G('sys-a', [], true),                                  /* 系統工會, starter seat, most room */
  G('f2', bats('C')),                                    /* fan, starter */
  G('f1', bats('C', '1B', '2B')),                        /* fan, starter, less room */
  G('f0', bats('SS')),                                   /* fan, bench */
  G('f3', [...fill('bat', FIELDER_SEATS, 'C')]),        /* no fielder room */
  G('f4', bats('LF')),                                   /* fan, starter, same room as f2 -> id order */
  null, { id: 7 },
];
eq(wantedBy(guilds, ss).map(w => `${w.guild.id}:${w.seat}`), [`f2:${STARTER}`, `f4:${STARTER}`, `f1:${STARTER}`, `sys-a:${STARTER}`, `f0:${BENCH}`], 'wantedBy order');
eq(recommendFor(guilds, ss, RECOMMEND_AFTER_DAYS - 1), [], 'nothing before N days');
eq(recommendFor(guilds, ss, Number.NaN), [], 'no day count');
const rec = recommendFor(guilds, ss, RECOMMEND_AFTER_DAYS);
eq(rec.map(w => w.guild.id), ['f2', 'f4', 'f1'].slice(0, RECOMMEND_MAX), 'recommendation order');
if (rec.some(w => w.guild.system || w.guild.id === 'f3')) bad('a 系統工會 or a full guild is recommended');
eq(recommendFor(guilds.filter(g => g && g.id === 'f0'), ss, 99).map(w => w.seat), [BENCH], 'a bench seat is still recommended when it is the only one');
eq(wantedBy(undefined, ss), [], 'no list');
eq(recommendFor([G('sys-b', [], true)], ss, 99), [], 'only 系統工會 left');

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('guild_wanted ok');
