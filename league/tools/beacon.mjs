/* Print the drand beacon of a kickoff round from 2-3 public relays (#979 item 1), for `guild_night.mjs --round N --beacon <hex>`.
 *   node league/tools/beacon.mjs --round N
 * stdout: the 64-hex beacon (exit 0), or nothing with `延播: <reason>` on stderr (exit 3): the night waits, no seed is guessed.
 * Free public endpoints, no key (rule 17). */
import { fetchBeacon } from '../beacon.js';

const a = process.argv.slice(2), round = Number(a.includes('--round') ? a[a.indexOf('--round') + 1] : NaN);
if (!Number.isInteger(round) || round < 1) { console.error('usage: node league/tools/beacon.mjs --round N'); process.exit(2); }
const r = await fetchBeacon({ round, fetch: globalThis.fetch, nowSec: Date.now() / 1000 });
if (r.state === 'ok') { console.log(r.beacon); process.exit(0); }
console.error(`延播: ${r.reason} (round ${round})`);
process.exit(3);
