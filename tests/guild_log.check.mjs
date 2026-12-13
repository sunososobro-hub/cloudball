/* #1377 B4: the guild member log. Fake D1 over node:sqlite (the same one tests/guild.check.mjs builds); the pure text in league/guild_log.js. */
import assert from 'node:assert/strict';
import { logLines, logDate } from '../league/guild_log.js';
import * as guild from '../functions/lib/guild.js';

assert.equal(logDate(Date.UTC(2026, 11, 3, 17, 0)), '12/04');   /* UTC+8 day */
assert.deepEqual(logLines([{ at: Date.UTC(2026, 11, 3, 1), kind: 'join', name: '小明' }, { at: Date.UTC(2026, 11, 3, 1), kind: 'gone', name: null }, { at: 1, kind: 'bogus', name: 'x' }, null]),
  ['12/03　小明　加入', '12/03　系統球員　離開（被球迷領走）']);
assert.deepEqual(logLines(undefined), []);
assert.equal(guild.LOG_SHOW <= guild.LOG_KEEP, true);
assert.deepEqual(guild.LOG_KINDS.slice().sort(), ['gone', 'join', 'leave', 'remove', 'sign']);
console.log('guild_log ok');
