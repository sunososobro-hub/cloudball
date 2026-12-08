/* 首頁 word budget (#1296): the front page must be readable at a glance.
 * Renders the home tab with sample data (Latin team names, so every Chinese character counted is interface text), drops the dev-only notes
 * and the body of closed ⓘ <details> (shown only on a tap, #1450 rule 2; its summary still counts),
 * and counts the visible Chinese characters. Before #1296 the same page showed 115 characters with a 22-character sentence; now 51 and 6.
 * Budget: at most 60 characters in all (>= 50 % fewer than 115) and no single text run over 8 characters on the main path.
 * Usage: node tests/homewords.check.mjs */
import { combine, render } from '../ui/site-data.js';

const problems = [], bad = m => problems.push(m);
const ids = ['pheasants', 'owls', 'macaques', 'muntjacs'];
const teams = ids.map((id, i) => ({ id, name: 'ABCD'[i], record: { w: 4 - i, l: i }, roster: [] }));
const d = combine({ teams: { season: '0', teams }, players: {}, games: [{ id: 'g', date: '2026-11-22', home: 'owls', away: 'pheasants', score: [2, 1], replay: 'x.json' }] });
const html = render('home', d);
const runs = html.replace(/<span class="dev-only">.*?<\/span>/g, '').replace(/(<\/summary>).*?(<\/details>)/g, '$1$2').replace(/<[^>]*>/g, '|').split('|').map(s => s.trim()).filter(Boolean);
const cjk = s => (s.match(/[㐀-鿿]/g) || []).length;
const total = runs.reduce((n, s) => n + cjk(s), 0), longest = Math.max(0, ...runs.map(cjk));
if (total < 10) bad(`only ${total} Chinese characters counted: the check is not seeing the page`);
if (total > 60) bad(`the front page shows ${total} Chinese characters, budget 60 (was 115 before #1296)`);
for (const s of runs) if (cjk(s) > 8) bad(`a text run longer than 8 Chinese characters on the front page: 「${s}」`);

if (problems.length) { console.error('homewords.check FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`homewords.check OK (${total} characters, longest run ${longest})`);
