/* Wall ad boards (#1570, plain Node). render/ads.js is run, not read:
 *   - every park gets AD_BOARDS boards, all with distinct text, 3 of them sponsors, 1 league, 2 teams (home first)
 *   - the same park id always gives the same wall; the four parks do not all share one sponsor set
 *   - sponsor text is Chinese, never the league / team names, no Latin letters (fictional, rule 21 / TRADEMARKS.md)
 * static.mjs runs this file. Usage: node tests/ads.check.mjs */
import { AD_BOARDS, AD_SPONSORS, SPONSORS, boardsFor } from '../render/ads.js';
const TEAMS = [['pheasants', '台北房貸帝雉', '#0d9488'], ['owls', '新竹爆肝貓頭鷹', '#7e22ce'], ['macaques', '高雄煞氣獼猴', '#c2410c'], ['muntjacs', '台東宿醉山羌', '#1d4ed8']].map(([id, name, css]) => ({ id, name, css }));
const problems = [], bad = m => { if (problems.length < 30) problems.push(m); };
const sets = new Set();
for (const t of TEAMS) {
  const a = boardsFor(t.id, TEAMS, '#123456'), b = boardsFor(t.id, TEAMS, '#123456');
  if (a.length !== AD_BOARDS) bad(`${t.id}: ${a.length} boards, want ${AD_BOARDS}`);
  if (new Set(a.map(x => x.text)).size !== a.length) bad(`${t.id}: boards not all distinct`);
  if (JSON.stringify(a) !== JSON.stringify(b)) bad(`${t.id}: not deterministic`);
  if (a[0].text !== '雲端職棒' || a[1].text !== t.name) bad(`${t.id}: league board first, home team second`);
  const names = a.map(x => x.text), sp = names.filter(n => SPONSORS.some(s => s[0] === n));
  if (sp.length !== AD_SPONSORS) bad(`${t.id}: ${sp.length} sponsors, want ${AD_SPONSORS}`);
  if (names.filter(n => TEAMS.some(q => q.name === n)).length !== 2) bad(`${t.id}: want 2 team boards`);
  sets.add(sp.join('|'));
}
if (sets.size < 2) bad('all four parks show the same sponsors');
for (const [n, bg, fg] of SPONSORS) { if (/[A-Za-z]/.test(n) || !/^[一-鿿]+$/.test(n)) bad(`sponsor ${n} must be Chinese text only`); if (TEAMS.some(q => q.name.includes(n))) bad(`sponsor ${n} clashes with a team`); if (!/^#[0-9a-f]{6}$/i.test(bg + '') || !/^#[0-9a-f]{6}$/i.test(fg)) bad(`sponsor ${n} colours`); }
if (new Set(SPONSORS.map(s => s[0])).size !== SPONSORS.length) bad('duplicate sponsor');
if (problems.length) { console.error('ads.check FAIL\n' + problems.join('\n')); process.exit(1); }
console.log(`ads.check OK: ${TEAMS.length} parks x ${AD_BOARDS} boards, ${SPONSORS.length} sponsors, ${sets.size} distinct sets`);
