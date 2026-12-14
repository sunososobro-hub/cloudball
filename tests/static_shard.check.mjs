/* #1818 part 2: static.mjs CHECK_SHARD=k/n splits the child checks with no gap and no overlap, spreads the slowest ones,
 * and a bad spec exits 2. Runs static.mjs in its CHECK_LIST mode (prints the list, runs nothing).
 * Usage: node tests/static_shard.check.mjs */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const STATIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'replay/static.mjs');
const list = shard => {
  const env = { ...process.env, CHECK_LIST: '1' }; delete env.CHECK_SHARD; /* a shard job sets CHECK_SHARD for static.mjs: this run must not inherit it */
  if (shard) env.CHECK_SHARD = shard;
  const r = spawnSync(process.execPath, [STATIC], { env, encoding: 'utf8' });
  return { status: r.status, items: r.stdout.split('\n').filter(Boolean), err: r.stderr };
};
let bad = 0;
const ok = (cond, msg) => { if (!cond) { bad++; console.error('FAIL: ' + msg); } };
const all = list(null);
ok(all.status === 0 && all.items.length > 50, `unsharded list has ${all.items.length} checks`);
for (const n of [2, 3, 4, 5]) {
  const parts = Array.from({ length: n }, (_, i) => list(`${i + 1}/${n}`));
  const joined = parts.flatMap(p => p.items);
  ok(parts.every(p => p.status === 0), `n=${n}: every shard lists`);
  ok(joined.length === all.items.length && new Set(joined).size === joined.length, `n=${n}: no overlap, no gap (${joined.length} vs ${all.items.length})`);
  ok([...joined].sort().join() === [...all.items].sort().join(), `n=${n}: the shards together are the unsharded list`);
  const sizes = parts.map(p => p.items.length);
  ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `n=${n}: shard sizes differ by at most one (${sizes})`);
  const slow = ['pinchhit', 'pinchrun', 'eject_batter', 'defsub'].map(c => parts.findIndex(p => p.items.includes(`tests/${c}.check.mjs`)));
  if (n >= 4) ok(new Set(slow).size === 4, `n=${n}: the four slowest checks are in four different shards (${slow})`);
}
for (const spec of ['0/4', '5/4', 'x', '1/0', '2/']) ok(list(spec).status === 2, `bad CHECK_SHARD "${spec}" exits 2`);
if (bad) { console.error(`FAILED: ${bad} problem(s)`); process.exit(1); }
console.log('OK: CHECK_SHARD splits the child checks with no gap, no overlap, slow ones spread');
