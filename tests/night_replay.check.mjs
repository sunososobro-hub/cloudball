/* Browser replay of a guild night from the public lock + the beacon (#979 part 2): league/night_replay.js with the real engine (the tool's
 * makePlay) and a fake drand relay (no network).
 * Fails when
 *   - relays that answer: the replay from the before-kickoff lock + beacon does not give the night file's seeds, replays and scores, byte for byte;
 *   - two replays of the same lock + beacon differ (rule 11), or a replay without `night` (pairs only) differs from the night file;
 *   - no relay answers / the relays disagree / the round is not out yet: the state is not 'delayed' with the 延播 label, or any game is played;
 *   - a night file that does not follow from this lock + beacon (other beacon, edited score, other lock bytes) is not 'mismatch';
 *   - a lock without a kickoff round, or a pair not in the lock, is accepted;
 *   - #979 part 4: a lock made with a plan does not carry the plan's pairs, or the replay from that lock alone (no night file, no pairs argument)
 *     differs from the night file; a lock made without a plan gets a `pairs` key (old bytes change); a night file with other pairings than the
 *     lock's is not 'mismatch'.
 * Usage: node tests/night_replay.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { nightFiles, makePlay } from '../league/tools/guild_night.mjs';
import { GUILD_DIR } from '../league/guild_night.js';
import { roundAt, timeOf, DRAND_CHAIN } from '../league/kickoff_seed.js';
import { DELAYED_LABEL } from '../league/beacon.js';
import { replayNight, replayFromLock } from '../league/night_replay.js';

const problems = [], bad = m => problems.push(m);
const players = JSON.parse(readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'));
const mem = (name, kind, ovr, pos, leader = false) => ({ leader, coach: leader, player: { name, kind, ovr, pos } });
const exp = { guilds: [
  { id: 'raaaaaaaaaaa', name: '重播甲', base: 'owls', settings: null, members: [mem('重播一', 'bat', 88, 'SS', true), mem('重播二', 'pit', 80, 'SP')] },
  { id: 'rbbbbbbbbbbb', name: '重播乙', base: 'owls', settings: null, members: [mem('重播三', 'bat', 75, 'CF', true)] },
  { id: 'rccccccccccc', name: '重播丙', base: 'macaques', settings: null, members: [mem('重播四', 'bat', 70, 'C', true)] },
  { id: 'rddddddddddd', name: '重播丁', base: 'muntjacs', settings: null, members: [mem('重播六', 'pit', 77, 'RP', true)] }] };
const date = '2026-12-07', commit = 'def5678', round = roundAt(Date.UTC(2026, 11, 7, 12) / 1000), after = timeOf(round) + 1;
const b1 = '5a'.repeat(32), b2 = '0f1e2d3c4b5a6978'.repeat(4);
const lockPath = `${GUILD_DIR}/lock-${date}.json`, nightPath = `${GUILD_DIR}/night-${date}.json`;
const tool = makePlay(players);
const base = { exp, date, commit, season: 1, night: 0, prev: {}, play: tool.play, rosterOf: tool.rosterOf };
const lockText = nightFiles({ ...base, round })[lockPath];
const night = JSON.parse(nightFiles({ ...base, round, beacon: b1, published: lockText })[nightPath]);
if (night.games.length < 2) bad(`the fixture night has ${night.games.length} games (want 2)`);

/* the browser side: its own engine wrapper, counted */
const page = makePlay(players);
let calls = 0;
const play = (...a) => { calls++; return page.play(...a); };
const rosterOf = page.rosterOf;
const relays = ['https://r1.test', 'https://r2.test', 'https://r3.test'];
const fakeFetch = per => async url => {
  const i = relays.findIndex(b => url.startsWith(b + '/'));
  if (!url.endsWith(`/${DRAND_CHAIN}/public/${round}`)) throw new Error('wrong url ' + url);
  if (per[i] === 'down') throw new Error('ECONNREFUSED');
  return { ok: true, json: async () => ({ round, randomness: per[i] }) };
};
const pick = g => ({ home: g.home, away: g.away, seed: g.seed, replays: g.replays, score: g.score });
const run = (per, extra = {}) => replayFromLock({ lockText, night, fetch: fakeFetch(per), nowSec: after, relays, timeoutMs: 50, play, rosterOf, ...extra });

{ const r = await run([b1, b1, 'down']);
  if (r.state !== 'ok') bad(`relays answer: state ${r.state} (${r.reason})`);
  else if (JSON.stringify(r.games.map(pick)) !== JSON.stringify(night.games.map(pick))) bad('replay from lock + beacon differs from the night file');
  else if (r.games.some(g => g.ok !== true)) bad('a matching game is not marked ok');
  const again = await run([b1, b1, b1]);
  if (JSON.stringify(again.games.map(g => [pick(g), g.r])) !== JSON.stringify(r.games.map(g => [pick(g), g.r]))) bad('same lock + beacon gave two different replays');
  const bare = replayNight({ lockText, beacon: b1, pairs: night.games.map(g => ({ home: g.home, away: g.away })), play, rosterOf });
  if (bare.state !== 'ok' || JSON.stringify(bare.games.map(pick)) !== JSON.stringify(night.games.map(pick))) bad('replay from pairs (no night file yet) differs from the night file'); }

for (const [what, per, nowSec] of [['none answers', ['down', 'down', 'down'], after], ['relays disagree', [b1, b2, b1], after], ['not out yet', [b1, b1, b1], timeOf(round) - 5]]) {
  calls = 0;
  const r = await run(per, { nowSec });
  if (r.state !== 'delayed' || r.label !== DELAYED_LABEL || r.games.length) bad(`${what}: ${JSON.stringify({ state: r.state, label: r.label, n: r.games.length })}`);
  if (calls) bad(`${what}: played ${calls} games while 延播`);
}

{ const r = await run([b2, b2, b2]); if (r.state !== 'mismatch') bad(`another beacon than the night file's: ${r.state}`); }
{ const edited = { ...night, games: night.games.map((g, i) => (i ? g : { ...g, score: [g.score[0] + 1, g.score[1]] })) };
  const r = replayNight({ lockText, beacon: b1, night: edited, play, rosterOf });
  if (r.state !== 'mismatch' || r.games[0].ok !== false) bad(`an edited score: ${r.state}`); }
{ const other = lockText.replace('重播一', '重播五');
  const r = replayNight({ lockText: other, beacon: b1, night, play, rosterOf });
  if (r.state !== 'mismatch' || !/lockHash/.test(r.reason)) bad(`other lock bytes: ${r.state} ${r.reason}`); }

/* #979 part 4: the pairings ride in the lock (made with a plan), so the browser replays before the night file exists */
{ const ids = exp.guilds.map(x => x.id), g = (home, away) => ({ home, away });
  const plan = { divisions: [{ ids, games: [g(ids[1], ids[0]), g(ids[3], ids[2])] }] };
  const pbase = { ...base, plan }, pLockText = nightFiles({ ...pbase, round })[lockPath];
  const pNight = JSON.parse(nightFiles({ ...pbase, round, beacon: b1, published: pLockText })[nightPath]);
  const pLock = JSON.parse(pLockText);
  if (JSON.stringify(pLock.pairs) !== JSON.stringify(plan.divisions[0].games)) bad(`the lock's pairs are ${JSON.stringify(pLock.pairs)}, not the plan's games`);
  if (JSON.parse(lockText).pairs !== undefined) bad('a lock made without a plan carries `pairs` (an old lock must stay byte for byte)');
  if (/seed|score|beacon/.test(JSON.stringify(pLock))) bad('the lock with pairs names a seed, score or beacon');
  const alone = await replayFromLock({ lockText: pLockText, fetch: fakeFetch([b1, b1, 'down']), nowSec: after, relays, timeoutMs: 50, play, rosterOf });
  if (alone.state !== 'ok' || JSON.stringify(alone.games.map(pick)) !== JSON.stringify(pNight.games.map(pick))) bad(`replay from the lock alone differs from the night file (${alone.state})`);
  const checked = replayNight({ lockText: pLockText, beacon: b1, night: pNight, play, rosterOf });
  if (checked.state !== 'ok') bad(`lock pairs + night file: ${checked.state} ${checked.reason}`);
  const swapped = { ...pNight, games: pNight.games.slice().reverse() };
  const r = replayNight({ lockText: pLockText, beacon: b1, night: swapped, play, rosterOf });
  if (r.state !== 'mismatch' || !/pairings/.test(r.reason)) bad(`a night file with other pairings than the lock: ${r.state} ${r.reason}`);
  calls = 0;
  const gone = await replayFromLock({ lockText: pLockText, fetch: fakeFetch(['down', 'down', 'down']), nowSec: after, relays, timeoutMs: 50, play, rosterOf });
  if (gone.state !== 'delayed' || calls) bad('the lock with pairs played games while 延播'); }

const throws = (f, re, what) => { try { f(); bad(`${what} was accepted`); } catch (e) { if (!re.test(e.message)) bad(`${what}: ${e.message}`); } };
const oldLock = nightFiles({ ...base })[lockPath];
throws(() => replayNight({ lockText: oldLock, beacon: b1, night, play, rosterOf }), /no kickoff round/, 'a lock without a round');
throws(() => replayNight({ lockText, beacon: b1, pairs: [{ home: 'rzzzzzzzzzzz', away: 'raaaaaaaaaaa' }], play, rosterOf }), /not in the lock/, 'a pair not in the lock');


/* #1308 part 1: a plan with a computer game: the lock carries the `vs: 'npc'` pair, the browser replay from the lock alone gives the night file's
 * games byte for byte (rule 11), the computer side has no lines and the standings skip it */
{ const plan = { divisions: [{ ids: ['raaaaaaaaaaa', 'rbbbbbbbbbbb', 'rccccccccccc'], kind: 'round', games: [{ home: 'raaaaaaaaaaa', away: 'rbbbbbbbbbbb' }], byes: ['rccccccccccc'] }],
    npcGames: [{ guild: 'rccccccccccc', team: 'owls' }], rest: [], dormant: ['rddddddddddd'] };
  const pb = { ...base, plan };
  const lt = nightFiles({ ...pb, round })[lockPath], lp = JSON.parse(lt).pairs;
  if (!lp || lp.length !== 2 || lp[1].away !== 'cpu:owls' || lp[1].vs !== 'npc' || 'vs' in lp[0]) bad(`#1308: lock pairs ${JSON.stringify(lp)}`);
  const f1 = nightFiles({ ...pb, round, beacon: b1, published: lt }), f2 = nightFiles({ ...pb, round, beacon: b1, published: lt });
  if (JSON.stringify(f1) !== JSON.stringify(f2)) bad('#1308: the same export + beacon gave other bytes');
  const nf = JSON.parse(f1[nightPath]), st = JSON.parse(f1[`${GUILD_DIR}/standings.json`]);
  const cg = nf.games.find(g => g.vs === 'npc');
  if (!cg || cg.home !== 'rccccccccccc' || Object.keys(cg.lines).some(k => k.startsWith('cpu:')) || !Object.keys(cg.lines).length) bad('#1308: the computer game is missing, or its lines are wrong');
  if (st.teams['cpu:owls'] || st.teams.rccccccccccc.w + st.teams.rccccccccccc.l !== 0 || st.teams.raaaaaaaaaaa.w + st.teams.raaaaaaaaaaa.l !== 1) bad('#1308: the standings counted the computer game');
  if (nf.marks.rccccccccccc !== 'play') bad(`#1308: a guild that played the computer is marked ${nf.marks.rccccccccccc}`);
  const rp = replayNight({ lockText: lt, beacon: b1, night: nf, play: page.play, rosterOf: page.rosterOf });
  if (rp.state !== 'ok' || rp.games.length !== 2 || rp.games[1].vs !== 'npc') bad(`#1308: the replay from the lock is ${rp.state} ${rp.reason || ''}`);
  const edited = { ...nf, games: nf.games.map(g => (g.vs ? { ...g, vs: undefined } : g)) };
  if (replayNight({ lockText: lt, beacon: b1, night: edited, play: page.play, rosterOf: page.rosterOf }).state !== 'mismatch') bad('#1308: a night file that drops vs is not a mismatch');
}

if (problems.length) { console.error('night_replay check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`night_replay check OK: ${night.games.length} games replayed from lock + beacon, 延播 x3, mismatch x3`);
