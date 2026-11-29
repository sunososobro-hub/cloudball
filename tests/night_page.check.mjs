/* Guild night page (#979 part 3): league/night_play.js (the browser's engine wrapper) and league/night_view.js (the page's words).
 * Fails when
 *   - enginePlay (no Node, score only) plays a different score than the nightly tool's makePlay for the same seeds, or the replay of a published night
 *     through it differs from the night file (rule 11);
 *   - 延播 / ok / mismatch / none / error / beacon states do not show the 延播 label, one row per game, the reason, or a result on a mismatch;
 *   - the page files are missing: night.html, ui/night.js.
 * Usage: node tests/night_page.check.mjs */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as engine from '../engine/index.js';
import { nightFiles, makePlay } from '../league/tools/guild_night.mjs';
import { GUILD_DIR } from '../league/guild_night.js';
import { roundAt } from '../league/kickoff_seed.js';
import { replayNight } from '../league/night_replay.js';
import { enginePlay } from '../league/night_play.js';
import { nightView, gameRow } from '../league/night_view.js';
import { DELAYED_LABEL } from '../league/beacon.js';

const problems = [], bad = m => problems.push(m);
const here = p => fileURLToPath(new URL(p, import.meta.url));
const players = JSON.parse(readFileSync(here('../league/site/players.json'), 'utf8'));
const mem = (name, kind, ovr, pos, leader = false) => ({ leader, coach: leader, player: { name, kind, ovr, pos } });
const exp = { guilds: [
  { id: 'paaaaaaaaaaa', name: '頁面甲', base: 'owls', settings: null, members: [mem('頁面一', 'bat', 88, 'SS', true), mem('頁面二', 'pit', 80, 'SP')] },
  { id: 'pbbbbbbbbbbb', name: '頁面乙', base: 'macaques', settings: null, members: [mem('頁面三', 'bat', 75, 'CF', true)] },
  { id: 'pccccccccccc', name: '頁面丙', base: 'muntjacs', settings: null, members: [mem('頁面四', 'bat', 70, 'C', true)] },
  { id: 'pddddddddddd', name: '頁面丁', base: 'owls', settings: null, members: [mem('頁面五', 'pit', 77, 'RP', true)] }] };
const date = '2026-12-08', commit = 'abc1234', round = roundAt(Date.UTC(2026, 11, 8, 12) / 1000), beacon = '3c'.repeat(32);
const tool = makePlay(players), page = enginePlay(engine, players);
const base = { exp, date, commit, season: 1, night: 0, prev: {}, play: tool.play, rosterOf: tool.rosterOf };
const lockText = nightFiles({ ...base, round })[`${GUILD_DIR}/lock-${date}.json`];
const night = JSON.parse(nightFiles({ ...base, round, beacon, published: lockText })[`${GUILD_DIR}/night-${date}.json`]);
if (night.games.length < 2) bad(`the fixture night has ${night.games.length} games (want 2)`);

const res = replayNight({ lockText, beacon, night, play: page.play, rosterOf: page.rosterOf });
if (res.state !== 'ok') bad(`the browser engine wrapper does not reproduce the night file: ${res.state} ${res.reason || ''}`);
const lock = JSON.parse(lockText);
const v = nightView({ res, lock });
if (v.err || v.rows.length !== night.games.length) bad(`ok view: err ${v.err}, ${v.rows.length} rows for ${night.games.length} games`);
if (!v.rows.every((r, i) => r === gameRow(lock, res.games[i]) && r.includes(lock.guilds.find(g => g.id === night.games[i].home).name))) bad('a row does not name the guilds and the score');

const d = nightView({ res: { state: 'delayed', label: DELAYED_LABEL, reason: 'no relay answered', games: [] } });
if (!d.text.includes(DELAYED_LABEL) || d.rows.length || d.err) bad(`delayed view: ${JSON.stringify(d)}`);
const m = nightView({ res: { state: 'mismatch', reason: 'beacon differs from the relays', games: res.games }, lock });
if (!m.err || m.rows.length || !m.text.includes('beacon differs')) bad(`mismatch view must show no result: ${JSON.stringify(m)}`);
if (!nightView({ beacon: { state: 'delayed' } }).text.includes(DELAYED_LABEL)) bad('night file missing + no beacon must say 延播');
if (nightView({ beacon: { state: 'ok' } }).text.includes(DELAYED_LABEL) || nightView({ beacon: { state: 'ok' } }).rows.length) bad('beacon out but no games: not 延播, no rows');
if (!nightView({ error: 'players.json' }).err || !nightView({ none: true }).text || nightView({ wait: true }).rows.length) bad('error / none / wait views');
for (const f of ['../night.html', '../ui/night.js']) if (!existsSync(here(f))) bad(`missing ${f}`);
const src = readFileSync(here('../ui/night.js'), 'utf8');
if (/Math\.random|\/api\//.test(src)) bad('ui/night.js must not draw a seed or call the server');

if (problems.length) { console.error('night_page check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`night_page check OK: ${night.games.length} games reproduced by the browser wrapper, views 延播 / ok / mismatch / beacon / error`);
