import assert from 'node:assert/strict';
import { pickOpponent, dayCount } from '../league/practice_opponent.js';
const args = { teamCount: 4, base: 1, day: '2026-12-01', guildId: 'g42' };
assert.equal(dayCount('1970-01-02'), 1);
assert.equal(pickOpponent(args), pickOpponent({ ...args }), 'same day + guild = same opponent');
const seen = new Set();
for (let d = 1; d <= 60; d++) for (const guildId of ['a', 'b', 'c', 'd', 'e']) {
  const o = pickOpponent({ ...args, day: `2026-${d <= 30 ? '11' : '12'}-${String(d <= 30 ? d : d - 30).padStart(2, '0')}`, guildId });
  assert.ok(o >= 0 && o < 4 && o !== 1, 'never the own base');
  seen.add(o);
}
assert.deepEqual([...seen].sort(), [0, 2, 3], 'every other team gets drawn over time');
assert.ok(pickOpponent({ teamCount: 4, base: -1, day: '2026-12-01', guildId: 'x' }) >= 0, 'no base team: any team');
assert.equal(pickOpponent({ teamCount: 1, base: 0, day: '2026-12-01', guildId: 'x' }), -1);
console.log('practice_opponent ok');
