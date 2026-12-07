/* 球團人氣 (#1233, league/guild_pop.js). Fixed fixtures, no network. Fails when
 *   - popOf is not the sum of round(pay(p) * POP_SCALE) over the 領隊's verified hits of the last POP_DAYS days (coach hits, other guilds,
 *     days outside the window, a second shard of one day, bad rows must not count);
 *   - the window does not decay: a hit on day D counts through D + POP_DAYS - 1 and is gone on D + POP_DAYS;
 *   - wantedBy does not put higher 人氣 first among equal seat and kind (fan before 系統工會 and 先發 before 板凳 still win over 人氣).
 * Usage: node tests/guild_pop.check.mjs */
import { popOf } from '../league/guild_pop.js';
import { wantedBy, STARTER, BENCH } from '../league/guild_wanted.js';
import { pay, POP_DAYS, POP_SCALE } from '../league/predict.js';

const problems = [], bad = m => problems.push(m);
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const one = p => Math.round(pay(p) * POP_SCALE);
const shard = (date, guilds) => ({ date, guilds });
const L = (...ps) => ({ leader: ps.map((p, i) => ({ pid: 'x', n: i + 1, p })), coach: [] });

const shards = [
  shard('20261201', { g1: L(0.5, 0.25), g2: L(0.5) }),
  shard('20261130', { g1: { leader: [], coach: [{ pid: 'c', n: 1, p: 0.5 }] } }),
  shard('2026-11-20', { g1: L(0.4) }),
  shard('20261117', { g1: L(0.4) }),
  shard('20261201', { g1: L(0.5) }),   /* a second shard of the same day: ignored */
];
eq(popOf(shards, 'g1', '20261201'), one(0.5) + one(0.25) + one(0.4), 'sum: leader hits in window only');
eq(popOf(shards, 'g2', '20261201'), one(0.5), 'other guild');
eq(popOf(shards, 'nope', '20261201'), 0, 'unknown guild');
eq(popOf(shards, 'g1', '20261201') === popOf(shards, 'g1', '2026-12-01'), true, 'date forms agree');
/* decay: hit on 2026-11-20 counts through +POP_DAYS-1 days, gone at +POP_DAYS */
const solo = [shard('20261120', { g1: L(0.4) })];
eq(popOf(solo, 'g1', '20261203') > 0 && POP_DAYS === 14, true, 'still in window');
eq(popOf(solo, 'g1', '20261203'), one(0.4), 'day 13 after');
eq(popOf(solo, 'g1', '20261204'), 0, 'day 14 after: decayed');
eq(popOf(solo, 'g1', '20261119'), 0, 'a shard after the end day does not count');
eq(popOf(undefined, 'g1', '20261201'), 0, 'no shards');
eq(popOf([null, { date: 'x' }, shard('20261201', { g1: { leader: [null, { p: 'a' }, { p: 0 }, { p: 2 }] } })], 'g1', '20261201'), 0, 'bad rows');
eq(popOf(shards, 'g1', 'garbage'), 0, 'bad day');
eq(popOf([shard('20261201', { g1: L(0.5) })], '__proto__', '20261201'), 0, 'proto key');

const ss = { kind: 'bat', pos: 'SS' };
const G = (id, pop, members = [], system = false) => ({ id, name: id, system, pop, members });
const order = gs => wantedBy(gs, ss).map(w => `${w.guild.id}:${w.seat}`);
eq(order([G('a', 0), G('b', 300), G('c', 100), G('d')]), [`b:${STARTER}`, `c:${STARTER}`, `a:${STARTER}`, `d:${STARTER}`], '人氣 first, missing = 0, then id');
eq(order([G('sys', 9999, [], true), G('f', 1)]), [`f:${STARTER}`, `sys:${STARTER}`], 'fan before 系統 whatever the 人氣');
eq(order([G('bench', 9999, [{ kind: 'bat', pos: 'SS' }]), G('start', 1)]), [`start:${STARTER}`, `bench:${BENCH}`], '先發 before 板凳 whatever the 人氣');
eq(order([G('few', 500, [{ kind: 'bat', pos: 'C' }]), G('many', 100)]), [`few:${STARTER}`, `many:${STARTER}`], '人氣 before open seats');

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('guild_pop ok');
