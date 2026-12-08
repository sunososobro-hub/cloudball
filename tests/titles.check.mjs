/* Title check (#1297). Runs league/titles.js; fails when
 *   - the best of 1000 distinct overalls is not 傳奇 or the 10th best is, or the 11th best is not 明星, the 100th not 明星, the 101st not 主力,
 *   - shifting every overall by +20 (inflation) changes any title,
 *   - tied players get different titles, or the order of the league list changes a title,
 *   - an empty league / a NaN overall is not the rest tier, or a small league has no 傳奇.
 * static.mjs runs this file. Usage: node tests/titles.check.mjs */
import { titleOf, TITLES, TITLE_REST } from '../league/titles.js';
const problems = [], bad = m => problems.push(m);
const league = Array.from({ length: 1000 }, (_, i) => 1 + i * 0.07);
const sorted = [...league].sort((a, b) => b - a);
const nameAt = (r, l = league) => titleOf(sorted[r - 1], l).name;
if (nameAt(1) !== '傳奇' || nameAt(10) !== '傳奇') bad('top 1 % is not 傳奇');
if (nameAt(11) !== '明星' || nameAt(100) !== '明星') bad('top 10 % is not 明星');
if (nameAt(101) !== TITLE_REST.name || nameAt(1000) !== TITLE_REST.name) bad('the rest is not ' + TITLE_REST.name);
const up = league.map(o => o + 20);
for (let r = 1; r <= 1000; r += 7) if (titleOf(sorted[r - 1] + 20, up).name !== nameAt(r)) bad('inflation changed the title at rank ' + r);
const rev = [...league].reverse();
for (let r = 1; r <= 1000; r += 13) if (nameAt(r, rev) !== nameAt(r)) bad('list order changed the title at rank ' + r);
const tied = [...league.slice(0, 500), 90, 90, 90, 90];
if (new Set([90, 90].map(o => titleOf(o, tied).name)).size !== 1) bad('tied players differ');
if (titleOf(90, tied).name !== '傳奇') bad('four tied at the top are not all 傳奇');
if (titleOf(5, []).name !== TITLE_REST.name || titleOf(NaN, league).name !== TITLE_REST.name) bad('empty league / NaN is not the rest tier');
if (titleOf(50, [50, 40, 30]).name !== TITLES[0].name) bad('a small league has no 傳奇');
if (problems.length) { console.error('titles.check FAIL\n' + problems.join('\n')); process.exit(1); }
console.log('titles.check ok');
