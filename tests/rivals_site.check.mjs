/* Rivalries into season.json (#379 part 14): league/rivals.js siteRivals, siteFile `rivals`, season_run --site --feud / --injury. Fails when
 *   - siteRivals keeps a team with no 宿敵, uses indexes instead of team ids, ignores n, or gives different bytes for the same book,
 *   - siteSwitches turns anything on without --feud / --injury, or --feud misses an engine feud flag,
 *   - a run with feud off gets a `rivals` key in season.json (the file must stay as before),
 *   - with --feud: two tool runs differ (rule 11), the tool's file differs from siteFile(runSeasons(feud)), a season's `rivals`
 *     is not siteRivals of that run's own grudge book (the engine's figures, nothing else), or no season has a 宿敵,
 *   - --injury without --feud adds `rivals`.
 * static.mjs runs this file. Usage: node tests/rivals_site.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = p => import(pathToFileURL(path.join(ROOT, p)));
const V = await imp('league/rivals.js');
const { siteFile } = await imp('league/season_site.js');
const { runSeasons, siteSerialize, siteSwitches, SITE_FEUD, PLAYERS_IN } = await imp('league/tools/season_run.mjs');
const { ENGINE_VERSION, TEAMS } = await imp('engine/index.js');
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const J = JSON.stringify;

/* pure helper */
const ids = ['a', 'b', 'c', 'd'];
const book = { players: { y: { p: 1, q: 2, r: 0.5, s: 0.5 }, x: { p: 1.5 } }, teams: { '0-1': 3, '2-3': V.NEMESIS_MIN - 0.5 } };
const sr = V.siteRivals(book, ids);
if (J(sr.nemesis) !== J({ a: 'b', b: 'a' })) bad(`siteRivals nemesis: ${J(sr.nemesis)}`);
if (J(Object.keys(sr.top)) !== J(['x', 'y'])) bad(`siteRivals top keys not sorted: ${J(Object.keys(sr.top))}`);
if (J(sr.top.y) !== J(V.topGrudges(book, 'y')) || sr.top.y.length !== V.RIVAL_TOP) bad(`siteRivals top y: ${J(sr.top.y)}`);
if (V.siteRivals(book, ids, 1).top.y.length !== 1) bad('siteRivals ignores n');
if (J(V.siteRivals(V.emptyRivals(), ids)) !== J({ nemesis: {}, top: {} })) bad('siteRivals of an empty book');
if (J(V.siteRivals(JSON.parse(J(book)), ids)) !== J(sr)) bad('siteRivals: same book, different bytes');

/* switches */
const none = siteSwitches(['--site']);
if (none.feud !== undefined || none.injury !== undefined) bad(`no switch turns something on: ${J(none)}`);
const both = siteSwitches(['--site', '--feud', '--injury']);
if (J(both.feud) !== J(SITE_FEUD) || both.injury !== true) bad(`--feud --injury: ${J(both)}`);
for (const k of ['grudge', 'retaliate', 'benchClear', 'eject', 'ejectBatter']) if (SITE_FEUD[k] !== true) bad(`SITE_FEUD misses ${k}`);

/* files */
const players = JSON.parse(readFileSync(PLAYERS_IN, 'utf8'));
const off = siteFile(runSeasons(3, { seasons: 2, players }), { start: '2026-11-28', commit: 'abc', version: ENGINE_VERSION });
if (off.seasons.some(s => 'rivals' in s)) bad('feud off: season.json has rivals');
const tool = extra => execFileSync(process.execPath, [path.join(ROOT, 'league/tools/season_run.mjs'), '--site', '--start', '2026-11-28', '--seed', '3', '--seasons', '2', '--commit', 'abc', ...extra], { encoding: 'utf8' });
const t1 = tool(['--feud']);
if (t1 !== tool(['--feud'])) bad('--feud: two tool runs differ');
const runs = runSeasons(3, { seasons: 2, players, feud: { ...SITE_FEUD } });
if (siteSerialize(siteFile(runs, { start: '2026-11-28', commit: 'abc', version: ENGINE_VERSION })) !== t1) bad('--feud output differs from siteFile(runSeasons(feud))');
const file = JSON.parse(t1), tids = TEAMS.map(t => t.id);
runs.forEach((run, i) => { if (J(file.seasons[i].rivals) !== J(V.siteRivals(run.rivals, tids))) bad(`season ${i + 1}: rivals not from its grudge book`); });
const withNemesis = file.seasons.filter(s => s.rivals && Object.keys(s.rivals.nemesis).length).length;
if (!withNemesis) bad('--feud: no season with a 宿敵');
if (JSON.parse(tool(['--injury'])).seasons.some(s => 'rivals' in s)) bad('--injury alone adds rivals');

if (errs.length) { console.error('rivals_site.check FAIL\n- ' + errs.join('\n- ')); process.exit(1); }
console.log(`rivals_site.check ok: siteRivals, switches, feud off = no rivals, --feud file from the engine's grudges, ${withNemesis} of ${file.seasons.length} seasons with a 宿敵`);
