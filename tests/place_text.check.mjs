/* Start place copy (#1307 part 4a). Fails when ui/agent.js and ui/site/me.js do not share one place constant, the 自由市場 line in
 * 我的球員 does not show every FREE_LACKS item crossed out (icon first), a 二軍 player gets that line, or the line is longer than one
 * short line (more than LINE_MAX visible characters). Usage: node tests/place_text.check.mjs */
import { PLACE_TEXT, PLACE_TOMORROW, FREE_LACKS, lacksHtml, placeLabel } from '../ui/place_text.js';
import { view, PLACE_TEXT as ME_TEXT } from '../ui/site/me.js';
import { readFileSync } from 'node:fs';
const problems = [], bad = m => problems.push(m), LINE_MAX = 20;
if (ME_TEXT !== PLACE_TEXT) bad('ui/site/me.js keeps its own place text');
const agentSrc = readFileSync(new URL('../ui/agent.js', import.meta.url), 'utf8');
if (/second:\s*\['二軍'/.test(agentSrc)) bad('ui/agent.js keeps its own place text');
if (placeLabel('free') !== '自由市場' || placeLabel('second') !== '二軍') bad(`placeLabel is not the name only (#1296): ${placeLabel('free')}`);
if (lacksHtml('second') !== '') bad('二軍 got a lacks line');
const line = lacksHtml('free'), crossed = [...line.matchAll(/<s [^>]*>(.*?)<\/s>/g)].map(m => m[1]);
if (crossed.length !== FREE_LACKS.length || FREE_LACKS.some(([i, t], k) => crossed[k] !== i + t)) bad(`lacks line items: ${crossed}`);
if ([...line.replace(/<[^>]*>/g, '').replace(/\s/g, '')].length > LINE_MAX) bad('the lacks line is longer than one short line');
const me = (place, extra = {}) => view({ players: { x: { name: 'X', role: 'B', age: 20, overall: 40, tier: 3, team: null, place, pos: 'C', ...extra } } }, 'x');
if (!me('free').includes(line)) bad('我的球員 of a 自由市場 player has no lacks line');
if (me('second').includes('place-lacks')) bad('我的球員 of a 二軍 player shows the lacks line');
/* #1449 F10/F11: the maker's 去向 step says in one line what happens tomorrow, and 經紀人 sits behind a closed 進階 line */
for (const p of Object.keys(PLACE_TEXT)) if (!PLACE_TOMORROW[p] || !PLACE_TOMORROW[p].startsWith(PLACE_TEXT[p][0])) bad(`no tomorrow line for ${p}`);
if (!/PLACE_TOMORROW\[v\]/.test(agentSrc)) bad('ui/agent.js does not update the tomorrow line when a place is picked');
if (/FREE_LACKS/.test(agentSrc)) bad('ui/agent.js still shows the crossed-out icons on the 去向 step');
if (!/el\('details', 'adv'\)[\s\S]{0,160}agentSetBox\(/.test(agentSrc)) bad('the 經紀人 box is not inside the 進階 details');
if (/adv\.open\s*=\s*true|'adv'\)\.open/.test(agentSrc)) bad('the 進階 details starts open');
if (problems.length) { console.error('FAIL place_text\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('place_text ok: one place constant, 自由市場 shows what it lacks as crossed-out icons');
