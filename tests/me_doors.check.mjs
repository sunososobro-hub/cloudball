/* #1029: 我的球員 with no player shows two doors (建立球員 -> agent.html, 創團當領隊 -> guild.html); with a player the guild door is only small text. Usage: node tests/me_doors.check.mjs */
import { view, GUILD_PAGE, AGENT_PAGE } from '../ui/site/me.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const none = view({ players: {} }, '');
if ((none.match(/class="door"/g) || []).length !== 2) bad('empty state needs exactly two doors');
if (!none.includes(`href="${AGENT_PAGE}"`) || !none.includes(`href="${GUILD_PAGE}"`)) bad('doors must link agent.html and guild.html');
if (!none.includes('建立球員') || !none.includes('創團當領隊')) bad('door labels missing');
const d = { players: { b1: { name: 'A', role: 'B', age: 20, overall: 50, tier: 3, team: null, place: 'free', pos: 'C' } } };
const mine = view(d, 'b1');
if (mine.includes('class="door"')) bad('a player already: no big second door');
if (!mine.includes('guild-also') || !mine.includes(GUILD_PAGE)) bad('small guild link missing');
/* #1072: 汗水 +N / 10 under 綜合 only for a created player that carries `lift` */
if (mine.includes('汗水')) bad('no lift, no 汗水 row');
const sweat = view({ players: { b1: { ...d.players.b1, lift: 6 } } }, 'b1');
if (!sweat.includes('<dt>汗水</dt><dd class="sweat num">+6 / 10</dd>') || sweat.indexOf('綜合') > sweat.indexOf('汗水')) bad('汗水 +6 / 10 must show under 綜合');
console.log('me_doors ok');
