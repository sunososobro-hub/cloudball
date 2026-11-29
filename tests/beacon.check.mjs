/* Kickoff beacon from 2-3 drand relays (#979 item 1): league/beacon.js with a fake fetch (no network).
 * Fails when
 *   - all relays answer the same value and the result is not 'ok' with that beacon;
 *   - one or two relays are down / time out / answer junk or another round, and the rest agree, but it is not 'ok';
 *   - no relay answers, or the relays disagree, and the result is not 'delayed' (延播) without a beacon;
 *   - a round not yet published is asked of any relay, or is not 'delayed';
 *   - the URL is not <relay>/<quicknet chain>/public/<round>;
 *   - same lock + same fetched beacon do not give the same seeds (rule 11).
 * Usage: node tests/beacon.check.mjs */
import * as B from '../league/beacon.js';
import * as K from '../league/kickoff_seed.js';

const problems = [], bad = m => problems.push(m);
const round = K.roundAt(Date.UTC(2026, 11, 5, 12) / 1000), after = K.timeOf(round) + 1;
const v1 = 'ab'.repeat(32), v2 = '0123456789abcdef'.repeat(4);
const relays = ['https://r1.test', 'https://r2.test/', 'https://r3.test'];
const answer = (r, value) => ({ ok: true, json: async () => ({ round: r, randomness: value, signature: 'x' }) });
const fake = per => {
  const calls = [];
  const fetch = async url => {
    calls.push(url);
    const i = relays.findIndex(b => url.startsWith(b.replace(/\/+$/, '') + '/'));
    const how = per[i];
    if (how === 'down') throw new Error('ECONNREFUSED');
    if (how === '500') return { ok: false, json: async () => ({}) };
    if (how === 'hang') return new Promise(() => {});
    if (how === 'junk') return { ok: true, json: async () => ({ round, randomness: 'not hex' }) };
    if (how === 'other-round') return answer(round + 1, v1);
    return answer(round, how);
  };
  return { fetch, calls };
};
const run = async per => { const f = fake(per); return { r: await B.fetchBeacon({ round, fetch: f.fetch, relays, nowSec: after, timeoutMs: 50 }), calls: f.calls }; };

{ const { r, calls } = await run([v1, v1, v1]);
  if (r.state !== 'ok' || r.beacon !== v1 || r.relays.length !== 3) bad(`3 agree: ${JSON.stringify(r)}`);
  const want = `https://r2.test/${K.DRAND_CHAIN}/public/${round}`;
  if (!calls.includes(want)) bad(`relay URL: ${calls.join(' ')}, want ${want}`); }
{ const { r } = await run([v1.toUpperCase(), v1, v1]); if (r.state !== 'ok' || r.beacon !== v1) bad(`upper-case hex not read as the same beacon: ${JSON.stringify(r)}`); }
for (const per of [['down', v1, v1], [v1, '500', 'hang'], ['junk', 'other-round', v1], ['hang', 'down', v1]]) {
  const { r } = await run(per);
  if (r.state !== 'ok' || r.beacon !== v1) bad(`${per.join('/')}: ${JSON.stringify(r)} (the answering relays agree)`);
}
for (const [per, reason] of [[['down', '500', 'hang'], 'no relay answered'], [['junk', 'other-round', 'down'], 'no relay answered'], [[v1, v2, v1], 'relays disagree'], [[v1, 'down', v2], 'relays disagree']]) {
  const { r } = await run(per);
  if (r.state !== 'delayed' || 'beacon' in r || r.reason !== reason) bad(`${per.join('/')}: ${JSON.stringify(r)}, want delayed (${reason})`);
  if (B.beaconLabel(r) !== '延播') bad(`${per.join('/')}: label ${B.beaconLabel(r)}, want 延播`);
}
{ const f = fake([v1, v1, v1]);
  const r = await B.fetchBeacon({ round, fetch: f.fetch, relays, nowSec: K.timeOf(round) - 1, timeoutMs: 50 });
  if (r.state !== 'delayed' || r.reason !== 'not published yet') bad(`before kickoff: ${JSON.stringify(r)}`);
  if (f.calls.length) bad(`before kickoff ${f.calls.length} relay calls were made`); }
{ const { r } = await run([v1, v1, v1]);
  if (B.beaconLabel(r) !== '') bad('ok result shows a label');
  const lh = K.sha256Hex('lock'), seed = b => K.kickoffSeed({ beacon: b, lockHash: lh, commit: 'abc1234', home: 'a', away: 'b' });
  const again = (await run(['down', v1, 'hang'])).r;
  if (seed(r.beacon) !== seed(again.beacon)) bad('same lock + same beacon from other relays gave another seed');
  if (seed(v1) === seed(v2)) bad('two beacons gave the same seed'); }
if (B.RELAYS.length < 2 || B.RELAYS.length > 3) bad(`RELAYS has ${B.RELAYS.length} entries, want 2-3`);

if (problems.length) { console.error(`beacon check: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log('beacon check: ok (agree, partial outage, none, disagree, before kickoff)');
