/* 預測 odds on the page (#1205 part 2): ask ui/odds_worker.js for a matchup's table, show 「算賠率中…」 while it runs, and keep
 * each table per matchup (league/odds.js oddsKey: date|guild|opponent|lineup hash) so a second game vs the same opponent is instant.
 *
 *   ODDS_CACHE_PREFIX         localStorage key prefix; a table is stored as JSON under prefix + oddsKey(m)
 *   ODDS_CACHE_MAX            tables kept in localStorage (oldest dropped first); a blocked store = memory only
 *   progressLine(done, total) 「算賠率中… 40%」 (done 0 / total 0 -> 「算賠率中…」)
 *   oddsFor(m, opts)          Promise of the table. m = computeOdds input without `engine`. opts:
 *                               onProgress(text, done, total)  the progress line, every PROGRESS_EVERY games
 *                               engineUrl                      passed to the worker (pinned engine)
 *                               makeWorker()                   default: a module Worker of ./odds_worker.js
 *                               storage                        default: localStorage (errors = no persistent cache)
 *                             #1299 b2: m.agents (his 打法 preset, league/friendly_choice.js applyChoice) goes to the worker; m.ap keys the cache, m.pen (後援) too
 *   clearMemory()             forget the in-memory tables (tests)
 * A cached table never calls onProgress and never starts a worker. Display only (rule 10): the payout uses the nightly
 * recompute's own table (#1208), never this one. */
import { oddsKey } from '../league/odds.js';

export const ODDS_CACHE_PREFIX = 'cb-odds:';
export const ODDS_CACHE_MAX = 12;
const INDEX_KEY = ODDS_CACHE_PREFIX + 'index';
const memory = new Map();
let nextId = 1;

export const clearMemory = () => memory.clear();
export const progressLine = (done, total) => total > 0 ? `算賠率中… ${Math.floor(100 * done / total)}%` : '算賠率中…';

const store = s => {
  try { return s === undefined ? globalThis.localStorage || null : s; } catch (e) { return null; }
};
const readStored = (s, key) => {
  try { const v = s && s.getItem(ODDS_CACHE_PREFIX + key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
};
const writeStored = (s, key, odds) => {
  if (!s) return;
  try {
    let idx = [];
    try { idx = JSON.parse(s.getItem(INDEX_KEY) || '[]'); } catch (e) { idx = []; }
    if (!Array.isArray(idx)) idx = [];
    idx = idx.filter(k => k !== key).concat(key);
    while (idx.length > ODDS_CACHE_MAX) s.removeItem(ODDS_CACHE_PREFIX + idx.shift());
    s.setItem(ODDS_CACHE_PREFIX + key, JSON.stringify(odds));
    s.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch (e) { /* full or blocked store: memory only */ }
};
const defaultWorker = () => new Worker(new URL('./odds_worker.js', import.meta.url), { type: 'module' });

export function oddsFor(m, opts = {}) {
  const key = oddsKey(m), s = store(opts.storage);
  if (memory.has(key)) return memory.get(key);
  const saved = readStored(s, key);
  if (saved) { const p = Promise.resolve(saved); memory.set(key, p); return p; }
  const onProgress = opts.onProgress || (() => {});
  const p = new Promise((resolve, reject) => {
    const w = (opts.makeWorker || defaultWorker)(), id = nextId++;
    onProgress(progressLine(0, 0), 0, 0);
    w.onmessage = ev => {
      const x = ev.data || {};
      if (x.id !== id) return;
      if (x.type === 'progress') onProgress(progressLine(x.done, x.total), x.done, x.total);
      else if (x.type === 'done') { w.terminate(); writeStored(s, key, x.odds); resolve(x.odds); }
      else if (x.type === 'error') { w.terminate(); reject(new Error(x.message)); }
    };
    w.onerror = e => { w.terminate(); reject(new Error((e && e.message) || 'odds worker failed')); };
    w.postMessage({ id, m: { rosters: m.rosters, starters: m.starters, date: m.date, guildId: m.guildId, oppId: m.oppId, sims: m.sims, ...(m.agents ? { agents: m.agents } : {}) }, engineUrl: opts.engineUrl });
  });
  memory.set(key, p);
  p.catch(() => memory.delete(key));   /* a failed run is not cached: the next click tries again */
  return p;
}
