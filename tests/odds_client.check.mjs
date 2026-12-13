/* 預測 odds on the page (#1205 part 2: ui/odds_worker.js + ui/odds_client.js). Runs the worker's own handle() with the real
 * engine behind a fake Worker and a fake localStorage. Fails when
 *   - the worker's table differs from league/odds.js computeOdds for the same matchup (byte for byte),
 *   - no 「算賠率中…」 progress line reaches the page, or the last one is not 100%,
 *   - a second request for the same matchup starts a worker or shows progress (must be instant), in memory or from storage,
 *   - another opponent or lineup reuses a cached table,
 *   - a worker error resolves, or stays cached (the next click must retry),
 *   - a blocked / throwing storage breaks the request, or the stored tables grow past ODDS_CACHE_MAX.
 * Usage: node tests/odds_client.check.mjs */
import * as engine from '../engine/index.js';
import { computeOdds } from '../league/odds.js';
import { handle } from '../ui/odds_worker.js';
import { oddsFor, clearMemory, progressLine, ODDS_CACHE_MAX, ODDS_CACHE_PREFIX } from '../ui/odds_client.js';

const bad = [], fail = m => bad.push(m);
const rosters = [engine.ROSTERS[0], engine.ROSTERS[1]];
const M = { rosters, starters: [0, 0], date: '2026-12-02', guildId: 'g1', oppId: 'g2', sims: 50 };

let started = 0;
const fakeWorker = (opts = {}) => () => {
  started++;
  const w = { onmessage: null, onerror: null, terminated: false, terminate() { this.terminated = true; } };
  w.postMessage = msg => setTimeout(() => {
    if (opts.crash) return w.onerror({ message: 'boom' });
    handle(msg, x => w.onmessage({ data: x }), async () => (opts.noEngine ? {} : engine));
  }, 0);
  return w;
};
const memStore = () => { const m = new Map(); return { map: m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };

const direct = JSON.stringify(computeOdds({ ...M, engine }));
const st = memStore(), lines = [];
const a = await oddsFor(M, { makeWorker: fakeWorker(), storage: st, onProgress: t => lines.push(t) });
if (JSON.stringify(a) !== direct) fail('worker table differs from computeOdds for the same matchup');
if (!lines.length || !lines.every(t => t.startsWith('算賠率中…'))) fail(`progress lines: ${JSON.stringify(lines.slice(0, 3))}`);
if (lines[lines.length - 1] !== progressLine(50, 50) || !lines[lines.length - 1].endsWith('100%')) fail(`last progress line ${lines[lines.length - 1]}`);
if (started !== 1) fail(`first request started ${started} workers`);

/* second game vs the same opponent: instant (memory), then after a reload (storage) */
const lines2 = [];
const b = await oddsFor(M, { makeWorker: fakeWorker(), storage: st, onProgress: t => lines2.push(t) });
if (started !== 1 || lines2.length || JSON.stringify(b) !== direct) fail('same matchup was computed again (memory cache)');
clearMemory();
const c = await oddsFor(M, { makeWorker: fakeWorker(), storage: st, onProgress: t => lines2.push(t) });
if (started !== 1 || lines2.length || JSON.stringify(c) !== direct) fail('same matchup was computed again after a reload (storage cache)');

/* other opponent / other lineup: new table */
await oddsFor({ ...M, oppId: 'g3' }, { makeWorker: fakeWorker(), storage: st });
if (started !== 2) fail('another opponent reused a cached table');
const swapped = { ...rosters[0], bat: [rosters[0].bat[1], rosters[0].bat[0], ...rosters[0].bat.slice(2)] };
await oddsFor({ ...M, rosters: [swapped, rosters[1]] }, { makeWorker: fakeWorker(), storage: st });
if (started !== 3) fail('another lineup reused a cached table');

/* errors reject and are not cached */
for (const [name, o] of [['crash', { crash: true }], ['no engine', { noEngine: true }]]) {
  clearMemory();
  const mm = { ...M, oppId: `err-${name}` };
  let rejected = false;
  try { await oddsFor(mm, { makeWorker: fakeWorker(o), storage: st }); } catch (e) { rejected = true; }
  if (!rejected) fail(`${name}: a failed worker resolved`);
  const before = started;
  try { await oddsFor(mm, { makeWorker: fakeWorker(o), storage: st }); } catch (e) { /* expected */ }
  if (started !== before + 1) fail(`${name}: a failed run stayed cached`);
}

/* blocked storage: still works, memory only */
clearMemory();
const d = await oddsFor({ ...M, oppId: 'g4' }, { makeWorker: fakeWorker(), storage: throwing });
if (!d || d.sims !== 50) fail('throwing storage broke the request');
clearMemory();
const e = await oddsFor({ ...M, oppId: 'g5' }, { makeWorker: fakeWorker(), storage: null });
if (!e || e.sims !== 50) fail('no storage broke the request');

/* the stored tables stay within ODDS_CACHE_MAX */
const st2 = memStore();
for (let i = 0; i < ODDS_CACHE_MAX + 3; i++) { clearMemory(); await oddsFor({ ...M, sims: 5, oppId: `cap${i}` }, { makeWorker: fakeWorker(), storage: st2 }); }
const kept = [...st2.map.keys()].filter(k => k.startsWith(ODDS_CACHE_PREFIX) && !k.endsWith('index')).length;
if (kept !== ODDS_CACHE_MAX) fail(`storage holds ${kept} tables, cap ${ODDS_CACHE_MAX}`);
if (progressLine(0, 0) !== '算賠率中…') fail(`progressLine(0, 0) = ${progressLine(0, 0)}`);

if (bad.length) { console.error('odds_client check FAILED:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log(`odds_client check ok: worker = computeOdds, ${lines.length} progress lines, cache by matchup (memory + storage, cap ${ODDS_CACHE_MAX}), errors retried`);
