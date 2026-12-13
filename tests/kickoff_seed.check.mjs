/* Guild-night seeds unknown before kickoff (#917 part 3): league/kickoff_seed.js + the beacon path of league/guild_night.js.
 * Fails when
 *   - sha256Hex differs from node:crypto on ASCII, Chinese and block-edge lengths (55, 56, 63, 64, 65 bytes);
 *   - roundAt / timeOf do not invert, or a kickoff time lands on a round published before it;
 *   - the lock (the only file public before kickoff) changes with the beacon, or holds the beacon, a seed, a score or a box line;
 *   - splitPublish lets a night, standings or lines file out before kickoff;
 *   - two beacons give the same seeds, or the same beacon + lock gives different bytes (rule 11);
 *   - the night file does not carry round, beacon and the lock hash so anyone can redo the seed from public files;
 *   - a seed in the night file is not kickoffSeed(beacon, lockHash, commit, home, away, replays);
 *   - without a beacon the output is not the old public-seed output byte for byte.
 * Usage: node tests/kickoff_seed.check.mjs */
import { createHash } from 'node:crypto';
import * as K from '../league/kickoff_seed.js';
import * as G from '../league/guild_night.js';

const problems = [], bad = m => problems.push(m);

for (const t of ['', 'abc', '工會戰 同步播出', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(63), 'x'.repeat(64), 'x'.repeat(65), '球'.repeat(40)]) {
  const want = createHash('sha256').update(t, 'utf8').digest('hex');
  if (K.sha256Hex(t) !== want) bad(`sha256Hex(${JSON.stringify(t.slice(0, 12))}… ${t.length}) = ${K.sha256Hex(t)}, want ${want}`);
}

for (const t of [K.DRAND_GENESIS + 1, 1796000000, 1796000001, 1796000002, 1796000003]) {
  const r = K.roundAt(t);
  if (K.timeOf(r) < t) bad(`roundAt(${t}) = ${r} is published at ${K.timeOf(r)}, before the kickoff`);
  if (K.timeOf(r) - t >= K.DRAND_PERIOD) bad(`roundAt(${t}) = ${r} is more than one period late`);
  if (K.roundAt(K.timeOf(r)) !== r) bad(`roundAt(timeOf(${r})) is not ${r}`);
}

const guild = id => ({ id, name: `隊${id}`, base: 'x', settings: null,
  members: Array.from({ length: 3 }, (_, i) => ({ leader: i === 0, coach: i === 0, player: { name: `${id}-p${i}`, kind: 'bat', ovr: 60 + i, pos: 'C' } })) });
const exp = { guilds: ['a', 'b', 'c', 'd', 'e'].map(guild) };
const play = (seed, { teams }) => {
  const a = seed % 9, h = (seed >>> 5) % 9;
  return { score: [a, h === a ? h + 1 : h], players: teams.map(t => Object.fromEntries(t.members.map((m, i) => [m.player.name, { pa: 4, ab: 4, h: (seed >>> i) % 3, d: 0, t: 0, hr: 0, bb: 0, hbp: 0, sf: 0 }]))) };
};
const base = { exp, date: '2026-12-05', commit: 'abc1234', season: 1, night: 3, play, rosterOf: g => g };
const round = K.roundAt(Date.UTC(2026, 11, 5, 12) / 1000);
const b1 = 'a'.repeat(64), b2 = '0123456789abcdef'.repeat(4);
const f1 = G.guildNight({ ...base, beacon: b1, round }), f1b = G.guildNight({ ...base, beacon: b1, round }), f2 = G.guildNight({ ...base, beacon: b2, round });

if (Object.keys(f1).some(k => f1[k] !== f1b[k])) bad('same beacon + lock gave different bytes');
const s1 = G.splitPublish(f1), s2 = G.splitPublish(f2);
const lockPath = `${G.GUILD_DIR}/lock-2026-12-05.json`;
if (Object.keys(s1.before).join() !== lockPath) bad(`before kickoff: ${Object.keys(s1.before).join()} (only the lock may go out)`);
if (s1.before[lockPath] !== s2.before[lockPath]) bad('the lock changes with the beacon: it would hint at the result');
const pre = G.lockFile({ exp, date: base.date, commit: base.commit, round });
if (pre.path !== lockPath || pre.text !== s1.before[lockPath]) bad('lockFile (written before the games) is not the lock guildNight uses');
const night = JSON.parse(f1[`${G.GUILD_DIR}/night-2026-12-05.json`]), night2 = JSON.parse(f2[`${G.GUILD_DIR}/night-2026-12-05.json`]);
const preText = Object.values(s1.before).join('\n');
if (preText.includes(b1)) bad('the beacon is in a file published before kickoff');
if (/"(seed|score|lines|replays|pa|ab)"/.test(preText)) bad('a seed, score or box line key is in a file published before kickoff');
for (const g of night.games) if (new RegExp(`\\b${g.seed}\\b`).test(preText)) bad(`seed ${g.seed} of ${g.away} v ${g.home} is in the lock`);
if (JSON.parse(pre.text).round !== round) bad('the lock does not name the kickoff round');
if (night.round !== round || night.beacon !== b1 || night.lockHash !== K.lockHash(pre.text)) bad('the night file does not carry round, beacon and lock hash');
for (const g of night.games) {
  const want = K.kickoffSeed({ beacon: b1, lockHash: K.lockHash(pre.text), commit: base.commit, home: g.home, away: g.away, replay: g.replays });
  if (g.seed !== want) bad(`${g.away} v ${g.home}: seed ${g.seed}, kickoffSeed gives ${want}`);
}
if (night.games.length < 2) bad(`only ${night.games.length} games on the test night`);
if (night.games.every((g, i) => g.seed === night2.games[i].seed)) bad('two beacons gave the same seeds');

const oldSeed = (h, a) => { let x = 0x811c9dc5; for (const c of `2026-12-05|${h}|${a}`) { x ^= c.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; } return x >>> 0; };
const f0 = G.guildNight(base), n0 = JSON.parse(f0[`${G.GUILD_DIR}/night-2026-12-05.json`]);
if ('round' in JSON.parse(f0[lockPath]) || 'beacon' in n0) bad('without a beacon the files gained round / beacon keys');
for (const g of n0.games) if (g.seed !== (oldSeed(g.home, g.away) + g.replays * 7919) >>> 0) bad(`without a beacon ${g.away} v ${g.home} lost the old seed`);
for (const [args, why] of [[{ beacon: 'xyz', round }, 'bad beacon'], [{ beacon: b1 }, 'beacon without round']]) {
  let threw = false; try { G.guildNight({ ...base, ...args }); } catch (e) { threw = true; }
  if (!threw) bad(`guildNight accepted a ${why}`);
}

if (problems.length) { console.error(`kickoff_seed: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log(`kickoff_seed: ok (sha256 = node:crypto; lock public before kickoff holds no seed/score/line; ${night.games.length} games seeded from beacon + lock hash)`);
