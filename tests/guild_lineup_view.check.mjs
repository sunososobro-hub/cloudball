/* Guild lineup view (#1121, league/guild_lineup_view.js + ui/guild.js). Fixed fixtures, no network. Fails when
 *   - an empty guild shows a member in any lineup spot or rotation slot;
 *   - a batter / SP is not shown in the spot the game seats him in (his own name, overall and the seat's position);
 *   - the guild or the base roster is edited, or the same input gives another answer;
 *   - ui/guild.js still prints 「位置 N」 spots only, or lists the rotation as 「先發 N 號」 even when names are known, or has no 「空缺（替補上場）」.
 * Usage: node tests/guild_lineup_view.check.mjs */
import { readFileSync } from 'node:fs';
import { siteRoster } from '../league/site_roster.js';
import { guildRoster } from '../league/guild_roster.js';
import { lineupSeats, ROTATION_SLOTS } from '../league/guild_lineup_view.js';

const bad = [];
const players = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8'));
const base = siteRoster(players, 'owls', 1), baseJson = JSON.stringify(base);
const mem = (name, kind, ovr, pos) => ({ leader: false, coach: false, player: { name, kind, ovr, pos } });
const shortstop = base.bat.findIndex(p => p.pos === 'SS');

const empty = lineupSeats({ id: 'aaaaaaaaaaaa', members: [] }, base);
if (empty.bat.length !== 9 || empty.sp.length !== ROTATION_SLOTS) bad.push(`empty guild: ${empty.bat.length} spots, ${empty.sp.length} slots`);
if (empty.bat.some(s => s.member) || empty.sp.some(s => s.member)) bad.push('empty guild shows a member');
if (empty.bat.some((s, k) => s.pos !== base.bat[k].pos)) bad.push('empty guild: a spot lost its position');

const guild = { id: 'aaaaaaaaaaaa', members: [mem('阿明', 'bat', 77, 'SS'), mem('小華', 'pit', 66, 'SP'), mem('老李', 'bat', 55, 'C')] };
const guildJson = JSON.stringify(guild);
const v = lineupSeats(guild, base), again = lineupSeats(guild, base);
const ss = v.bat[shortstop];
if (!ss || !ss.member || ss.member.name !== '阿明' || ss.member.ovr !== 77 || ss.pos !== 'SS') bad.push(`the SS member is not in the SS spot: ${JSON.stringify(ss)}`);
const c = v.bat[base.bat.findIndex(p => p.pos === 'C')];
if (!c.member || c.member.name !== '老李') bad.push('the C member is not in the C spot');
if (v.bat.filter(s => s.member).length !== 2) bad.push('a spot without a member shows one');
if (!v.sp[0].member || v.sp[0].member.name !== '小華' || v.sp[0].member.ovr !== 66) bad.push(`the SP member is not rotation slot 1: ${JSON.stringify(v.sp[0])}`);
if (v.sp.slice(1).some(s => s.member)) bad.push('an empty rotation slot shows a member');
/* the same seats the game uses */
const { roster } = guildRoster(guild, base);
v.bat.forEach((s, k) => { if ((roster.bat[k] !== base.bat[k]) !== !!s.member) bad.push(`spot ${k} disagrees with guildRoster`); });
if (JSON.stringify(v) !== JSON.stringify(again)) bad.push('the same input gave another answer');
if (JSON.stringify(guild) !== guildJson || JSON.stringify(base) !== baseJson) bad.push('lineupSeats edited its input');

const ui = readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8');
if (!ui.includes('lineupSeats(')) bad.push('ui/guild.js does not read the seats from league/guild_lineup_view.js');
if (!ui.includes('空缺（替補上場）')) bad.push('ui/guild.js has no 「空缺（替補上場）」 line');
if (!/seatText\(seat\.member\)/.test(ui)) bad.push('ui/guild.js does not print name, position and 綜合 of a lineup spot');
const src = readFileSync(new URL('../league/guild_lineup_view.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
if (/Math\.random|Date|fetch\(|document|localStorage/.test(src)) bad.push('guild_lineup_view.js uses randomness, the clock, the DOM or the network');

if (bad.length) { console.error('guild_lineup_view.check FAILED:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log('guild_lineup_view.check ok');
