/* #1173 part 4: player-visible text in the root pages never uses the developer words of the owner's rules 1-4 (ui/README.md "Words").
 * Visible = text nodes plus placeholder / title / alt / aria-label values, outside HTML comments, <script>, <style> and any `.dev-only` element.
 * Usage: node tests/playerwords.check.mjs */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BANNED = ['開發版', '伺服器', '雜湊', '鑰匙', '引擎', '種子', 'drand', 'jsDelivr', 'three.js', 'CC0', '倉庫', '中位數', 'localStorage', // rule 3
  '公會', '工會', '試跑']; // rule 4: one name per thing (球團, 熱身賽季)
const BROWSER_PAGES = ['agent.html']; // rule 3: 「瀏覽器」 only in the one line about where the player is saved
const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'area', 'base', 'col', 'wbr']);

/** Player-visible strings of one page. */
export function visibleText(html) {
  const src = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '');
  const out = [];
  const stack = [];   // open elements: { name, dev }
  let devOpen = 0;    // how many open elements are .dev-only
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[4] !== undefined) { if (!devOpen && m[4].trim()) out.push(m[4].trim()); continue; }
    const [, close, rawName, attrs] = m;
    const name = rawName.toLowerCase();
    if (close) {
      const at = stack.map(e => e.name).lastIndexOf(name);
      if (at < 0) continue;
      while (stack.length > at) if (stack.pop().dev) devOpen--;
      continue;
    }
    const dev = /\bclass\s*=\s*["'][^"']*\bdev-only\b/.test(attrs);
    if (!devOpen && !dev) for (const a of attrs.matchAll(/\b(?:placeholder|title|alt|aria-label)\s*=\s*"([^"]*)"/g)) out.push(a[1]);
    if (VOID.has(name) || /\/\s*$/.test(attrs)) continue;
    stack.push({ name, dev });
    if (dev) devOpen++;
  }
  return out;
}

const problems = [];
for (const page of readdirSync(ROOT).filter(f => f.endsWith('.html'))) {
  const lines = visibleText(readFileSync(path.join(ROOT, page), 'utf8'));
  for (const line of lines) {
    for (const w of BANNED) if (line.includes(w)) problems.push(`${page}: 「${w}」 in 「${line.slice(0, 60)}」`);
    if (line.includes('瀏覽器') && !BROWSER_PAGES.includes(page)) problems.push(`${page}: 「瀏覽器」 in 「${line.slice(0, 60)}」`);
  }
}

/* self-test of the scanner: a dev-only block and comments / scripts are skipped, a plain line is read */
{
  const t = visibleText('<!-- 引擎 --><p>你好</p><p class="a dev-only">引擎 <b>x</b></p><script>var s="種子"</script><input placeholder="種子"><span class="dev-only"><br>伺服器</span>');
  if (t.join('|') !== '你好|種子') problems.push(`scanner self-test: got ${JSON.stringify(t)}`);
}

if (problems.length) { console.error(problems.join('\n')); console.error(`FAIL playerwords: ${problems.length} problem(s)`); process.exit(1); }
console.log('playerwords ok');
