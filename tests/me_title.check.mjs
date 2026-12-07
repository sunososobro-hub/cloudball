/* #1297 part 2: 我的球員 shows the rank title as an icon badge beside the name (傳奇 top 1 %, 明星 top 10 %, 主力 none),
 * ranked over every player in the site data. Usage: node tests/me_title.check.mjs */
import { view, titleBadge, leagueOveralls } from '../ui/site/me.js';
import { TITLES } from '../league/titles.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const [LEGEND, STAR] = TITLES;
const players = {};
for (let i = 0; i < 100; i++) players['p' + i] = { name: 'P' + i, role: 'B', age: 22, overall: 100 - i, tier: 3, team: null, place: 'free', pos: 'C' };
players.x = { name: 'NoOvr', role: 'B', age: 22, tier: 3, team: null, place: 'free', pos: 'C' };
const d = { players };
if (leagueOveralls(d).length !== 100) bad('league overalls must skip players without a number');
const h2 = id => (view(d, id).match(/<h2>(.*?)<\/h2>/) || [])[1] || '';
if (!h2('p0').includes(`aria-label="${LEGEND.name}"`) || !h2('p0').includes(LEGEND.icon)) bad('top player needs the 傳奇 badge');
if (!h2('p5').includes(`aria-label="${STAR.name}"`)) bad('rank 6 of 100 needs the 明星 badge');
if (!h2('p9').includes(`aria-label="${STAR.name}"`) || h2('p10').includes('title-badge')) bad('明星 cut must be the top 10 of 100');
if (h2('p50').includes('title-badge')) bad('主力 shows no badge');
players.p1.overall = 100;
if (!h2('p1').includes(`aria-label="${LEGEND.name}"`)) bad('a tie at the top shares 傳奇');
if (titleBadge({ players: {} }, { overall: 50 }) !== '') bad('no league data: no badge');
if (/[^\x00-\x7f]{3,}/.test(titleBadge(d, players.p0).replace(/aria-label="[^"]*"|title="[^"]*"/g, ''))) bad('badge must be an icon, not a sentence');
console.log('me_title ok');
