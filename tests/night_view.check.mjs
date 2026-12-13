/* The guild night page's logic (#979 part 3): league/night_view.js + league/night_play.js with the real engine and a fake relay (no network).
 * Fails when
 *   - newestRoundLock returns a lock without a kickoff round, a broken file, or re-serialised bytes instead of the file's own text;
 *   - nightView shows rows for a 延播 night, loses the 延播 label, or names a guild by id when the lock has its name;
 *   - the browser play (makeNightPlay, injected engine) gives other seeds / replays / scores than the tool's play for the same lock + beacon (rule 11);
 *   - no relay answering still plays a game, or a night file whose score was edited is shown as ok.
 * Usage: node tests/night_view.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as engine from '../engine/index.js';
import { nightFiles, makePlay } from '../league/tools/guild_night.mjs';
import { GUILD_DIR } from '../league/guild_night.js';
import { roundAt, timeOf, DRAND_CHAIN } from '../league/kickoff_seed.js';
import { DELAYED_LABEL } from '../league/beacon.js';
import { replayFromLock } from '../league/night_replay.js';
import { makeNightPlay } from '../league/night_play.js';
import { newestRoundLock, nightView, ownLine, NONE_NOTE } from '../league/night_view.js';
import { pitchingFromStream, inningsText } from '../league/player_stats.js';

const problems = [], bad = m => problems.push(m);
const players = JSON.parse(readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'));
const mem = (name, kind, ovr, pos, leader = false) => ({ leader, coach: leader, player: { name, kind, ovr, pos } });
const exp = { guilds: [
  { id: 'vaaaaaaaaaaa', name: '頁面甲', base: 'owls', settings: null, members: [mem('頁面一', 'bat', 88, 'SS', true), mem('頁面二', 'pit', 80, 'SP')] },
  { id: 'vbbbbbbbbbbb', name: '頁面乙', base: 'macaques', settings: null, members: [mem('頁面三', 'bat', 75, 'CF', true)] }] };
const date = '2026-12-08', commit = 'abc1234', round = roundAt(Date.UTC(2026, 11, 8, 12) / 1000), after = timeOf(round) + 1;
const b1 = '3c'.repeat(32);
const lockPath = `${GUILD_DIR}/lock-${date}.json`, nightPath = `${GUILD_DIR}/night-${date}.json`;
const tool = makePlay(players), base = { exp, date, commit, season: 1, night: 0, prev: {}, play: tool.play, rosterOf: tool.rosterOf };
const lockText = nightFiles({ ...base, round })[lockPath];
const night = JSON.parse(nightFiles({ ...base, round, beacon: b1, published: lockText })[nightPath]);

/* the lock loader: newest lock with a round, the file's own bytes */
const oldLock = nightFiles({ ...base })[lockPath];
{ const files = { [`${GUILD_DIR}/lock-2026-12-08.json`]: null, [`${GUILD_DIR}/lock-2026-12-07.json`]: '{broken', [`${GUILD_DIR}/lock-2026-12-06.json`]: oldLock, [`${GUILD_DIR}/lock-2026-12-05.json`]: lockText };
  const f = await newestRoundLock('2026-12-08', async p => files[p] ?? null);
  if (!f || f.text !== lockText || !f.path.endsWith('2026-12-05.json')) bad(`newestRoundLock: ${f && f.path}`);
  if (await newestRoundLock('2026-12-08', async () => null) !== null) bad('no lock must give null');
  if (await newestRoundLock('2026-12-08', async () => { throw new Error('offline'); }) !== null) bad('a failing load must give null'); }

/* the browser play = the tool's play */
const page = makeNightPlay(engine, players);
const relays = ['https://r1.test', 'https://r2.test'];
const fakeFetch = per => async url => {
  const i = relays.findIndex(b => url.startsWith(b + '/'));
  if (!url.endsWith(`/${DRAND_CHAIN}/public/${round}`)) throw new Error('wrong url ' + url);
  if (per[i] === 'down') throw new Error('ECONNREFUSED');
  return { ok: true, json: async () => ({ round, randomness: per[i] }) };
};
const run = (per, n = night) => replayFromLock({ lockText, night: n, fetch: fakeFetch(per), nowSec: after, relays, timeoutMs: 50, ...page });
const lock = JSON.parse(lockText);
{ const res = await run([b1, b1]), v = nightView(res, lock);
  if (res.state !== 'ok' || res.games.some(g => !g.ok)) bad(`browser play differs from the night file: ${res.state} ${res.reason || ''}`);
  if (v.rows.length !== night.games.length || !v.rows.every(r => /頁面[甲乙]/.test(r.text) && / \d+ : \d+ /.test(r.text))) bad(`rows: ${JSON.stringify(v.rows)}`);
  if (v.label !== '' || v.note) bad('an ok night has a label or note'); }
{ const res = await run(['down', 'down']), v = nightView(res, lock);
  if (v.state !== 'delayed' || v.label !== DELAYED_LABEL || v.rows.length || !v.note) bad(`延播: ${JSON.stringify(v)}`); }
{ const edited = { ...night, games: night.games.map((g, i) => (i ? g : { ...g, score: [g.score[0] + 1, g.score[1]] })) };
  const v = nightView(await run([b1, b1], edited), lock);
  if (v.state !== 'mismatch' || !v.note || !v.rows.length) bad(`an edited score: ${v.state}`); }
{ const res = await run([b1, b1], null).catch(e => e); if (!(res instanceof Error)) bad('no night and no pairs must throw, the page passes pairs: []'); }
{ const res = await replayFromLock({ lockText, pairs: [], fetch: fakeFetch([b1, b1]), nowSec: after, relays, timeoutMs: 50, ...page }), v = nightView(res, lock);
  if (v.state !== 'ok' || v.rows.length) bad('empty pairs must be ok with no rows'); }
if (nightView(null, null).note !== NONE_NOTE) bad('no lock note');
/* #1636 part 3: the visitor's own line, from the real engine box of every night game (not a hand-made object) */
{ const res = await run([b1, b1]); let seen = 0;
  for (const g of res.games) {
    const box = engine.boxFromStream(engine.simGame(g.r.rec.seed, {}, g.r.rec.opts).stream);
    for (const side of [0, 1]) for (const [nm, st] of Object.entries(box.players[side])) {
      const line = ownLine(box, nm); seen++;
      const want = `${nm} ${st.ab}打數 ${st.h}安打`;
      if (!line || !line.startsWith(want)) bad(`ownLine ${nm}: ${line} (want ${want}...)`);
      if (st.hr && !line.includes(`${st.hr}全壘打`)) bad(`ownLine ${nm} drops hr: ${line}`);
      if (st.rbi && !line.includes(`${st.rbi}打點`)) bad(`ownLine ${nm} drops rbi: ${line}`);
    }
    if (ownLine(box, '沒有這個人') !== null) bad('an unknown name must give null');
  }
  if (!seen) bad('no batter in any night game');
  /* #1636 part 5: a pitcher's line, from the real stream of every night game: every pitcher who faced a batter gets his innings and runs, the box outs
   * of the batting side add up to his side's pitchers' outs, and a pitcher who also batted keeps his batting line in front */
  let pits = 0;
  for (const g of res.games) {
    const stream = engine.simGame(g.r.rec.seed, {}, g.r.rec.opts).stream, box = engine.boxFromStream(stream), pit = pitchingFromStream(stream);
    for (const side of [0, 1]) {
      let outs = 0, runs = 0;
      for (const [nm, r] of Object.entries(pit[side])) {
        outs += r[1]; runs += r[4];
        const line = ownLine(box, nm, pit);
        if (!r[0]) { if (line && line.includes('投')) bad(`a pitcher who faced nobody has a pitching line: ${line}`); continue; }
        pits++;
        const want = `投${inningsText(r[1])}局 失${r[4]}分`;
        if (!line || !line.startsWith(`${nm} `) || !line.includes(want)) bad(`pitching line ${nm}: ${line} (want ${want})`);
        if (r[2] && !line.includes(`${r[2]}三振`)) bad(`pitching line ${nm} drops k: ${line}`);
        const st = box.players[side][nm];
        if (st && st.pa > 0 && !line.startsWith(`${nm} ${st.ab}打數`)) bad(`a pitcher who batted lost his batting line: ${line}`);
        if (!(st && st.pa > 0) && ownLine(box, nm) !== null) bad(`${nm} has a line without the pitching rows`);
      }
      if (outs !== box.outs[1 - side] || runs !== box.score[1 - side]) bad(`side ${side} pitchers: ${outs} outs / ${runs} runs, box says ${box.outs[1 - side]} / ${box.score[1 - side]}`);
    }
  }
  if (!pits) bad('no pitcher in any night game');
  if (ownLine(null, 'a', [{ a: [3, 4, 0, 0, 0] }, {}]) !== 'a 投1.1局 失0分') bad(`pitching text: ${ownLine(null, 'a', [{ a: [3, 4, 0, 0, 0] }, {}])}`);
  if (ownLine({ players: [{ a: { pa: 4, ab: 3, h: 1, hr: 0, rbi: 0, bb: 1, k: 0 } }, {}] }, 'a', [{ a: [24, 18, 7, 1, 2] }, {}]) !== 'a 3打數 1安打 1保送　投6局 失2分 7三振 1保送') bad('a two-way line');
  if (ownLine(null, 'x') !== null || ownLine({ players: [{}, {}] }, '') !== null || ownLine({ players: [{ a: { pa: 0 } }, {}] }, 'a') !== null) bad('ownLine: no box, no name or no plate appearance must give null'); }
/* #1308 part 2b: a computer team side shows its league name + 🖥, never the raw `cpu:<team>` id */
{ const v = nightView({ state: 'ok', games: [{ home: 'vaaaaaaaaaaa', away: 'cpu:owls', score: [2, 5] }] }, lock);
  if (v.rows.length !== 1 || v.rows[0].text !== '新竹爆肝貓頭鷹 🖥 2 : 5 頁面甲') bad(`computer side name: ${v.rows[0] && v.rows[0].text}`);
  const u = nightView({ state: 'ok', games: [{ home: 'vaaaaaaaaaaa', away: 'cpu:nope', score: [2, 5] }] }, lock);
  if (u.rows[0].text.includes('cpu:')) bad('an unknown computer team still shows the raw cpu: id'); }

if (problems.length) { console.error('night_view check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`night_view check OK: ${night.games.length} games, browser play = tool play, 延播, mismatch, lock loader`);
