/* 自由市場 block view of guild.html (#1062 part 3, ui/guild_market.js). Fixed fixtures, no network. Fails when
 *   - 推薦球團 rows show before `after` days, or a malformed row (no id / name / seat) is shown;
 *   - wanted rows lose the server's order or the 先發 / 板凳 seat, or a 系統工會 is not marked;
 *   - no market object gives anything but null;
 *   - ui/guild.js stops wiring marketBox into the maker or joins without a tap (POST /api/guild/join from a button's onclick only).
 * Usage: node tests/guild_market_view.check.mjs */
import { readFileSync } from 'node:fs';
import { marketView } from '../ui/guild_market.js';
import { RECOMMEND_AFTER_DAYS } from '../league/guild_wanted.js';
const problems = [], bad = m => problems.push(m);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const g = (id, seat, system = false) => ({ id, name: 'n' + id, base: null, system, seat });
const M = days => ({ days, after: RECOMMEND_AFTER_DAYS, wanted: [g('a', '先發'), g('b', '板凳', true), { id: 'x' }, null], recommend: [g('a', '先發'), g('c', '板凳')] });
eq(marketView(null), null, 'no market'); eq(marketView('x'), null, 'bad market');
eq(marketView(M(RECOMMEND_AFTER_DAYS - 1)).recommend, [], 'recommend before N days');
eq(marketView(M(RECOMMEND_AFTER_DAYS)).recommend.map(r => r.id), ['a', 'c'], 'recommend at N days');
eq(marketView(M(0)).wanted.map(r => r.text), ['na・先發', 'nb・板凳（系統球團）'], 'wanted rows keep order and seat');
eq(marketView({ days: 'x', wanted: 'x', recommend: 5 }), { days: 0, wait: '自由市場只是等候室，你已經等了 0 天。', wanted: [], recommend: [] }, 'bad fields');
const src = readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8');
if (!/marketBox\(market\)/.test(src) || !/r\.body\.market/.test(src)) bad('guild.js does not pass market into the maker');
if (!/b\.onclick = async \(\) => \{[^}]*api\('POST', \{ guild: g\.id \}, '\/join'\)/.test(src)) bad('market join is not behind a button tap');
if (problems.length) { console.log('FAIL\n' + problems.join('\n')); process.exit(1); }
console.log('guild_market_view ok');
