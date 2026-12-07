/* The two runs of a live guild night (#917 part 5, comment A): league/tools/guild_night.mjs --round [--beacon] with the real engine.
 * Fails when
 *   - the before-kickoff run (--round, no --beacon) writes anything but the lock, calls the engine, or a file it writes holds a seed, a score,
 *     a box line, a member line or a beacon of that night;
 *   - the before-kickoff lock is not the lock the after-kickoff run uses, or changes with the beacon;
 *   - the after-kickoff run does not write the night, standings and lines, or its seeds are not from the beacon (two beacons, same games);
 *   - the after-kickoff run accepts a lock already published that differs from its own (lineups changed after they went public);
 *   - --beacon without --round is accepted;
 *   - the CLI writes into --out other than as above (it runs twice into a temp dir).
 * Usage: node tests/guild_kickoff_tool.check.mjs */
import { readFileSync, mkdtempSync, writeFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nightFiles, makePlay } from '../league/tools/guild_night.mjs';
import { GUILD_DIR } from '../league/guild_night.js';
import { roundAt } from '../league/kickoff_seed.js';

const problems = [], bad = m => problems.push(m);
const players = JSON.parse(readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'));
const mem = (name, kind, ovr, pos, leader = false) => ({ leader, coach: leader, player: { name, kind, ovr, pos } });
const exp = { guilds: [
  { id: 'kaaaaaaaaaaa', name: '甲會', base: 'owls', settings: null, members: [mem('開球甲', 'bat', 88, 'SS', true), mem('開球乙', 'pit', 80, 'SP')] },
  { id: 'kbbbbbbbbbbb', name: '乙會', base: 'owls', settings: null, members: [mem('開球丙', 'bat', 75, 'CF', true)] }] };
const date = '2026-12-06', commit = 'abc1234', round = roundAt(Date.UTC(2026, 11, 6, 12) / 1000);
const b1 = 'c'.repeat(64), b2 = 'fedcba9876543210'.repeat(4);
const lockPath = `${GUILD_DIR}/lock-${date}.json`;
const { play, rosterOf } = makePlay(players);
let calls = 0;
const counted = (...a) => { calls++; return play(...a); };
const base = { exp, date, commit, season: 1, night: 0, prev: {}, play: counted, rosterOf };

/* the words a leak would carry: any seed / score / box key, a member's line key, the beacon */
const leaks = (text, beacon) => ['"seed"', '"score"', '"lines"', '"games"', '"beacon"', '"lockHash"', 'kaaaaaaaaaaa:', 'kbbbbbbbbbbb:', beacon].filter(w => text.includes(w));

const pre = nightFiles({ ...base, round });
if (Object.keys(pre).join() !== lockPath) bad(`before kickoff wrote ${Object.keys(pre).join()} (only the lock)`);
if (calls !== 0) bad(`before kickoff played ${calls} games`);
for (const [p, t] of Object.entries(pre)) for (const b of [b1, b2]) { const w = leaks(t, b); if (w.length) bad(`${p} before kickoff holds ${w.join(', ')}`); }
if (JSON.parse(pre[lockPath]).round !== round) bad('the lock does not carry the kickoff round');

const post1 = nightFiles({ ...base, round, beacon: b1, published: pre[lockPath] });
const post2 = nightFiles({ ...base, round, beacon: b2, published: pre[lockPath] });
if (calls === 0) bad('after kickoff played no game');
for (const k of [`${GUILD_DIR}/night-${date}.json`, `${GUILD_DIR}/standings.json`]) if (!post1[k]) bad(`after kickoff did not write ${k}`);
if (!Object.keys(post1).some(k => k.startsWith(`${GUILD_DIR}/lines/1/`))) bad('after kickoff wrote no line shard');
if (post1[lockPath] !== pre[lockPath] || post2[lockPath] !== pre[lockPath]) bad('the lock after kickoff is not the one published before (or changes with the beacon)');
const seeds = f => JSON.parse(f[`${GUILD_DIR}/night-${date}.json`]).games.map(g => g.seed).join();
if (seeds(post1) === seeds(post2)) bad('two beacons gave the same seeds');

let threw = false;
try { nightFiles({ ...base, round, beacon: b1, published: pre[lockPath].replace('開球甲', '開球丁') }); } catch (e) { threw = /differs from the lock published/.test(e.message); }
if (!threw) bad('a changed published lock was accepted');
threw = false;
try { nightFiles({ ...base, beacon: b1 }); } catch (e) { threw = /needs --round/.test(e.message); }
if (!threw) bad('--beacon without --round was accepted');

/* the CLI, twice into a temp dir */
const tmp = mkdtempSync(path.join(tmpdir(), 'kickoff-')), ex = path.join(tmp, 'export.json'), out = path.join(tmp, 'site');
writeFileSync(ex, JSON.stringify(exp));
const tool = fileURLToPath(new URL('../league/tools/guild_night.mjs', import.meta.url));
const run = extra => spawnSync(process.execPath, [tool, '--export', ex, '--date', date, '--season', '1', '--night', '0', '--commit', commit, '--out', out, '--round', String(round), ...extra, '--write'], { encoding: 'utf8' });
const list = d => { try { return readdirSync(d).flatMap(f => (statSync(path.join(d, f)).isDirectory() ? list(path.join(d, f)).map(x => `${f}/${x}`) : [f])); } catch (e) { return []; } };
let r = run([]);
if (r.status !== 0) bad(`CLI before kickoff failed: ${r.stderr.trim()}`);
const written = list(out);
if (written.join() !== `guilds/lock-${date}.json`) bad(`CLI before kickoff wrote ${written.join() || 'nothing'}`);
for (const f of written) { const w = leaks(readFileSync(path.join(out, f), 'utf8'), b1); if (w.length) bad(`CLI ${f} before kickoff holds ${w.join(', ')}`); }
r = run(['--beacon', b1]);
if (r.status !== 0) bad(`CLI after kickoff failed: ${r.stderr.trim()}`);
if (!list(out).includes(`guilds/night-${date}.json`)) bad('CLI after kickoff wrote no night file');
writeFileSync(path.join(out, `guilds/lock-${date}.json`), pre[lockPath].replace('開球甲', '開球丁'));
r = run(['--beacon', b1]);
if (r.status === 0) bad('CLI after kickoff accepted a changed published lock');
rmSync(tmp, { recursive: true, force: true });

if (problems.length) { console.error(`guild kickoff tool: ${problems.length} problem(s)`); for (const p of problems) console.error(`  - ${p}`); process.exit(1); }
console.log(`guild kickoff tool: ok (lock alone before kickoff, ${Object.keys(post1).length} files after, round ${round})`);
