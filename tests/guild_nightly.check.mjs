/* The nightly 公會賽 runner's clock and paging (#1060): league/guild_nightly.js + league/tools/guild_nightly.mjs `when`.
 * Fails when
 *   - a run at 19:40 Taipei does not kick off at the named 20:00, or its date is not the Taipei day;
 *   - a late or hand run (past 20:00, or after midnight Taipei) waits for a far kickoff instead of now + LEAD_SEC, or the lock would not be
 *     pushed at least LEAD_SEC before the kickoff round's beacon exists;
 *   - nextNight does not start at season 1 night 0, does not count on from the standings, does not roll the season, or replays a published date;
 *   - fetchExport does not follow `next` over every page, or accepts an error page / a `next` that does not move;
 *   - `when` on a site dir does not print the shell lines the script evals (SKIP=1 when the standings hold the date).
 * Usage: node tests/guild_nightly.check.mjs */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { kickoffOf, nextNight, fetchExport, LEAD_SEC, GUILD_SEASON_NIGHTS } from '../league/guild_nightly.js';
import { whenLines } from '../league/tools/guild_nightly.mjs';
import { timeOf } from '../league/kickoff_seed.js';

const problems = [], bad = m => problems.push(m);
const utc = (d, h, m = 0) => Date.UTC(2026, 11, d, h, m) / 1000;

const cron = kickoffOf(utc(6, 11, 40));
if (cron.kickoff !== utc(6, 12) || cron.date !== '2026-12-06') bad(`19:40 Taipei run: kickoff ${cron.kickoff} ${cron.date} (want ${utc(6, 12)} 2026-12-06)`);
for (const [now, day] of [[utc(6, 12, 30), '2026-12-06'], [utc(6, 17), '2026-12-07'], [utc(6, 4), '2026-12-06'], [utc(6, 11, 59), '2026-12-06']]) {
  const k = kickoffOf(now);
  if (k.kickoff !== Math.ceil(now + LEAD_SEC)) bad(`run at ${new Date(now * 1000).toISOString()}: kickoff ${k.kickoff - now}s ahead (want ${LEAD_SEC})`);
  if (k.date !== day) bad(`run at ${new Date(now * 1000).toISOString()}: date ${k.date} (want ${day})`);
}
for (const now of [utc(6, 11, 40), utc(6, 12, 30), utc(6, 11, 58, 30)]) {
  const k = kickoffOf(now);
  if (timeOf(k.round) < k.kickoff || timeOf(k.round) - now < LEAD_SEC) bad(`run at ${now}: beacon of round ${k.round} out ${timeOf(k.round) - now}s after the run (want >= ${LEAD_SEC})`);
}

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
if (!eq(nextNight(null, '2026-12-06'), { season: 1, night: 0 })) bad('no standings: not season 1 night 0');
if (!eq(nextNight({ rank: [] }, '2026-12-06'), { season: 1, night: 0 })) bad('bad standings: not season 1 night 0');
if (!eq(nextNight({ season: 1, night: 3, date: '2026-12-05' }, '2026-12-06'), { season: 1, night: 4 })) bad('night after 3 is not 4');
if (!eq(nextNight({ season: 2, night: GUILD_SEASON_NIGHTS - 1, date: '2026-12-05' }, '2026-12-06'), { season: 3, night: 0 })) bad('last night of a season does not roll to the next');
if (nextNight({ season: 1, night: 3, date: '2026-12-06' }, '2026-12-06') !== null) bad('a published date is played again');

const fake = pages => { const seen = []; const f = async url => { seen.push(url); const after = new URL(url).searchParams.get('after') || ''; const p = pages[after]; return p ? { ok: true, status: 200, json: async () => p } : { ok: false, status: 500, json: async () => ({}) }; }; f.seen = seen; return f; };
const g = id => ({ id, name: id, base: '', members: [] });
const two = fake({ '': { ok: true, guilds: [g('a'), g('b')], next: 'b' }, b: { ok: true, guilds: [g('c')], next: null } });
const got = await fetchExport('https://example.test/', two);
if (got.length !== 2 || got.flatMap(p => p.guilds.map(x => x.id)).join() !== 'a,b,c') bad(`fetchExport pages ${JSON.stringify(got)}`);
if (two.seen.join() !== 'https://example.test/api/guilds/export,https://example.test/api/guilds/export?after=b') bad(`fetchExport urls ${two.seen.join()}`);
for (const [why, pages] of [['an error page', { '': { ok: true, guilds: [g('a')], next: 'a' } }], ['a stuck next', { '': { ok: true, guilds: [g('a')], next: 'a' }, a: { ok: true, guilds: [], next: 'a' } }], ['ok false', { '': { ok: false, guilds: [] } }]]) {
  let threw = false;
  try { await fetchExport('https://example.test', fake(pages)); } catch (e) { threw = true; }
  if (!threw) bad(`fetchExport accepted ${why}`);
}

const dir = mkdtempSync(path.join(tmpdir(), 'nightly-'));
try {
  const first = whenLines(utc(6, 11, 40), dir).join('\n');
  if (first !== `DATE=2026-12-06\nSEASON=1\nNIGHT=0\nROUND=${cron.round}\nKICKOFF=${utc(6, 12)}`) bad(`when, no standings:\n${first}`);
  mkdirSync(path.join(dir, 'guilds'));
  writeFileSync(path.join(dir, 'guilds/standings.json'), JSON.stringify({ season: 1, night: 0, date: '2026-12-06', rank: [] }));
  if (whenLines(utc(6, 12, 30), dir).join() !== 'DATE=2026-12-06,SKIP=1') bad('when: a second run the same day is not SKIP=1');
  if (!whenLines(utc(7, 11, 40), dir).includes('NIGHT=1')) bad('when: the next day is not night 1');
} finally { rmSync(dir, { recursive: true, force: true }); }

if (problems.length) { console.error(`guild_nightly: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('guild_nightly: ok');
