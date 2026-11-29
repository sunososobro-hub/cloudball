/* The kickoff beacon from 2-3 public drand relays (#979 item 1, comment A of #917). No key, no paid API (rule 17), no engine.
 *
 *   fetchBeacon({ round, fetch, relays, nowSec, timeoutMs })   -> { state, round, beacon?, relays, reason? }
 *     state 'ok'      : every relay that answered gave the same randomness for `round` (at least MIN_AGREE of them)
 *     state 'delayed' : 延播. No relay answered, the relays disagree, or `round` is not published yet (nowSec before timeOf(round),
 *                       then no relay is even asked). The caller never guesses a seed: no beacon = the night is not played yet.
 *   relayUrl(base, round)   the drand HTTP path of `round` on the quicknet chain
 *   beaconLabel(result)     the short text the page shows ('' when ok, DELAYED_LABEL otherwise)
 *
 * `fetch` is injected (Node 22 / the browser pass globalThis.fetch, checks pass a fake), so this module makes no call by itself.
 * The relays only carry drand's value: they agree when honest; one that differs makes the night 延播 instead of picking a side. */
import { DRAND_CHAIN, isBeacon, timeOf } from './kickoff_seed.js';

export const RELAYS = ['https://api.drand.sh', 'https://api2.drand.sh', 'https://drand.cloudflare.com'];
export const MIN_AGREE = 1;              /* answers needed when none disagrees (2 of 3 relays can be down on a bad night) */
export const RELAY_TIMEOUT_MS = 5000;    /* per relay; a slower relay counts as not answering */
export const DELAYED_LABEL = '延播';

export const relayUrl = (base, round) => `${String(base).replace(/\/+$/, '')}/${DRAND_CHAIN}/public/${round}`;

async function askRelay(fetch, base, round, timeoutMs) {
  let timer;
  const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); });
  try {
    const answer = (async () => {
      const res = await fetch(relayUrl(base, round));
      if (!res || !res.ok) return null;
      const body = await res.json();
      if (!body || body.round !== round) return null;
      const r = String(body.randomness || '').toLowerCase();
      return isBeacon(r) ? r : null;
    })().catch(() => null);
    return await Promise.race([answer, timeout]);
  } finally { clearTimeout(timer); }
}

export async function fetchBeacon({ round, fetch, relays = RELAYS, nowSec, timeoutMs = RELAY_TIMEOUT_MS } = {}) {
  if (!Number.isInteger(round) || round < 1) throw new Error('fetchBeacon: round must be a positive integer');
  if (typeof fetch !== 'function') throw new Error('fetchBeacon: pass fetch (globalThis.fetch or a fake)');
  if (nowSec !== undefined && nowSec < timeOf(round)) return { state: 'delayed', round, relays: [], reason: 'not published yet' };
  const answers = await Promise.all(relays.map(base => askRelay(fetch, base, round, timeoutMs)));
  const got = relays.map((base, i) => ({ base, beacon: answers[i] })).filter(a => a.beacon);
  const values = [...new Set(got.map(a => a.beacon))];
  if (!got.length) return { state: 'delayed', round, relays: [], reason: 'no relay answered' };
  if (values.length > 1) return { state: 'delayed', round, relays: got.map(a => a.base), reason: 'relays disagree' };
  if (got.length < MIN_AGREE) return { state: 'delayed', round, relays: got.map(a => a.base), reason: 'too few answers' };
  return { state: 'ok', round, beacon: values[0], relays: got.map(a => a.base) };
}

export const beaconLabel = result => (result && result.state === 'ok' ? '' : DELAYED_LABEL);
