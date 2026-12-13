import assert from 'node:assert/strict';
import { FRIENDLY_SLATE, dayCount, drawOrder, friendlySlate, opponentForGame } from '../league/friendly_slate.js';
const teams = [0, 1, 2, 3].map((id) => ({ kind: 'team', id }));
const guilds = ['g1', 'g2', 'g3', 'g42'].map((id) => ({ kind: 'guild', id }));
const pool = [...teams, ...guilds];
const a = { pool, day: '2026-12-02', guildId: 'g42', exclude: ['team:1'] };
assert.equal(FRIENDLY_SLATE, 3);
assert.deepEqual(friendlySlate(a), friendlySlate({ ...a, pool: [...pool].reverse() }), 'same day + guild = same slate, whatever the pool order');
assert.equal(friendlySlate(a).length, 3);
assert.equal(new Set(friendlySlate(a).map((o) => o.kind + o.id)).size, 3, 'three different opponents');
const seen = new Set();
for (let d = 1; d <= 30; d++) for (const guildId of ['g42', 'g1', 'x']) {
  const o = drawOrder({ ...a, guildId, day: `2026-11-${String(d).padStart(2, '0')}` });
  assert.ok(!o.some((x) => x.kind === 'guild' && x.id === guildId), 'never itself');
  if (guildId === 'g42') assert.ok(!o.some((x) => x.kind === 'team' && x.id === '1'), 'excluded base team never drawn');
  o.slice(0, 3).forEach((x) => seen.add(x.kind + x.id));
}
assert.ok(seen.size >= 6, 'draws vary over days and cover teams and guilds');
assert.notDeepEqual(friendlySlate(a), friendlySlate({ ...a, day: '2026-12-03' }), 'a new day draws a new slate');
for (let n = 1; n <= 3; n++) assert.deepEqual(opponentForGame(a, n), { ...friendlySlate(a)[n - 1], predicted: true });
const g4 = opponentForGame(a, 4);
assert.equal(g4.predicted, false, 'game 4+ has no prediction');
assert.deepEqual(g4, opponentForGame(a, 4), 'game 4 is seeded too');
assert.equal(opponentForGame({ ...a, pool: [] }, 1), null);
assert.equal(friendlySlate({ ...a, pool: teams.slice(0, 2), exclude: [] }).length, 2, 'small pool: fewer than 3');
assert.equal(dayCount('1970-01-02'), 1, 'dayCount: whole days since 1970-01-01');
console.log('friendly_slate ok');
