/* Lent seats of a guild with empty seats (#1001 part 1, league/guild_lend.js). Fixed fixtures, no network. Fails when
 *   - a guild with 0, 3 or 9 members is not filled to LEND_BAT_SEATS batters and LEND_PIT_SEATS pitchers (a real member takes a seat of his kind);
 *   - one player is lent twice, a real member (by id or name) is lent, or two guilds share a player;
 *   - the same input gives other bytes, or another seed gives the same pick everywhere;
 *   - a pool too small gives ok:true, or does not report the numbers (need / have per kind), or invents a player;
 *   - bad rows are lent; the module imports anything or uses Math.random, Date or the network.
 * Usage: node tests/guild_lend.check.mjs */
import { readFileSync } from 'node:fs';
import { lendSeats, LEND_BAT_SEATS, LEND_PIT_SEATS } from '../league/guild_lend.js';

const bad = [], eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${m}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const pool = [...Array.from({ length: 60 }, (_, i) => ({ id: `b${i}`, name: `打者${i}`, kind: 'bat', ovr: 40 + i, pos: 'SS' })), ...Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, name: `投手${i}`, kind: 'pit', ovr: 40 + i, pos: 'SP' }))];
const mem = (kind, n, name) => ({ player: { id: `m${name}${n}`, name: `${name}${n}`, kind } });
const guilds = [
  { id: 'c', members: [] },
  { id: 'a', members: [mem('bat', 0, 'x'), mem('bat', 1, 'x'), mem('pit', 0, 'x')] },
  { id: 'b', members: [...Array.from({ length: 9 }, (_, i) => mem('bat', i, 'y'))] },
];
const r = lendSeats({ guilds, pool, seed: 's1' }), count = (g, k) => r.lent[g].filter(p => p.kind === k).length;
eq([count('c', 'bat'), count('c', 'pit')], [LEND_BAT_SEATS, LEND_PIT_SEATS], 'a guild with 0 members is filled');
eq([count('a', 'bat'), count('a', 'pit')], [LEND_BAT_SEATS - 2, LEND_PIT_SEATS - 1], 'a guild with 3 members is filled around them');
eq([count('b', 'bat'), count('b', 'pit')], [0, LEND_PIT_SEATS], 'a guild with 9 batters needs only pitchers');
eq(r.ok, true, 'big pool is ok'); eq(r.need, { bat: 9 + 7 + 0, pit: 5 + 4 + 5 }, 'need counted');
const all = Object.values(r.lent).flat().map(p => p.id);
eq(new Set(all).size, all.length, 'nobody lent twice (no player on both sides of a game)');
const g2 = lendSeats({ guilds: [{ id: 'c', members: [{ player: { id: 'b0', name: '別名', kind: 'bat' } }, { player: { name: '打者1', kind: 'bat' } }] }], pool, seed: 's1' });
if (g2.lent.c.some(p => p.id === 'b0' || p.name === '打者1')) bad.push('a real member (by id or name) was lent');
eq(JSON.stringify(lendSeats({ guilds, pool, seed: 's1' })), JSON.stringify(r), 'same input, same bytes');
eq(JSON.stringify(lendSeats({ guilds: guilds.slice().reverse(), pool: pool.slice().reverse(), seed: 's1' }).lent), JSON.stringify(r.lent), 'input order does not matter');
if (JSON.stringify(lendSeats({ guilds, pool, seed: 's2' }).lent) === JSON.stringify(r.lent)) bad.push('another seed gives the same pick');
const small = lendSeats({ guilds, pool: pool.filter(p => p.kind === 'pit' || p.id < 'b2'), seed: 's1' });
eq(small.ok, false, 'a pool too small is not ok'); eq(small.have.bat < small.need.bat, true, 'numbers show the shortage');
eq(Object.values(small.lent).flat().length <= small.have.bat + small.have.pit, true, 'nothing invented');
eq(lendSeats({ guilds: [{ id: 'z', members: [] }], pool: [null, { id: 1 }, { id: 2, name: 'n', kind: 'xx' }, { name: 'no id', kind: 'bat' }, 'x'], seed: 's' }).lent.z, [], 'bad rows are never lent');
eq(lendSeats({}).ok, true, 'no guilds, nothing needed');

const mod = readFileSync(new URL('../league/guild_lend.js', import.meta.url), 'utf8');
if (/^\s*import\s/m.test(mod) || /Math\.random|Date\.|fetch\(|document\./.test(mod.replace(/\/\*[\s\S]*?\*\//g, ''))) bad.push('league/guild_lend.js must be pure');
if (bad.length) { console.error(`guild_lend: ${bad.length} problem(s)\n  ` + bad.join('\n  ')); process.exit(1); }
console.log('guild_lend: ok');
