/* 預測 odds on the spot (#1205, league/odds.js). Fails when
 *   - the same matchup does not give the same table twice (byte for byte), or another date / opponent / lineup gives the same seed,
 *   - a probability is outside 0..1, the nine batter rows are missing, or the table does not feed league/predict.js menu(),
 *   - the table does not move when the lineup changes (the hash is part of the seed), or an unknown engine is accepted,
 *   - ODDS_SIMS games at the measured speed take more than SIM_BUDGET_MS (the time is printed),
 *   - league/odds.js touches Math.random, Date, fetch, localStorage or an import of the network.
 * Usage: node tests/odds.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { computeOdds, lineupHash, oddsSeed, gameSeed, oddsKey, ODDS_SIMS } from '../league/odds.js';
import { menu } from '../league/predict.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], fail = m => bad.push(m);
const SIM_BUDGET_MS = 30000;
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

/* speed: the full ODDS_SIMS, time printed (the PR quotes it) */
const t1 = Date.now(); computeOdds({ ...M, sims: ODDS_SIMS }); const full = Date.now() - t1;
if (full > SIM_BUDGET_MS) fail(`${ODDS_SIMS} games took ${full} ms (> ${SIM_BUDGET_MS})`);

const src = readFileSync(path.join(ROOT, 'league/odds.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const w of ['Math.random', 'Date.now', 'new Date', 'fetch(', 'localStorage', 'XMLHttpRequest', 'import(']) if (src.includes(w)) fail(`league/odds.js uses ${w}`);

console.log(`odds check: 60 games ${ms / 2 | 0} ms each run; ${ODDS_SIMS} games ${full} ms in Node`);
if (bad.length) { console.error(bad.map(m => `FAIL: ${m}`).join('\n')); process.exit(1); }
console.log('odds.check: ok');
