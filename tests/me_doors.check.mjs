/* #1029 / #1303 part 1: 我的球員 doors, one role per account. No role: two doors (創教練 hidden in the MVP) (建立球員 -> agent.html, 創領隊 = 創團 -> guild.html, 創教練 -> guild.html#coach; the NPC 總教練 note behind ⓘ). A 領隊 (d.myGuild.lead):
 * no 建立球員 door, a 我的球團 card. A player: no 創團 door and no guild hint; a member gets a plain 我的球團 link. A legacy account with both: player view + 我的球團.
 * Usage: node tests/me_doors.check.mjs */
import { view, GUILD_PAGE, AGENT_PAGE, DOOR_PLAYER, DOOR_GUILD, DOOR_COACH, GUILD_NOTE, MY_GUILD, LEAD_NONE } from '../ui/site/me.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const doorCount = h => (h.match(/class="door"/g) || []).length;
/* no role */
const none = view({ players: {} }, '');
if (doorCount(none) !== 2) bad('no role: exactly two doors, 創教練 hidden for the MVP (owner 2026-12-06)');
if (!none.includes(`href="${AGENT_PAGE}"`) || !none.includes(`href="${GUILD_PAGE}"`)) bad('doors must link agent.html and guild.html');
if (!none.includes(DOOR_PLAYER[0]) || !none.includes(DOOR_GUILD[0])) bad('door labels missing');
if (none.includes(DOOR_COACH[0]) || none.includes('#coach')) bad('創教練 door must stay hidden in the MVP');
if (none.includes('總教練你自己當') || !GUILD_NOTE.includes('電腦') || !none.includes(GUILD_NOTE)) bad('創團 door must say the NPC holds 總教練');
if ([DOOR_PLAYER[0], DOOR_GUILD[0], DOOR_COACH[0], MY_GUILD.replace(/^\S+ /, '')].some(l => [...l].length > 4)) bad('labels <= 4 characters (#1296)');
/* 領隊 without a player */
const lead = view({ players: {}, myGuild: { id: 'g1', name: '藍鳥會', lead: true } }, '');
if (doorCount(lead) !== 0) bad('領隊: no door at all (no 建立球員, no second 創團)');
if (lead.includes(`href="${AGENT_PAGE}"`)) bad('領隊: no link to create a player');
if (!lead.includes(`href="${GUILD_PAGE}"`) || !lead.includes(`${MY_GUILD}：藍鳥會`) || !lead.includes(LEAD_NONE)) bad('領隊: 我的球團 card missing');
/* player, no guild known */
const P = { b1: { name: 'A', role: 'B', age: 20, overall: 50, tier: 3, team: null, place: 'free', pos: 'C' } };
const mine = view({ players: P }, 'b1');
if (doorCount(mine) !== 0) bad('player: no door');
if (mine.includes(`href="${GUILD_PAGE}"`) || mine.includes('guild-also') || mine.includes('創團')) bad('player: no 創團 door or hint');
/* player who is a member of a guild */
const member = view({ players: P, myGuild: { id: 'g2', name: '紅雀團', lead: false } }, 'b1');
if (!member.includes(`href="${GUILD_PAGE}"`) || !member.includes(`${MY_GUILD}：紅雀團`)) bad('member: plain 我的球團 link missing');
if (doorCount(member) !== 0 || member.includes('創團')) bad('member: no 創團 door');
/* legacy account holding both roles: player view + 我的球團 */
const dual = view({ players: P, myGuild: { id: 'g3', name: '老團', lead: true } }, 'b1');
if (!dual.includes('<h2>A') || !dual.includes(`${MY_GUILD}：老團`)) bad('dual legacy: player view and 我的球團 both');
/* #1398: a remembered id that the site data does not hold: still the three doors, 管理球員 and the guild card */
const ghost = view({ players: P, myGuild: { id: 'g5', name: '遠方團', lead: false } }, 'zz9');
if (doorCount(ghost) !== 2 || !ghost.includes(`${MY_GUILD}：遠方團`) || !ghost.includes('管理球員')) bad('unknown id: doors, 管理球員 and 我的球團 must show');
if (doorCount(view({ players: P }, 'zz9')) !== 2) bad('unknown id without a guild: still two doors');
/* a guild name is escaped */
if (view({ players: {}, myGuild: { id: 'g4', name: '<b>x', lead: true } }, '').includes('<b>x')) bad('guild name must be escaped');
/* #1392: the top tab is 「我的」 (site-data.js TABS and the sitebar), never 我的球員 */
import { TABS } from '../ui/site-data.js';
import { readFileSync } from 'node:fs';
if (TABS.find(t => t[0] === 'me')[1] !== '我的') bad('tab #me must read 我的');
if (!readFileSync(new URL('../ui/sitebar.js', import.meta.url), 'utf8').includes("['me', '我的']")) bad('sitebar tab #me must read 我的');
console.log('me_doors ok');
