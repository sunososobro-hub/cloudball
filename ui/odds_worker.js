/* 預測 odds Web Worker (#1205 part 2). Runs league/odds.js computeOdds off the page thread so the 「算賠率中…」 line can move.
 * Load as a module worker: new Worker(new URL('./odds_worker.js', import.meta.url), { type: 'module' }) (ui/odds_client.js).
 * Message in:  { id, m: { rosters, starters, date, guildId, oppId, sims? }, engineUrl? }   (engineUrl: default ../engine/index.js;
 *              the pinned commit's engine from jsDelivr when the page plays with one)
 * Messages out: { id, type: 'progress', done, total } every PROGRESS_EVERY games, then { id, type: 'done', odds } or { id, type: 'error', message }.
 * Display only (rule 10): the payout always uses the nightly recompute's own table (#1208), never this one.
 * handle() is exported so tests/odds_client.check.mjs runs the same code in Node. */
import { computeOdds } from '../league/odds.js';

const DEFAULT_ENGINE = '../engine/index.js';
const engines = new Map();
const loadDefault = url => {
  if (!engines.has(url)) engines.set(url, import(new URL(url, import.meta.url).href));
  return engines.get(url);
};

export async function handle(msg, post, load = loadDefault) {
  const id = msg && msg.id;
  try {
    const engine = await load((msg && msg.engineUrl) || DEFAULT_ENGINE);
    const odds = computeOdds({ ...msg.m, engine }, (done, total) => post({ id, type: 'progress', done, total }));
    post({ id, type: 'done', odds });
  } catch (e) {
    post({ id, type: 'error', message: String(e && e.message || e) });
  }
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  self.onmessage = ev => handle(ev.data, x => self.postMessage(x));
}
