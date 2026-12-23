/* Static site check (plain Node): every local file the page, the modules and the stylesheets
 * refer to exists, every script parses, and the workflow folder holds only the two allowed files.
 * It also runs every tests/*.check.mjs (sorted; skip list: tests/_skip.txt, #471) as child processes, CHECK_JOBS at a time (#1705, default one per core), so CI covers them; formerly listed one by one: tests/names.check.mjs (league name rules), tests/bench.check.mjs (一軍 bench, #436), tests/staff.check.mjs (league staff
 * rules), tests/bios.check.mjs (player bio rules), tests/ratings.check.mjs (1 to 100 display
 * ratings), tests/freeagents.check.mjs (created free agents) and tests/leaguesite.check.mjs (site data, #336) and tests/training.check.mjs (training model, #369) and tests/defence.check.mjs (fielder def, #378) and tests/onthrow.check.mjs (advance on the throw, #38) and tests/pitchmix.check.mjs (pitch list, #378), tests/players_load.check.mjs and tests/render_load.check.mjs (render modules load, #293), tests/gpu_shots.check.mjs (real-GPU mailbox, #444) as child processes, so CI covers them.
 * Usage: node tests/replay/static.mjs */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/* #1818 part 2: CHECK_SHARD=k/n (1 <= k <= n) runs only every n-th child check, so ci.yml can spread them over n jobs; the page-file part below
 * still runs in every shard (a few seconds). The split is by position in one fixed order: the slowest checks first, then the checks in ALONE,
 * then the rest sorted, dealt round-robin, so each shard gets the same share of the slow ones. Every check lands in exactly one shard
 * (tests/static_shard.check.mjs). CHECK_LIST=1 prints this run's child checks and stops (no check runs). Without CHECK_SHARD all checks run, as before. */
const skipFile = path.join(ROOT, 'tests/_skip.txt');
const skip = new Set(existsSync(skipFile) ? readFileSync(skipFile, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')) : []);
const allChecks = readdirSync(path.join(ROOT, 'tests')).filter(f => f.endsWith('.check.mjs') && !skip.has(f)).sort().map(f => 'tests/' + f);
const ALONE = new Set(['tests/baseball9.check.mjs', 'tests/bootwait.check.mjs', 'tests/odds.check.mjs', 'tests/warmhold.check.mjs']);
const SLOW_FIRST = ['pinchhit', 'pinchrun', 'eject_batter', 'defsub', 'eject', 'benchclear', 'agent_engine', 'agent_pitch'].map(n => `tests/${n}.check.mjs`);
const shardSpec = process.env.CHECK_SHARD ? /^(\d+)\/(\d+)$/.exec(process.env.CHECK_SHARD) : null;
if (process.env.CHECK_SHARD && !(shardSpec && +shardSpec[1] >= 1 && +shardSpec[1] <= +shardSpec[2])) { console.error(`bad CHECK_SHARD "${process.env.CHECK_SHARD}": want k/n with 1 <= k <= n`); process.exit(2); }
const dealt = [...SLOW_FIRST.filter(c => allChecks.includes(c)), ...allChecks.filter(c => ALONE.has(c) && !SLOW_FIRST.includes(c)), ...allChecks.filter(c => !SLOW_FIRST.includes(c) && !ALONE.has(c))];
const checks = (shardSpec ? dealt.filter((c, i) => i % +shardSpec[2] === +shardSpec[1] - 1) : allChecks).sort();
if (process.env.CHECK_LIST) { console.log(checks.join('\n')); process.exit(0); }
const problems = [], seen = new Set(), queue = ['index.html', 'play.html', 'render/players_test.html', 'guide.html', 'agent.html', 'friendly.html', 'baseball9.html', 'park.html', 'odds.html'];
const isLocal = ref => ref && !/^(https?:|data:|blob:|#|three($|\/))/.test(ref);
const refsOf = (file, src) => {
  const out = [], dir = path.dirname(file), push = (ref, base = dir) => { if (isLocal(ref)) out.push(path.normalize(path.join(base, ref.split(/[?#]/)[0]))); };
  for (const m of src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bfrom\s+['"]([^'"]+)['"]|\bimport\s+['"]([^'"]+)['"]/g)) push(m[1] || m[2] || m[3]);
  if (file.endsWith('.html')) {
    for (const m of src.matchAll(/\b(?:src|href)\s*=\s*['"]([^'"]+)['"]/g)) push(m[1]);
    for (const m of src.matchAll(/\bload\(\s*['"]([^'"]+)['"]\s*\)/g)) push(m[1], '.');
  }
  for (const m of src.matchAll(/new URL\(\s*['"]([^'"]+)['"]\s*,\s*here\s*\)/g)) push(m[1]);
  return out;
};
while (queue.length) {
  const file = queue.pop(); if (seen.has(file)) continue; seen.add(file);
  const abs = path.join(ROOT, file);
  if (!existsSync(abs)) { problems.push(`missing file: ${file}`); continue; }
  if (statSync(abs).isDirectory() || !/\.(html|js|mjs)$/.test(file)) continue;
  const src = readFileSync(abs, 'utf8');
  if (/\.m?js$/.test(file)) { try { execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' }); } catch (e) { problems.push(`syntax error in ${file}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); } }
  for (const ref of refsOf(file, src)) queue.push(ref);
}
/* files the scripts load by name at run time */
for (const f of ['assets/players.b64.txt', 'commentary/lines.json', 'commentary/scripts/index.json', 'league/preseason/opening.json', ...['grass', 'dirt', 'concrete', 'leather'].flatMap(n => ['c', 'n', 'orm'].map(s => `assets/tex/${n}_${s}.jpg`)), 'assets/tex/fabric_n.jpg', 'assets/tex/fabric_orm.jpg', 'assets/kit_uv.b64.txt', 'assets/tex/kit_folds.webp'])
  if (!existsSync(path.join(ROOT, f))) problems.push(`missing file: ${f}`);
for (const f of ['commentary/lines.json', 'commentary/scripts/index.json']) { try { JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { problems.push(`${f} is not valid JSON`); } }
/* #817: the Cloudflare deploy stamp exists and is one line */
{ const f = path.join(ROOT, '.deploy-stamp'); if (!existsSync(f)) problems.push('missing file: .deploy-stamp'); else if (readFileSync(f, 'utf8').trim().split('\n').length !== 1 || !/^\S+ [0-9a-f]{40}$/.test(readFileSync(f, 'utf8').trim())) problems.push('.deploy-stamp must be one line: <UTC time> <dev sha>'); }
/* #162: in every page the import map comes before the first modulepreload, preload and module script (a module linked
 * before the map exists fails on its bare "three/..." imports and stays failed for the real import) */
for (const f of ['play.html', 'render/players_test.html', 'park.html']) {
  const src = readFileSync(path.join(ROOT, f), 'utf8'), at = re => { const m = src.search(re); return m < 0 ? Infinity : m; };
  const map = at(/<script\s+type=["']importmap["']/), first = Math.min(at(/<link[^>]*rel=["'](?:modulepreload|preload)["']/), at(/<script\s+type=["']module["']/));
  if (first < Infinity && !(map < first)) problems.push(`${f}: the import map must come before every modulepreload, preload and module script`);
}
/* #366 (from #364): play.html adds its modulepreloads from an inline script that runs after the import map; a static
 * <link rel="modulepreload"> is fetched by Firefox's preload scanner before the map exists, and the map is then dropped */
{
  const src = readFileSync(path.join(ROOT, 'play.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, m => ' '.repeat(m.length)), at = re => { const m = src.search(re); return m < 0 ? Infinity : m; };
  if (at(/<link[^>]*rel=["']modulepreload["']/) < Infinity) problems.push('play.html: a static <link rel="modulepreload"> is not allowed (add it to the injector script list, #364)');
  const inj = at(/<script(?![^>]*\b(?:src|type)=)[^>]*>[^<]*modulepreload/), map = at(/<script\s+type=["']importmap["']/);
  if (inj === Infinity) problems.push('play.html: the modulepreload injector script is missing (#364)');
  else if (!(map < inj)) problems.push('play.html: the modulepreload injector script must come after the import map (#364)');
}
const wf = path.join(ROOT, '.github/workflows');
if (existsSync(wf)) for (const f of readdirSync(wf)) if (!['ci.yml', 'merge-gate.yml'].includes(f)) problems.push(`.github/workflows/${f} is not allowed (only ci.yml and merge-gate.yml)`);
const rules = readFileSync(path.join(ROOT, '.agent/rules.md'), 'utf8').split('\n').length - 1;
if (rules > 50) problems.push(`.agent/rules.md has ${rules} lines (cap is 50)`);
if (readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8').trimEnd().split('\n').length !== 3) problems.push('CLAUDE.md must be exactly 3 lines');
/* #1705: the child checks run CHECK_JOBS at a time (default: one per core), each still its own process with the same cwd; every check runs and a
 * non-zero exit still fails the run. Output is printed in the sorted order, a check's stdout then its stderr, as before. The checks in ALONE
 * measure wall time against a budget, so they run one at a time after the others (a busy core must not make them slow). */
const JOBS = Math.max(1, Math.floor(Number(process.env.CHECK_JOBS)) || availableParallelism());
const SLOWEST_SHOWN = 16;
/* #1705 part 3: the longest checks start first (longest-first scheduling), so the pool does not end with one core still
 * running a 250 s check while the others idle. Order = slowest first, from ci run 49132182221 (4 cores, sorted queue:
 * 876 s in this step, pinchhit 253 s, pinchrun 181 s, eject_batter 172 s, defsub 167 s, eject 146 s, benchclear 124 s,
 * agent_engine 121 s, agent_pitch 115 s). Only the start order changes; every check still runs and output stays sorted. */
const runCheck = check => new Promise(done => {
  const t0 = Date.now(), out = [], err = [], end = (status, signal) => done({ check, status, signal, ms: Date.now() - t0, out: Buffer.concat(out), err: Buffer.concat(err) });
  const child = spawn(process.execPath, [path.join(ROOT, check)], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => out.push(d)); child.stderr.on('data', d => err.push(d));
  child.on('error', e => { err.push(Buffer.from(String(e) + '\n')); end(null, 'spawn error'); });
  child.on('close', end);
});
const results = new Map(); let shown = 0;
const show = list => { while (shown < list.length && results.has(list[shown])) { const r = results.get(list[shown++]); process.stdout.write(r.out); process.stderr.write(r.err); } };
const pooled = checks.filter(c => !ALONE.has(c)), alone = checks.filter(c => ALONE.has(c)), order = [...pooled, ...alone], tAll = Date.now();
const startOrder = [...SLOW_FIRST.filter(c => pooled.includes(c)), ...pooled.filter(c => !SLOW_FIRST.includes(c))];
{ let next = 0;
  const worker = async () => { while (next < startOrder.length) { const r = await runCheck(startOrder[next++]); results.set(r.check, r); show(order); } };
  await Promise.all(Array.from({ length: Math.min(JOBS, pooled.length) }, worker)); }
for (const check of alone) { const r = await runCheck(check); results.set(r.check, r); show(order); }
for (const check of checks) { const r = results.get(check); if (!r) problems.push(`${check} did not run`); else if (r.status !== 0) problems.push(`${check} failed (exit ${r.status === null ? 'killed by ' + r.signal : r.status})`); }
console.log(`${checks.length} child checks${shardSpec ? ` (shard ${process.env.CHECK_SHARD} of ${allChecks.length})` : ''}, ${JOBS} at a time (${alone.length} alone), ${((Date.now() - tAll) / 1000).toFixed(0)} s; slowest: ${[...results.values()].sort((a, b) => b.ms - a.ms).slice(0, SLOWEST_SHOWN).map(r => `${path.basename(r.check, '.check.mjs')} ${(r.ms / 1000).toFixed(0)} s`).join(', ')}; alone: ${alone.map(c => `${path.basename(c, '.check.mjs')} ${((results.get(c)?.ms ?? 0) / 1000).toFixed(0)} s`).join(', ')}`);

console.log(`${seen.size} files reachable from the page checked`);
if (problems.length) { console.error(`FAILED: ${problems.length} problem(s)`); for (const p of problems) console.error('  ' + p); process.exit(1); }
console.log('OK: no missing files, all scripts parse.');
