/* 首頁 戰績 (#1393): the 戰績 table and the team cards show the same wins and losses, and every game the table counts has a 重播 link.
 * Fails when the cards read another source than the table (the ledger record vs the 熱身賽季 standings), when a counted game has no
 * play.html?t=<day>-<slot> link, or when a link text carries a score (no spoilers).
 * Usage: node tests/home_record.check.mjs */
import { combine, render } from '../ui/site-data.js';
import { trialUrl } from '../league/trial_games.js';

const problems = [], bad = m => problems.push(m);
const ids = ['pheasants', 'owls', 'macaques', 'muntjacs'];
const teams = ids.map((id, i) => ({ id, name: 'ABCD'[i], record: { w: 0, l: 0 }, roster: [] }));
const g = (home, away, score, starters = []) => ({ home, away, starters, score });
const nights = [
  { day: 0, season: 1, phase: 'season', games: [g('owls', 'pheasants', [1, 4]), g('muntjacs', 'macaques', [3, 2])] },
  { day: 1, season: 1, phase: 'season', games: [g('pheasants', 'macaques', [2, 5]), g('owls', 'muntjacs', [6, 1])] },
  { day: 2, season: 1, phase: 'season', games: [g('owls', 'macaques', [2, 1]), g('pheasants', 'muntjacs', [0, 3])] },
  { day: 3, season: 1, phase: 'season', games: [g('owls', 'pheasants', [9, 9])] },
];
const trial = { trial: true, start: '2026-11-01', engine: { commit: 'abcdef0', version: '1' }, seasons: [{ n: 1 }], nights, champion: null };
const data = combine({ teams: { season: '0', teams }, players: {}, games: [], trial });
data.today = '2026-11-04';
const html = render('home', data);
const rows = [...html.matchAll(/<tr><td class="num rk">\d+<\/td><td><a class="tl" href="#teams\/([a-z]+)">.*?<\/a><\/td><td class="num">(\d+)<\/td><td class="num">(\d+)<\/td>/g)].map(m => [m[1], `${m[2]}–${m[3]}`]);
const cards = [...html.matchAll(/<a class="hc" href="#teams\/([a-z]+)">.*?<span class="rec num">([^<]*)<\/span>/g)].map(m => [m[1], m[2]]);
if (rows.length !== 4) bad(`table shows ${rows.length} teams, want 4`);
if (cards.length !== 4) bad(`${cards.length} team cards, want 4`);
for (const [id, rec] of rows) { const c = cards.find(x => x[0] === id); if (!c || c[1] !== rec) bad(`${id}: table ${rec} vs card ${c ? c[1] : 'none'}`); }
const links = [...html.matchAll(/<li><span class="num">[^<]*<\/span>([^<]*)<span class="at">對<\/span>([^<]*)<a class="farm-replay" href="([^"]*)">重播<\/a><\/li>/g)];
const counted = nights.slice(0, 3).reduce((n, x) => n + x.games.length, 0);
if (links.length !== counted) bad(`${links.length} replay links, want ${counted} (every game the table counts)`);
nights.slice(0, 3).forEach(n => n.games.forEach((_, slot) => { if (!html.includes(`href="${trialUrl(n.day, slot)}"`)) bad(`no link to ${trialUrl(n.day, slot)}`); }));
/* #1632: the one link to tonight's game is the hero 進球場 (play.html shows its waiting card, no replay, until the night is over:
 * league/hero_game.js entryGate, tests/hero_game.check.mjs); it is never a 重播 link and no other slot of tonight is linked */
{ const tonight = html.split(`href="${trialUrl(3, 0)}"`).length - 1, hero = html.includes(`<a class="btn go" href="${trialUrl(3, 0)}">進球場</a>`);
  if (tonight > 1 || (tonight === 1 && !hero) || links.some(m => m[3] === trialUrl(3, 0)) || html.includes(trialUrl(3, 1))) bad("tonight's game is linked as a replay before it is played"); }
for (const m of links) if (/\d/.test(m[1] + m[2])) bad(`link text carries a number: ${m[1]}${m[2]}`);
const wins = rows.reduce((n, r) => n + Number(r[1].split('–')[0]), 0);
if (wins !== counted) bad(`table wins ${wins} vs ${counted} counted games`);

if (problems.length) { console.error('home_record.check FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`home_record.check OK (${rows.length} teams, ${links.length} replay links)`);
