/* 預測 odds on the spot (#1205, league/odds.js). Fails when
 *   - the same matchup does not give the same table twice (byte for byte), or another date / opponent / lineup gives the same seed,
 *   - a probability is outside 0..1, the nine batter rows are missing, or the table does not feed league/predict.js menu(),
 *   - the table does not move when the lineup changes (the hash is part of the seed), or an unknown engine is accepted,
 *   - ODDS_SIMS games cost more than ODDS_REF_LIMIT times a fixed reference workload timed in turns with them (#1837; times and ratio are printed),
 *   - league/odds.js touches Math.random, Date, fetch, localStorage or an import of the network.
 * Usage: node tests/odds.check.mjs   (ODDS_INJECT=17 plays 17% extra games, to see the speed check fail) */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { computeOdds, lineupHash, oddsSeed, gameSeed, oddsKey, ODDS_SIMS } from '../league/odds.js';
import { menu } from '../league/predict.js';
import { refGame, refDigest, REF_DIGEST } from './speedref.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], fail = m => bad.push(m);
/* #1837: the budget was 30 s of wall clock, and GitHub runners take 17 to 37 s for the same code. Now: CPU time of the ODDS_SIMS games / CPU time
 * of the reference (tests/speedref.mjs: REF_PER_TURN reference games after every TURN odds games, so both see the same machine at the same
 * moment). ODDS_REF_BASE = that ratio for engine 0.4.57 on a quiet box (8.10 to 8.12); ODDS_REF_SLACK: 8 jobs on 2 cores read up to 8% high, and a
 * 17% slower engine (read 9.48 and up) must fail. Never raise either to make a red check green: find what got slower. A faster engine: lower the base. */
const TURN = 10, REF_PER_TURN = 6, REF_KINDS = 40, WARM_GAMES = 120, WARM_REFS = 200;
const ODDS_REF_BASE = 8.12, ODDS_REF_SLACK = 1.12, ODDS_REF_LIMIT = ODDS_REF_BASE * ODDS_REF_SLACK;
const rosters = [engine.ROSTERS[0], engine.ROSTERS[1]];
const M = { engine, rosters, starters: [0, 0], date: '2026-12-02', guildId: 'g1', oppId: 'g2', sims: 60 };

const t0 = Date.now();
const a = computeOdds(M), b = computeOdds(M);
const ms = Date.now() - t0;
if (JSON.stringify(a) !== JSON.stringify(b)) fail('same matchup gave two different tables');
if (a.sims !== 60 || a.bat.length !== 9) fail(`shape: sims ${a.sims}, bat rows ${a.bat.length}`);
const ps = [a.team.win, ...Object.values(a.team.runsOver), ...a.bat.flatMap(x => [x.hit, x.tb2, x.hr]), ...Object.values(a.sp.kOver), ...Object.values(a.sp.raMax)];
if (!ps.every(p => typeof p === 'number' && p >= 0 && p <= 1)) fail('a probability is outside 0..1');
if (!(a.bat.every(x => x.hit >= x.tb2 || x.tb2 - x.hit < 0.05) && a.bat.every(x => x.hit >= x.hr))) fail('hit < home run for a slot');
if (a.bat.reduce((s, x) => s + x.hit, 0) <= 0) fail('nobody ever hit in 60 games');
const offered = menu(a, 3, true);
if (!offered.some(x => x.id === 'win' || x.id === 'lose')) fail('menu() offers no team pick from the table');

/* seeds: public, fixed by (date, guild, opponent, lineup hash) */
const h = lineupHash(rosters[0]);
const s0 = oddsSeed('2026-12-02', 'g1', 'g2', h);
if (s0 !== oddsSeed('2026-12-02', 'g1', 'g2', h)) fail('oddsSeed is not stable');
for (const [d, g, o, hh] of [['2026-12-03', 'g1', 'g2', h], ['2026-12-02', 'g9', 'g2', h], ['2026-12-02', 'g1', 'g9', h], ['2026-12-02', 'g1', 'g2', '00000000']]) if (oddsSeed(d, g, o, hh) === s0) fail(`seed ignores ${d} ${g} ${o} ${hh}`);
if (gameSeed(s0, 0) === gameSeed(s0, 1)) fail('gameSeed repeats');
const swapped = { ...rosters[0], bat: [rosters[0].bat[1], rosters[0].bat[0], ...rosters[0].bat.slice(2)] };
if (lineupHash(swapped) === h) fail('lineup hash ignores the batting order');
if (oddsKey({ ...M, rosters: [swapped, rosters[1]] }) === oddsKey(M)) fail('cache key ignores the lineup');
if (JSON.stringify(computeOdds({ ...M, rosters: [swapped, rosters[1]] })) === JSON.stringify(a)) fail('table did not move with the lineup');
try { computeOdds({ ...M, engine: null }); fail('accepted a missing engine'); } catch (e) { /* named error expected */ }

/* progress line */
const seen = []; computeOdds({ ...M, sims: 100 }, (d, n) => seen.push([d, n]));
if (!seen.length || seen[seen.length - 1][0] !== 100 || seen[seen.length - 1][1] !== 100) fail(`progress did not end at 100/100: ${JSON.stringify(seen.slice(-1))}`);

/* speed: the full ODDS_SIMS in turns with the reference (the PR quotes the line) */
if (refDigest() !== REF_DIGEST) fail(`tests/speedref.mjs is not the pinned work (${refDigest()}, pinned ${REF_DIGEST}): its limits need a new calibration`);
const cpuMs = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const inject = Number(process.env.ODDS_INJECT) || 0;
function measure() {
  const spent = { odds: { cpu: 0, wall: 0 }, ref: { cpu: 0, wall: 0 } };
  let mark = null, played = 0, refs = 0, extra = 0;
  const lap = who => { const now = { cpu: cpuMs(), wall: performance.now() }; if (who) { spent[who].cpu += now.cpu - mark.cpu; spent[who].wall += now.wall - mark.wall; } mark = now; };
  const timed = { ...engine, simGame: (...args) => {
    const g = engine.simGame(...args);
    for (extra += inject / 100; extra >= 1; extra--) engine.simGame(...args);
    if (++played % TURN === 0) { lap('odds'); for (let i = 0; i < REF_PER_TURN; i++) refGame(refs++ % REF_KINDS); lap('ref'); }
    return g;
  } };
  lap(); computeOdds({ ...M, engine: timed, sims: ODDS_SIMS }); lap('odds');
  return { ratio: spent.odds.cpu / spent.ref.cpu, wall: Math.round(spent.odds.wall), cpu: Math.round(spent.odds.cpu), ref: Math.round(spent.ref.cpu) };
}
computeOdds({ ...M, sims: WARM_GAMES }); for (let i = 0; i < WARM_REFS; i++) refGame(i % REF_KINDS);   /* both compiled before the clock starts */
/* a busy machine only ever adds to the ratio, so one over the limit is measured once more and the lower one counts: slower code is over it both times */
const rounds = [measure()]; if (!(rounds[0].ratio <= ODDS_REF_LIMIT)) rounds.push(measure());
const best = rounds.reduce((x, y) => (y.ratio < x.ratio ? y : x)), full = best.wall;
if (!(best.ratio <= ODDS_REF_LIMIT)) fail(`${ODDS_SIMS} games cost ${best.ratio.toFixed(2)} x the reference (> ${ODDS_REF_LIMIT.toFixed(2)}): ${((best.ratio / ODDS_REF_BASE - 1) * 100).toFixed(0)}% over the base, so simGame or computeOdds got slower, not the runner`);

const src = readFileSync(path.join(ROOT, 'league/odds.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const w of ['Math.random', 'Date.now', 'new Date', 'fetch(', 'localStorage', 'XMLHttpRequest', 'import(']) if (src.includes(w)) fail(`league/odds.js uses ${w}`);

console.log(`odds check: 60 games ${ms / 2 | 0} ms each run; ${ODDS_SIMS} games ${full} ms in Node (cpu ${best.cpu} ms, reference ${best.ref} ms, ratio ${rounds.map(r => r.ratio.toFixed(2)).join(' then ')}, limit ${ODDS_REF_LIMIT.toFixed(2)})`);
if (bad.length) { console.error(bad.map(m => `FAIL: ${m}`).join('\n')); process.exit(1); }
console.log('odds.check: ok');
