/* Public 預測 formula page (#1209): ui/odds_page.js oddsHtml(predictSection()). Fails when
 *   - a rule line or a role row of league/predict_text.js is missing from the page,
 *   - the example table has not one row per PICK_PS, or a row's 猜中加 / 賠率 differ from league/predict.js pay / oddsOf,
 *   - a `<` from the text is not escaped (the page uses innerHTML), or the page says 「下注」,
 * Usage: node tests/odds_page.check.mjs */
import { oddsHtml } from '../ui/odds_page.js';
import { predictSection, PICK_PS } from '../league/predict_text.js';
import { pay, oddsOf } from '../league/predict.js';
const problems = [], bad = m => problems.push(m);
const s = predictSection(), html = oddsHtml(s);
const pct = x => `${Math.round(x * 1000) / 10}%`;

for (const l of s.lines) if (!html.includes(l)) bad(`rule line missing: ${l}`);
for (const r of s.roles) if (!html.includes(r.text)) bad(`role row missing: ${r.role}`);
const rows = html.match(/<tbody>(.*)<\/tbody>/)[1].match(/<tr>.*?<\/tr>/g) || [];
if (rows.length !== PICK_PS.length) bad(`table has ${rows.length} rows, want ${PICK_PS.length}`);
rows.forEach((tr, i) => {
  const p = PICK_PS[i];
  if (!tr.includes(`+${pct(pay(p))}`)) bad(`row p ${p}: 猜中加 is not ${pct(pay(p))}`);
  if (!tr.includes(`>${Number(oddsOf(pay(p)).toFixed(2))}<`)) bad(`row p ${p}: 賠率 is not oddsOf(pay(p))`);
});
const evil = oddsHtml({ ...s, lines: ['<script>x</script>'] });
if (evil.includes('<script>')) bad('text is not escaped');
if (/下注/.test(html)) bad('wording: 「下注」 must not appear (#1173)');

if (problems.length) { console.error('odds_page.check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`odds_page.check ok: ${s.lines.length} rule lines, ${rows.length} example rows, ${s.roles.length} role rows on odds.html`);
