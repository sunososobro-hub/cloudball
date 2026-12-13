/* #1297 part 3: roster cards show the rank title icon (傳奇 top 1 %, 明星 top 10 %), ranked over the whole league, not the shown rows.
 * Usage: node tests/card_title.check.mjs */
import { rosterCards, leagueOveralls } from '../ui/site/shared.js';
import { TITLES } from '../league/titles.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const [LEGEND, STAR] = TITLES;
const players = {};
for (let i = 0; i < 100; i++) players['p' + i] = { name: 'P' + i, role: 'B', age: 22, overall: 100 - i, tier: 3, team: null, place: 'free', pos: 'C' };
const d = { players }, overalls = leagueOveralls(d);
const html = id => rosterCards([[id, players[id]]], { base: '#fa', filter: 'all', overalls });
if (!html('p0').includes(`aria-label="${LEGEND.name}"`) || !html('p0').includes(LEGEND.icon)) bad('top player card needs the 傳奇 badge');
if (!html('p9').includes(`aria-label="${STAR.name}"`)) bad('rank 10 of 100 needs the 明星 badge');
if (html('p10').includes('title-badge') || html('p50').includes('title-badge')) bad('主力 shows no badge');
if (rosterCards([['p0', players.p0]], { base: '#fa', filter: 'all' }).includes('title-badge')) bad('no league data: no badge');
console.log('card_title ok');
