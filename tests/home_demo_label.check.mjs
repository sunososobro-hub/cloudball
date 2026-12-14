/* #1799: the 首頁 scoreboard under the hero never shows the locked 11/21 demo game unlabeled.
 * Runs ui/site-data.js render('home') with the demo as the only game, and with a later game too.
 * Usage: node tests/home_demo_label.check.mjs */
import { combine, render } from '../ui/site-data.js';

const problems = [], bad = m => problems.push(m);
const ids = ['pheasants', 'owls', 'macaques', 'muntjacs'];
const teams = ids.map((id, i) => ({ id, name: 'ABCD'[i], record: { w: 4 - i, l: i }, roster: [] }));
const demo = { id: 'preseason-opening', date: '2026-11-21', home: 'owls', away: 'pheasants', score: [5, 6], replay: 'league/preseason/opening.json' };
const night = { id: 'g2', date: '2026-12-13', home: 'macaques', away: 'muntjacs', score: [2, 1], replay: 'x.json' };
const eyebrow = games => { const h = render('home', combine({ teams: { season: '0', teams }, players: {}, games })); const m = h.match(/<section class="hero"[^>]*><p class="eyebrow">(.*?)<span class="fin">/); return m ? m[1] : null; };

const a = eyebrow([demo]);
if (a === null) bad('no scoreboard rendered for the demo game');
else if (!a.includes('示範賽') || !a.includes('11/21')) bad(`demo scoreboard is not labeled 示範賽 11/21: 「${a}」`);
const b = eyebrow([demo, night]);
if (b === null) bad('no scoreboard rendered with a later night');
else if (b.includes('示範賽') || !b.includes('2026-12-13')) bad(`a later night should be the scoreboard, unlabeled: 「${b}」`);

if (problems.length) { console.error('home_demo_label.check FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('home_demo_label.check OK');
