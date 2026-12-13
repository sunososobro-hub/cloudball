/* 我的球員 word budget (#1296 part 7): the card must be readable at a glance.
 * Renders the card for a sample created player (Latin name), drops the ⓘ notes and dev-only bits, counts visible Chinese characters.
 * Before #1296 the same card showed 74 characters (the empty state had a 24-character sentence); now 37.
 * Budget: at most 37 characters in all (>= 50 % fewer than 74) and no single text run over 8 Chinese characters on the main path.
 * Usage: node tests/mewords.check.mjs */
import { combine, render } from '../ui/site-data.js';

const problems = [], bad = m => problems.push(m);
const bat = { name: 'Aaa', age: 21, role: 'B', pos: 'SS', overall: 55, abilities: { con: 50, pow: 40 }, team: null, tier: 3 };
const d = combine({ teams: [], players: { b1: bat }, games: [] });
const cjk = s => (s.match(/[㐀-鿿]/g) || []).length;
const runsOf = html => html.replace(/<details[\s\S]*?<\/details>/g, '').replace(/<span class="dev-only">.*?<\/span>/g, '').replace(/<[^>]*>/g, '|').split('|').map(s => s.trim()).filter(Boolean);
const runs = runsOf(render('me', d, 'b1'));
const total = runs.reduce((n, s) => n + cjk(s), 0), longest = Math.max(0, ...runs.map(cjk));
if (total < 10) bad(`only ${total} Chinese characters counted: the check is not seeing the card`);
if (total > 37) bad(`我的球員 shows ${total} Chinese characters, budget 37 (was 74 before #1296)`);
for (const s of runs) if (cjk(s) > 8) bad(`a text run longer than 8 Chinese characters on the card: 「${s}」`);
const empty = runsOf(render('me', d, ''));
for (const s of empty) if (cjk(s) > 8) bad(`a text run longer than 8 Chinese characters on the empty card: 「${s}」`);

if (problems.length) { console.error('mewords.check FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`mewords.check OK (${total} characters, longest run ${longest})`);
