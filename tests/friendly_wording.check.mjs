/* 友誼賽 wording (#1216 part 6, owner 2026-12-02): 練習賽 and 開打 are gone from player-visible text; the one instant mode is 友誼賽 (start = 開賽).
 * Fails when a page (*.html) or a browser script under ui/ still carries 練習賽 or 開打 outside comments, or when the scan finds no files.
 * Comments are free text for agents and are not scanned. Plain Node, reads files only. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OLD = /練習賽|開打/;
const walk = (d, out = []) => {
  for (const n of readdirSync(d)) {
    const p = path.join(d, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|html)$/.test(n)) out.push(p);
  }
  return out;
};
const files = [...readdirSync(ROOT).filter(n => n.endsWith('.html')).map(n => path.join(ROOT, n)), ...walk(path.join(ROOT, 'ui'))];
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '').replace(/(^|[^:'"`\\])\/\/[^\n]*$/gm, '$1');
const bad = [];
for (const f of files) {
  const m = OLD.exec(strip(readFileSync(f, 'utf8')));
  if (m) bad.push(`${path.relative(ROOT, f)} still says ${m[0]}`);
}
if (files.length < 10) bad.push(`scan found only ${files.length} files`);
if (bad.length) { console.error('friendly wording check FAILED:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log(`friendly wording check ok: ${files.length} page / ui files have no 練習賽 or 開打 outside comments`);
