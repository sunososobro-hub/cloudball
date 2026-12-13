/* NPC leave rule wired into the guild night run (#917 part 7): league/npc_leave.js marksFrom / stayingMembers, the `marks` of the
 * night file (league/guild_night.js) and readNights / withoutLeavers of league/tools/guild_night.mjs. Fails when
 *   - a planned night file does not carry every locked guild's mark, or an unplanned one carries `marks` (old bytes must stay);
 *   - a missing night is not 'off', or another season's night file is read back;
 *   - a dormant guild of NPC members loses anyone before LEAVE_AFTER_WINDOWS windows, more than one a window, not strongest first,
 *     or a fan member; a guild that plays every night loses anyone;
 *   - the lock of the next night still holds a leaver; same files = different bytes.
 * Usage: node tests/npc_leave_run.check.mjs */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as L from '../league/npc_leave.js';
import { guildNight, lockFile } from '../league/guild_night.js';
import { nightPlan } from '../league/guild_schedule.js';
import { readNights, withoutLeavers } from '../league/tools/guild_night.mjs';

const problems = [], bad = m => problems.push(m);
const W = L.WINDOW_NIGHTS;

/* a guild night with a fake `play` (score from the seed, never tied): only the files' shape matters here */
const play = seed => ({ score: [seed % 5, 5 + (seed % 3)], players: [{}, {}], pitchers: [{}, {}] });
const rosterOf = g => g;
const npc = (name, ovr) => ({ leader: false, coach: false, player: { name, kind: 'bat', ovr, pos: 'LF', npc: true, joined: 0 } });
const fan = { leader: true, coach: false, player: { name: 'Fan', kind: 'bat', ovr: 99, pos: 'C' } };
const g = (id, members, extra = {}) => ({ id, name: id, base: 'TPE', settings: null, members, ...extra });
const nine = ['Ai', 'Bo', 'Cy', 'Di', 'Ed', 'Fu', 'Gu', 'Ho', 'Iv'].map((n, i) => npc(n, [95, 90, 90, 84, 80, 72, 66, 60, 40][i]));
const exp = { guilds: [g('aaaaaaaaaaa1', [fan, ...nine]), g('aaaaaaaaaaa2', nine.map(m => structuredClone(m))), g('aaaaaaaaaaa3', []), g('aaaaaaaaaaa4', [])] };

/* 1. the night file carries marks only with a plan */
const guilds = [{ id: 'aaaaaaaaaaa1', power: 1, idleDays: 30 }, { id: 'aaaaaaaaaaa2', power: 3 }, { id: 'aaaaaaaaaaa3', power: 2 }, { id: 'aaaaaaaaaaa4', power: 1, rest: true }];
const planOf = night => nightPlan({ guilds, night });
const nightOf = (night, plan) => JSON.parse(Object.entries(guildNight({ exp, date: `2026-12-${String(night + 1).padStart(2, '0')}`, commit: 'abc1234', season: 1, night, plan, play, rosterOf }))
  .find(([p]) => /night-/.test(p))[1]);
const n0 = nightOf(0, planOf(0));
if (!n0.marks) bad('a planned night file has no marks');
else {
  const want = { aaaaaaaaaaa1: 'dormant', aaaaaaaaaaa2: 'play', aaaaaaaaaaa3: 'play', aaaaaaaaaaa4: 'rest' };
  if (JSON.stringify(n0.marks) !== JSON.stringify(want)) bad(`night marks = ${JSON.stringify(n0.marks)}`);
}
if ('marks' in nightOf(0, undefined)) bad('an unplanned night file carries marks (old bytes changed)');

/* 2. marksFrom: missing nights are 'off', other guilds ignored */
const mf = L.marksFrom([{ night: 2, marks: { x: 'play' } }, { night: 0, marks: { x: 'rest', y: 'play' } }], 'x', 4);
if (mf.join() !== 'rest,off,play,off') bad(`marksFrom = ${mf}`);

/* 3. 3 windows of nights on disk (plus a night of another season), read back through readNights */
const dir = mkdtempSync(path.join(tmpdir(), 'npcrun-')), gd = path.join(dir, 'guilds');
mkdirSync(gd, { recursive: true });
const NIGHTS = 3 * W, files = [];
for (let n = 0; n < NIGHTS; n++) files.push(nightOf(n, planOf(n)));
files.forEach((f, n) => writeFileSync(path.join(gd, `night-2026-12-${String(n + 1).padStart(2, '0')}.json`), JSON.stringify(f) + '\n'));
writeFileSync(path.join(gd, 'night-2026-11-01.json'), JSON.stringify({ season: 0, night: 0, marks: { aaaaaaaaaaa2: 'dormant' } }) + '\n');
const nights = readNights(dir, 1);
rmSync(dir, { recursive: true, force: true });
if (nights.length !== NIGHTS || nights.some((f, i) => f.night !== i || f.season !== 1)) bad(`readNights read ${nights.length} nights, not the ${NIGHTS} of season 1 in order`);

const names = (e, id) => e.guilds.find(x => x.id === id).members.map(m => m.player.name);
const at = n => withoutLeavers(exp, nights, n);
const before = names(at(2 * W - 1), 'aaaaaaaaaaa1'), w2 = names(at(2 * W), 'aaaaaaaaaaa1'), w3 = names(at(3 * W), 'aaaaaaaaaaa1');
if (before.length !== 10) bad(`the dormant guild lost a member before ${L.LEAVE_AFTER_WINDOWS} windows: ${before}`);
if (w2.includes('Ai') || w2.length !== 9) bad(`after 2 dormant windows only the strongest (Ai) leaves: ${w2}`);
if (w3.includes('Bo') || !w3.includes('Cy') || w3.length !== 8) bad(`after 3 dormant windows Bo leaves next (tie with Cy by name): ${w3}`);
if (!w3.includes('Fan')) bad('a fan member left');
if (names(at(3 * W), 'aaaaaaaaaaa2').length !== 9) bad('a guild that plays every offered night lost an NPC');

/* 4. the lock of the next night holds no leaver; same files = same bytes */
const lock = lockFile({ exp: at(3 * W), date: '2026-12-22', commit: 'abc1234' }).text;
if (/"Ai"|"Bo"/.test(lock.split('aaaaaaaaaaa2')[0])) bad('the lock still holds a leaver of the dormant guild');
if (lock !== lockFile({ exp: withoutLeavers(structuredClone(exp), structuredClone(nights).reverse(), 3 * W), date: '2026-12-22', commit: 'abc1234' }).text) bad('same files gave different lock bytes');

if (problems.length) { console.error('npc_leave_run check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`npc_leave_run check OK (${NIGHTS} nights, dormant guild ${before.length} -> ${w2.length} -> ${w3.length} members)`);
