/* Cloudflare Pages must be able to bundle functions/ (#1021). wrangler 3.114.17 (esbuild) cannot parse import attributes, so
 * `import x from './a.json' with { type: 'json' }` ran under Node but failed the dev deploy. Checks:
 *   - no file under functions/, nor any file they import by a relative path, has an import attribute (`with {` / `assert {` after an import);
 *   - league/site/players_snapshot.js (what agents.js imports instead) holds exactly the data of league/site/players.json, and is what
 *     `node league/tools/site.mjs --write` writes.
 * Usage: node tests/functions_bundle.check.mjs */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { snapshotModule, SNAPSHOT_MODULE, OUT_DIR } from '../league/tools/site.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);

const walk = d => readdirSync(d).flatMap(f => { const q = path.join(d, f); return statSync(q).isDirectory() ? walk(q) : [q]; });
/* import / export-from statements, any spacing; the specifier and whatever follows it up to the end of the statement */
const IMPORT_RE = /\b(?:import|export)\b[^;'"`]*?\bfrom\s*(['"])([^'"]+)\1(\s*(?:with|assert)\s*\{)?|\bimport\s*(['"])([^'"]+)\4(\s*(?:with|assert)\s*\{)?|\bimport\s*\(\s*(['"])([^'"]+)\7\s*,([^)]*)\)/g;
const ATTR_RE = /(?:with|assert)\s*\{/;

const seen = new Set(), queue = walk(path.join(ROOT, 'functions')).filter(f => /\.(m?js)$/.test(f));
while (queue.length) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  const rel = path.relative(ROOT, file);
  let text = '';
  try { text = readFileSync(file, 'utf8'); } catch { bad(`${rel}: cannot be read`); continue; }
  const code = text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, '');
  for (const m of code.matchAll(IMPORT_RE)) {
    const spec = m[2] || m[5] || m[8], tail = m[3] ?? m[6] ?? '';
    if (m[8] !== undefined || tail && ATTR_RE.test(tail)) bad(`${rel}: import attribute on '${spec}' (wrangler cannot bundle it; import a generated .js module instead, #1021)`);
    if (spec.startsWith('.')) {
      const target = path.resolve(path.dirname(file), spec);
      if (/\.m?js$/.test(target) && existsSync(target)) queue.push(target);
    }
  }
}
if (seen.size < 5) bad(`only ${seen.size} files scanned under functions/ and their imports: the scan is broken`);

/* the scan itself: it must flag these and pass the plain forms */
const flags = src => { for (const m of src.matchAll(IMPORT_RE)) if (m[8] !== undefined || (m[3] || m[6]) && ATTR_RE.test(m[3] ?? m[6])) return true; return false; };
for (const s of ["import a from './a.json' with { type: 'json' };", "import a from './a.json' assert { type: 'json' };", "import a from './a.json'\n  with{type:'json'}", "const a = await import('./a.json', { with: { type: 'json' } });", "export { x } from './a.js' with { type: 'json' };", "import './a.json' with { type: 'json' };"])
  if (!flags(s)) bad(`scan misses: ${s}`);
for (const s of ["import a from './a.js';", "import { with as w } from './a.js';", "const x = 1; // import a from './a.json' with { type: 'json' }", "import a from './a.js';\nwith (o) {}"])
  if (flags(s.replace(/\/\/.*$/gm, ''))) bad(`scan flags a plain form: ${s}`);

/* the generated module is the same data as players.json, byte for byte as the tool writes it */
const playersText = readFileSync(path.join(OUT_DIR, 'players.json'), 'utf8');
let diskText = '';
try { diskText = readFileSync(path.join(OUT_DIR, SNAPSHOT_MODULE), 'utf8'); } catch { bad(`league/site/${SNAPSHOT_MODULE} is missing: run node league/tools/site.mjs --write`); }
if (diskText && diskText !== snapshotModule(playersText)) bad(`league/site/${SNAPSHOT_MODULE} is stale or hand-edited: run node league/tools/site.mjs --write`);
if (diskText) {
  const mod = (await import(pathToFileURL(path.join(OUT_DIR, SNAPSHOT_MODULE)).href)).default;
  if (JSON.stringify(mod) !== JSON.stringify(JSON.parse(playersText))) bad(`${SNAPSHOT_MODULE} data differs from players.json`);
}
const agents = readFileSync(path.join(ROOT, 'functions/lib/agents.js'), 'utf8');
if (!agents.includes(`league/site/${SNAPSHOT_MODULE}`)) bad(`functions/lib/agents.js does not import league/site/${SNAPSHOT_MODULE}`);

if (problems.length) { console.error('functions_bundle.check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`functions_bundle.check ok: ${seen.size} files scanned, no import attribute; ${SNAPSHOT_MODULE} equals players.json`);
