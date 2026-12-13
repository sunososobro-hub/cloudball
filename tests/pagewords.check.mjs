/* Static page word budget (#1296 part 7): agent.html, guide.html and guild.html must be readable at a glance.
 * Counts the visible Chinese characters of each page's own HTML (scripts, styles, comments, dev-only blocks and the text behind a
 * ⓘ <details class="info"> are not counted; the title tag is skipped) and the longest single text run.
 * Counted the same way, before #1296: agent 21 characters (longest run 13), guide 42 (35), guild 39 (18); now 4 / 7 / 5. Budget per page: <= 30 characters, no run over 8.
 * The data-driven screens (home, 我的球員, 友誼賽 box) have their own checks (homewords, me_*, friendly_*).
 * Usage: node tests/pagewords.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUDGET = 30, RUN = 8, PAGES = ['agent.html', 'guide.html', 'guild.html'];
const cjk = s => (s.match(/[㐀-鿿]/g) || []).length;
const problems = [];
const runsOf = html => html
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<title>[\s\S]*?<\/title>|<!--[\s\S]*?-->/g, '')
  .replace(/<details class="info[^"]*">[\s\S]*?<\/details>/g, '')
  .replace(/<(\w+)[^>]*class="[^"]*\bdev-only\b[^"]*"[^>]*>[\s\S]*?<\/\1>/g, '')
  .replace(/<[^>]*>/g, '|').split('|').map(s => s.trim()).filter(Boolean);
const out = [];
for (const f of PAGES) {
  const runs = runsOf(readFileSync(path.join(ROOT, f), 'utf8')), total = runs.reduce((n, s) => n + cjk(s), 0), longest = Math.max(0, ...runs.map(cjk));
  out.push(`${f} ${total} (longest ${longest})`);
  if (total > BUDGET) problems.push(`${f} shows ${total} Chinese characters, budget ${BUDGET}`);
  for (const s of runs) if (cjk(s) > RUN) problems.push(`${f}: a text run over ${RUN} Chinese characters: 「${s}」`);
  if (runs.length === 0) problems.push(`${f}: no text counted, the check is not seeing the page`);
}
if (problems.length) { console.error('pagewords.check FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('pagewords.check OK: ' + out.join(', '));
