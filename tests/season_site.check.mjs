/* 試跑 season panel check (#743 part 1, plain Node). Fails when
 *   - two runs of `season_run.mjs --site` (same seed, start date, commit) differ by a byte, or the file's scores differ
 *     from runSeason() (the engine plays every game, rule 10),
 *   - seasonAt() on a hand-made two-night file gives other standings, day, pairings or last-night scores than worked by hand,
 *     or shows tonight's score before the night is over,
 *   - the 首頁 does not show 賽季尚未開始 when the file is missing, or misses day N / pairings / standings when it exists.
 * Usage: node tests/season_site.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = p => import(pathToFileURL(path.join(ROOT, p)));
const { siteFile, seasonAt, dayIndex, health } = await imp('league/season_site.js');
const { runSeason, runSeasons, siteRosters, siteSerialize, PLAYERS_IN, MIN_SITE_DAYS } = await imp('league/tools/season_run.mjs');
const { readFileSync } = await import('node:fs');
const { combine } = await imp('ui/site/shared.js');
const { view, trialPanel } = await imp('ui/site/home.js');
const problems = [], bad = s => problems.push(s), eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };

/* determinism: the tool twice, byte for byte, and equal to the in-process run */
const args = [path.join(ROOT, 'league/tools/season_run.mjs'), '--site', '--start', '2026-11-28', '--seed', '3', '--commit', 'abc'];
const out1 = execFileSync(process.execPath, args, { encoding: 'utf8' }), out2 = execFileSync(process.execPath, args, { encoding: 'utf8' });
if (out1 !== out2) bad('season_run --site: two runs differ');
const runs = runSeasons(3, { players: JSON.parse(readFileSync(PLAYERS_IN, 'utf8')) }), file = siteFile(runs, { start: '2026-11-28', commit: 'abc', version: JSON.parse(out1).engine.version });
if (siteSerialize(file) !== out1) bad('season_run --site output differs from siteFile(runSeasons(3))');
eq(file.nights.flatMap(n => n.games.map(g => g.score)), runs.flatMap(r => r.log.map(x => [x.awayRuns, x.homeRuns])), 'file scores = engine scores, all seasons');
eq(file.nights.map(n => n.day), file.nights.map((_, i) => i), 'nights count on without a gap across seasons');
if (file.nights.length < MIN_SITE_DAYS) bad(`default file covers ${file.nights.length} nights, want >= ${MIN_SITE_DAYS}`);
eq(file.seasons.map(x => x.nights).reduce((a, b) => a + b, 0), file.nights.length, 'seasons add up to the nights');
eq(file.seasons.map(x => !!x.turnover), file.seasons.map((_, i) => i < file.seasons.length - 1), 'turnover between seasons, none after the last');
eq(JSON.stringify(file.seasons[0].champion), JSON.stringify(runSeason(3, { rosters: siteRosters(JSON.parse(readFileSync(PLAYERS_IN, 'utf8')), 1) }).champion), 'season 1 = the single-season run of the same seed on the snapshot 一軍');
const two = JSON.parse(execFileSync(process.execPath, [...args, '--seasons', '2'], { encoding: 'utf8' }));
eq([two.seasons.length, two.nights.length, two.nights[two.seasons[0].nights].season, two.nights[two.seasons[0].nights].day], [2, two.seasons[0].nights + two.seasons[1].nights, 2, two.seasons[0].nights], '--seasons 2: season 2 opens the night after the final');
if (file.champion !== file.seasons[file.seasons.length - 1].champion) bad('file champion is the last season\'s');
if (file.nights.length > 200 || Buffer.byteLength(out1) > 60000) bad(`file too large for Pages: ${Buffer.byteLength(out1)} bytes`);

/* hand-made file: A,B,C,D, two nights + nothing else */
const hand = { trial: true, seed: 0, start: '2026-12-01', engine: { commit: 'x', version: 'y' }, champion: 'A', nights: [
  { day: 0, phase: 'season', games: [{ home: 'A', away: 'B', starters: ['b1', 'a1'], score: [2, 5] }, { home: 'C', away: 'D', starters: ['d1', 'c1'], score: [4, 1] }] },
  { day: 1, phase: 'season', games: [{ home: 'B', away: 'C', starters: ['c2', 'b2'], score: [3, 0] }, { home: 'D', away: 'A', starters: ['a2', 'd2'], score: [6, 2] }] },
] };
eq(dayIndex('2026-12-01', '2026-12-03'), 2, 'dayIndex across days');
eq(dayIndex('2026-12-01', 'nope'), null, 'dayIndex bad date');
const d1 = seasonAt(hand, '2026-12-02');   /* night 1 tonight, night 0 is last night */
eq([d1.state, d1.day, d1.total], ['on', 1, 2], 'day 2 of 2');
eq(d1.tonight, [{ home: 'B', away: 'C', starters: ['c2', 'b2'] }, { home: 'D', away: 'A', starters: ['a2', 'd2'] }], 'tonight: pairings + starters, no score');
eq(d1.last.map(g => g.score), [[2, 5], [4, 1]], 'last night scores');
/* score is [away, home]. By hand after night 0: A beat B 5-2, D beat C 4-1. A and D 1-0, no head-to-head, run diff +3 each:
 * table order (first seen: B, A, D, C) puts A before D; B and C 0-1, -3 each: B before C. */
eq(d1.standings, [{ id: 'A', w: 1, l: 0, rf: 5, ra: 2 }, { id: 'D', w: 1, l: 0, rf: 4, ra: 1 }, { id: 'B', w: 0, l: 1, rf: 2, ra: 5 }, { id: 'C', w: 0, l: 1, rf: 1, ra: 4 }], 'standings after night 1');
const over = seasonAt(hand, '2026-12-05');  /* night 1: C won at B 3-0, A won at D 6-2. A 2-0 (11-4); D and C 1-1, D beat C head to head; B 0-2 */
eq([over.state, over.champion, over.tonight], ['over', 'A', []], 'season over');
eq(over.standings.map(t => `${t.id} ${t.w}-${t.l} ${t.rf}-${t.ra}`), ['A 2-0 11-4', 'D 1-1 6-7', 'C 1-1 4-4', 'B 0-2 2-8'], 'final standings');
const before = seasonAt(hand, '2026-11-30');
eq([before.state, before.tonight, before.last, before.standings.every(t => t.w + t.l === 0)], ['before', [], [], true], 'before the start');
eq(seasonAt(null, '2026-12-02'), null, 'missing file');
eq(seasonAt({ ...hand, trial: false }, '2026-12-02'), null, 'not a trial file');

/* two seasons by hand (#749): A,B,C,D; season 1 = nights 0-1 (night 1 is its final), season 2 = nights 2-3 */
const g2 = (h, a, sc) => ({ home: h, away: a, starters: ['x', 'y'], score: sc });
const hand2 = { trial: true, seed: 0, start: '2026-12-01', engine: { commit: 'x', version: 'y' }, champion: 'C', nights: [
  { season: 1, day: 0, phase: 'season', games: [g2('A', 'B', [2, 5]), g2('C', 'D', [4, 1])] },
  { season: 1, day: 1, phase: 'final', games: [g2('A', 'D', [0, 1])] },
  { season: 2, day: 2, phase: 'season', games: [g2('B', 'A', [3, 1]), g2('D', 'C', [0, 2])] },
  { season: 2, day: 3, phase: 'final', games: [g2('B', 'C', [1, 0])] },
] };
const lastOne = seasonAt(hand2, '2026-12-02');   /* night 1 = the last night of season 1's schedule: tonight is its final */
eq([lastOne.season, lastOne.seasonDay, lastOne.seasonTotal, lastOne.phase, lastOne.lastSeason], [1, 1, 2, 'final', 1], 'last night of season 1');
eq(lastOne.standings.map(t => `${t.id} ${t.w}-${t.l} ${t.rf}-${t.ra}`), ['A 1-0 5-2', 'D 1-0 4-1', 'B 0-1 2-5', 'C 0-1 1-4'], 'standings of season 1 after night 0')
const openNo2 = seasonAt(hand2, '2026-12-03');   /* first night of season 2: standings from zero, last night is season 1's final with its score */
eq([openNo2.season, openNo2.seasonDay, openNo2.seasonTotal, openNo2.lastSeason, openNo2.phase], [2, 0, 2, 1, 'season'], 'first night of season 2');
eq(openNo2.standings.every(t => t.w + t.l === 0 && t.rf === 0), true, 'season 2 standings start from zero');
eq(openNo2.last.map(g => [g.score, g.phase]), [[[0, 1], 'final']], 'last night = season 1 final, score shown');
eq(openNo2.tonight.map(g => g.score), [undefined, undefined], 'season 2 opening night: no score');
const mid2 = seasonAt(hand2, '2026-12-04');
eq(mid2.standings.map(t => `${t.id} ${t.w}-${t.l} ${t.rf}-${t.ra}`).sort(), ['A 1-0 3-1', 'B 0-1 1-3', 'C 0-1 0-2', 'D 1-0 2-0'], 'season 2 table only counts season 2');
const over2 = seasonAt(hand2, '2026-12-05');
eq([over2.state, over2.season, over2.champion], ['over', 2, 'C'], 'two seasons over');
eq([seasonAt(hand2, '2026-11-30').season, seasonAt(hand2, '2026-11-30').state], [1, 'before'], 'before the start: season 1');

/* #743 part 3: health line by hand (hand = nights 0,1 from 2026-12-01, 4 games each night 2, engine commit 'x') */
eq(health(hand, '2026-12-01'), { date: null, games: 0, commit: 'x', version: 'y', ageHours: null, stale: false }, 'health on opening day: nothing computed yet');
eq(health(hand, '2026-12-02'), { date: '2026-12-01', games: 2, commit: 'x', version: 'y', ageHours: 0, stale: false }, 'health on day 2 midnight');
eq(health(hand, '2026-12-03', 23).ageHours, 47 - 24, 'night 1 ends at the start of 12-03: age = hours since');
eq([health(hand, '2026-12-03', 23).date, health(hand, '2026-12-03', 23).games, health(hand, '2026-12-03', 23).stale], ['2026-12-02', 4, false], 'newest night 12-02, 4 games, fresh');
eq([health(hand, '2026-12-04', 11).ageHours, health(hand, '2026-12-04', 11).stale], [35, false], '35 h old is fresh');
eq([health(hand, '2026-12-04', 13).ageHours, health(hand, '2026-12-04', 13).stale], [37, true], '37 h old is stale (> 36 h)');
eq([health(hand, '2026-12-09').stale, health(hand, '2026-12-09').date], [true, '2026-12-02'], 'a file that ran out stays red, newest night is its last');
eq(health(null, '2026-12-02'), null, 'health: missing file');
eq(health({ ...hand, engine: { commit: 'abcdef0123456789', version: '1' } }, '2026-12-02').commit, 'abcdef0', 'short commit = 7 chars');

/* the 首頁 */
const teams = { season: '0', teams: ['A', 'B', 'C', 'D'].map(id => ({ id, name: id + '隊' })) };
const none = view({ ...combine({ teams }), today: '2026-12-02' });
if (!none.includes('未開賽') || !none.includes('熱身賽季')) bad('home: no season file shows 未開賽 under 試跑');
const page = view({ ...combine({ teams, trial: hand }), today: '2026-12-02' });
for (const want of ['第 1 季 <b class="num">2/2</b>', 'C隊 <span class="at">對</span> B隊', '>c2・b2<', '昨晚', '>2 : 5<', '不算正式成績'])
  if (!page.includes(want)) bad(`home with a season file: missing ${want}`);
if (page.includes('>3 : 0<')) bad('home: tonight\'s score must stay hidden');
const p2 = view({ ...combine({ teams, trial: hand2 }), today: '2026-12-03' });
for (const want of ['第 2 季 <b class="num">1/2</b>', '昨晚']) if (!p2.includes(want)) bad(`home on season 2 night 1: missing ${want}`);
const real = view({ ...combine({ teams, trial: file }), today: '2026-11-28' });
if (!real.includes('<b class="num">1/') || real.includes('昨晚')) bad('home on opening day: day 1, no last night');

/* #1379: one standings table. While a 熱身賽季 runs, 戰績 shows its standings (A 1-0, D 1-0, B 0-1, C 0-1 after night 0) and the
 * panel drops its own table; before the start and with no file the 戰績 table stays on the ledger records. */
const rowsOf = html => [...html.matchAll(/<tr><td class="num rk">(\d+)<\/td><td>.*?>([A-D])隊<\/a><\/td><td class="num">(\d+)<\/td><td class="num">(\d+)<\/td>/g)].map(m => `${m[1]} ${m[2]} ${m[3]}-${m[4]}`);
eq(rowsOf(page), ['1 A 1-0', '2 D 1-0', '3 B 0-1', '4 C 0-1'], 'home 戰績 = 熱身賽季 standings');
if ((page.match(/<table/g) || []).length !== 1) bad('home: exactly one standings table while a 熱身賽季 runs');
if (!page.includes('<small class="tier">一軍</small>')) bad('home: last night\'s score must say 一軍');
const ledgerTeams = { season: '0', teams: ['A', 'B', 'C', 'D'].map((id, i) => ({ id, name: id + '隊', record: { w: i === 2 ? 1 : 0, l: i === 3 ? 1 : 0 } })) };
const pre = view({ ...combine({ teams: ledgerTeams, trial: hand }), today: '2026-11-30' });
eq(rowsOf(pre)[0], '1 C 1-0', 'home before the 熱身賽季 start: 戰績 from the ledger');
eq((pre.match(/<table/g) || []).length, 2, 'home before the start: panel keeps its zero table, 戰績 stays the ledger');
eq(rowsOf(view({ ...combine({ teams: ledgerTeams }), today: '2026-12-02' }))[0], '1 C 1-0', 'home with no 熱身賽季 file: 戰績 from the ledger');
if (!trialPanel({ ...combine({ teams, trial: hand }), today: '2026-12-02' }).includes('<table')) bad('trialPanel alone keeps its standings table');

const hp = view({ ...combine({ teams, trial: hand }), today: '2026-12-02', hour: 5 });
if (!hp.includes('12/1・2 場<span class="dev-only">・引擎 x') || hp.includes('class="health stale"')) bad('home: health line missing or red on a fresh file');
const hs = view({ ...combine({ teams, trial: hand }), today: '2026-12-09' });
if (!hs.includes('class="health stale"')) bad('home: stale health line must be red');
if (view({ ...combine({ teams }), today: '2026-12-02' }).includes('health')) bad('home: no file -> no health line');

/* #743 part 2: last night's pairing links to its 二軍 record on the same night, only when teams and night match */
const farmRec = (id, day, teams) => ({ id, tier: 2, day, seed: 1, engine: { commit: 'abc1234', version: 'y' }, teams, decisions: {}, result: { score: [1, 0], line_score: [[1], [0]] } });
const { TEAMS } = await imp('league/teams.js');
const T = TEAMS.map(t => t.id), ht = { ...hand, nights: [{ ...hand.nights[0], games: [{ home: T[1], away: T[0], starters: ['a', 'b'], score: [2, 5] }, { home: T[3], away: T[2], starters: ['c', 'd'], score: [4, 1] }] }, { day: 1, phase: 'season', games: [] }] };
const tTeams = { season: '0', teams: T.map(id => ({ id, name: id })) };
const linked = view({ ...combine({ teams: tTeams, trial: ht, farm: [farmRec('f-7', 0, [0, 1]), farmRec('f-8', 1, [2, 3]), farmRec('f-9', 0, [3, 2])] }), today: '2026-12-02' });
if (!linked.includes('href="play.html?f=f-7"')) bad('home: last night game 1 should link to f-7');
if (linked.includes('f-8') || linked.includes('f-9')) bad('home: a record of another night or with swapped teams must not link');
if (linked.split('二軍 ▶').length !== 2) bad('home: exactly one 二軍 ▶ link expected');
if (view({ ...combine({ teams: tTeams, trial: ht }), today: '2026-12-02' }).includes('二軍 ▶')) bad('home: no farm file -> no replay link');

/* the refill: --days N covers at least N nights and the first nights stay the same (same seed, start, commit) */
const small = JSON.parse(execFileSync(process.execPath, [...args, '--days', '10'], { encoding: 'utf8' })), big = JSON.parse(out1);
if (small.nights.length < 10 || small.nights.length >= big.nights.length) bad(`--days 10 gave ${small.nights.length} nights, want >= 10 and fewer than the default ${big.nights.length}`);
eq(small.nights, big.nights.slice(0, small.nights.length), '--days: the shared nights are identical');

if (problems.length) { console.error('season_site check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('season_site check ok');
