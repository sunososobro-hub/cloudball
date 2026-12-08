/* Front page newest players from a static file (#1226 part 2): newestRows takes the nightly file, falls back (null) on a missing, empty, stale, future-dated or broken file,
 * and site-page.js asks the static file before /api/freeagents. Usage: node tests/newest.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { NEWEST_FILE, NEWEST_MAX_AGE_MS, newestRows } from '../ui/site/newest.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);
const NOW = Date.parse('2026-12-02T12:00:00Z'), row = id => ({ id, kind: 'created', player: { name: id }, ratings: { ovr: 50 } });
const ok = { made: '2026-12-02T03:00:00Z', players: [row('a'), row('b'), { id: 3 }, null] };
const r = newestRows(ok, NOW);
if (!r || r.length !== 2 || r[0].id !== 'a') bad('fresh file: rows kept, malformed rows dropped');
for (const [name, body] of [['null', null], ['no players', { made: ok.made }], ['empty list', { made: ok.made, players: [] }], ['no date', { players: [row('a')] }], ['bad date', { made: 'x', players: [row('a')] }],
  ['stale', { made: new Date(NOW - NEWEST_MAX_AGE_MS - 1000).toISOString(), players: [row('a')] }], ['future', { made: '2026-12-05T00:00:00Z', players: [row('a')] }]])
  if (newestRows(body, NOW) !== null) bad(`${name}: must be null (API fallback)`);
const page = readFileSync(path.join(ROOT, 'ui/site-page.js'), 'utf8'), at = page.indexOf('async function created()'), line = page.slice(at, page.indexOf('\n', at));
if (!(line.indexOf('newestRows(await get(NEWEST_FILE))') > 0 && line.indexOf('newestRows') < line.indexOf('/api/freeagents?sort=new'))) bad('site-page.js created() must read the static file before the API');
if (!/^league\/site\/[a-z_]+\.json$/.test(NEWEST_FILE)) bad('NEWEST_FILE under league/site');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('newest.check: ok');
