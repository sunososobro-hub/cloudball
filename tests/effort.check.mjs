/* 汗水 (#1073): POST /api/player/game and league/effort.js. Fails when
 *   - 1 game does not credit 1/3 of ACTIVE_BONUS, 3 games a full day, or the 4th game changes the row (any byte),
 *   - a new UTC+8 day does not start at 0 (a fresh 1/3 on the new growth-day cell),
 *   - league/growth.js does not read the written cell (a credited day grows more than the same player with no credit),
 *   - the row grows: more than one cell per growth day, or cells older than the checkpoint stay,
 *   - a call with no key / no player is accepted, or a 系統 filler is changed,
 *   - #1206 預測 lock: a game with a pick does not store { n, pick, lockedAt, roles } in the same row, answers no drand round after
 *     the lock, takes roles from the client, changes the credit, stores a bad pick or a pick past the cap, keeps more than PRED_KEEP_DAYS
 *     days of locks, or predSeed is not a pure 32-bit function of (beacon, pid, n),
 *   - the public counter `active` (GET /api/freeagents) is not the number of players with a game today, or counts a second game of the same player.
 * Usage: node tests/effort.check.mjs */
import { createRequire } from 'node:module';
import * as lib from '../functions/lib/agents.js';
import { EFFORT_GAMES_FULL, utc8Day, gamesToday, creditGame, lockRound, predSeed, PRED_KEEP_DAYS } from '../league/effort.js';
import { PRED_VOID } from '../league/predict.js';
import { roundAt, timeOf } from '../league/kickoff_seed.js';
import { ACTIVE_BONUS } from '../league/training.js';
import { growTo } from '../league/growth.js';
import { drawName } from '../league/freeagents.js';
const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const makeDb = () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
  return { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
};
const HOST = 'https://dev.cloudball-3uy.pages.dev', DAY = 86400000;
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let n = 0;
const call = async (handler, env, { method = 'POST', k, body, now } = {}) => {
  const headers = { 'CF-Connecting-IP': `8.8.${Math.floor(n / 250)}.${n++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/x', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, now });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const sha = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };
const db = makeDb(), env = { DB: db };
const fan = async () => {
  const k = key(); await call(lib.register, env, { k });
  const seed = db.sql.prepare('SELECT seed FROM agents WHERE id = ?').get(await sha(k)).seed >>> 0;
  const used = new Set(db.sql.prepare('SELECT name FROM players').all().map(r => r.name));
  let d = 0; while (d < 20 && used.has(drawName(seed, d))) d++;
  const r = await call(lib.create, env, { k, body: { ...BAT, nameDraw: d } });
  if (r.status !== 201) bad(`create failed: ${r.status} ${JSON.stringify(r.body)}`);
  return k;
};
const rowOf = async k => db.sql.prepare('SELECT * FROM players WHERE agent_id = ?').get(await sha(k));
const near = (a, b) => Math.abs(a - b) < 1e-3;   /* cells are rounded to 4 decimals */
const T0 = Date.UTC(2026, 5, 10, 2, 0, 0);          /* 10:00 on the UTC+8 clock */

const ka = await fan(), kb = await fan();
db.sql.prepare('UPDATE players SET created_at = ? WHERE agent_id IN (?, ?)').run(T0 - 100 * DAY, await sha(ka), await sha(kb));
const gd = Math.floor(100);                           /* growth day at T0 */
const bonusA = async () => JSON.parse((await rowOf(ka)).player).bonus || {};

{ const r = await call(lib.game, env, { now: T0 }); if (r.status !== 401) bad(`no key: expected 401, got ${r.status}`); }
{ const r = await call(lib.game, env, { k: key(), now: T0 }); if (r.status !== 401) bad(`unknown key: expected 401, got ${r.status}`); }

const g1 = await call(lib.game, env, { k: ka, now: T0 });
if (g1.status !== 200 || g1.body.games !== 1) bad(`game 1: ${g1.status} ${JSON.stringify(g1.body)}`);
if (!near((await bonusA())[gd] ?? -1, ACTIVE_BONUS / EFFORT_GAMES_FULL)) bad(`1 game does not credit 1/${EFFORT_GAMES_FULL}: ${JSON.stringify(await bonusA())}`);
const g2 = await call(lib.game, env, { k: ka, now: T0 + 60000 });
if (g2.body?.games !== 2 || !near((await bonusA())[gd], ACTIVE_BONUS * 2 / EFFORT_GAMES_FULL)) bad(`game 2: ${JSON.stringify(g2.body)} ${JSON.stringify(await bonusA())}`);
const g3 = await call(lib.game, env, { k: ka, now: T0 + 120000 });
if (g3.body?.games !== 3 || !g3.body.full || !near((await bonusA())[gd], ACTIVE_BONUS)) bad(`game 3 is not a full day: ${JSON.stringify(g3.body)} ${JSON.stringify(await bonusA())}`);
const full = (await rowOf(ka)).player;
const g4 = await call(lib.game, env, { k: ka, now: T0 + 180000 });
if (g4.status !== 200 || g4.body.games !== EFFORT_GAMES_FULL || (await rowOf(ka)).player !== full) bad(`the 4th game changed the row or the count: ${JSON.stringify(g4.body)}`);
if (Object.keys(await bonusA()).length !== 1) bad(`more than one cell after one day: ${JSON.stringify(await bonusA())}`);

/* a new UTC+8 day starts at 0: 10:00 + 24 h is the next day and the next growth day */
const g5 = await call(lib.game, env, { k: ka, now: T0 + DAY });
if (g5.body?.games !== 1 || !near((await bonusA())[gd + 1], ACTIVE_BONUS / EFFORT_GAMES_FULL) || !near((await bonusA())[gd], ACTIVE_BONUS)) bad(`new day: ${JSON.stringify(g5.body)} ${JSON.stringify(await bonusA())}`);

/* the UTC+8 day turns at 16:00 UTC, not at 00:00 UTC */
if (utc8Day(Date.UTC(2026, 5, 10, 15, 59)) === utc8Day(Date.UTC(2026, 5, 10, 16, 0))) bad('utc8Day does not turn at 16:00 UTC');
if (gamesToday({ games: { d: 5, n: 2 } }, 6) !== 0 || gamesToday({ games: { d: 6, n: 9 } }, 6) !== EFFORT_GAMES_FULL) bad('gamesToday: new day / cap');

/* growth.js reads the written cell: the credited day grows more than the same player with no credit */
{ const row = await rowOf(ka), ratings = JSON.parse(row.ratings), base = JSON.parse(row.player);
  const plain = { ...base }; delete plain.bonus; delete plain.games;
  const credited = creditGame(plain, { growthDay: 5, day8: 7 }).player;       /* the cell the server writes, on an early day so the potential has not capped him */
  const sum = s => Object.values(s.abil).reduce((a, b) => a + b, 0), withIt = growTo(credited, ratings, 6), without = growTo(plain, ratings, 6);
  if (!(sum(withIt) > sum(without))) bad(`growth.js does not read the credited cell (${sum(withIt)} vs ${sum(without)})`); }

/* the checkpoint prunes old cells; a pure creditGame call keeps at most the cells from the checkpoint on */
{ const p = { train: { a: 1 }, bonus: { 3: 0.1, 40: 0.1, 95: 0.2 }, ckpt: { day: 90, abil: {} } }, c = creditGame(p, { growthDay: 100, day8: 7 });
  if (Object.keys(c.player.bonus).join() !== '95,100') bad(`cells older than the checkpoint stay: ${Object.keys(c.player.bonus)}`); }

/* the public counter: a and b play, a plays again (no second count) */
await call(lib.game, env, { k: kb, now: T0 + DAY });
const listAt = async () => (await call(lib.list, env, { method: 'GET' })).body;
{ const row = db.sql.prepare("SELECT v FROM meta WHERE k = 'active_games'").get(); const day = String(utc8Day(T0 + DAY));
  if (!row || row.v !== `${day}:2`) bad(`counter after a and b on the same day: ${JSON.stringify(row)}`); }
await call(lib.game, env, { k: ka, now: T0 + DAY + 1000 });
{ const row = db.sql.prepare("SELECT v FROM meta WHERE k = 'active_games'").get(); if (row.v !== `${utc8Day(T0 + DAY)}:2`) bad(`a second game of the same player counted: ${row.v}`); }
{ const body = await listAt(); if (typeof body?.active !== 'number') bad('GET /api/freeagents has no `active` number'); }

/* a 系統 filler and a player-less key are never changed */
{ const k = key(); await call(lib.register, env, { k }); const r = await call(lib.game, env, { k, now: T0 }); if (r.status !== 404) bad(`a fan with no player: expected 404, got ${r.status}`); }
{ const sys = db.sql.prepare("SELECT * FROM players WHERE agent_id LIKE 'sys:%' LIMIT 1").get();
  const c = creditGame(JSON.parse(sys.player), { growthDay: 5, day8: 5 }); if (c.changed) bad('creditGame changed a 系統 filler'); }

/* #1206: the 預測 lock rides on the same guarded UPDATE */
{ const kc = await fan(); db.sql.prepare('UPDATE players SET created_at = ? WHERE agent_id = ?').run(T0 - 100 * DAY, await sha(kc));
  const id = await sha(kc), pid = (await rowOf(kc)).pid, t = T0 + 5 * DAY + 1234;
  db.sql.prepare("INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES ('gx', '測試團', 'none', ?1, ?1, 0)").run(id);
  const p1 = await call(lib.game, env, { k: kc, now: t, body: { pick: { id: 'win', p: 0.55 }, roles: ['evil'] } });
  const pl = JSON.parse((await rowOf(kc)).player), d8 = utc8Day(t), rec = pl.preds && pl.preds[d8] && pl.preds[d8][0];
  if (p1.status !== 200 || p1.body.n !== 1 || p1.body.round !== lockRound(t)) bad(`lock answer: ${JSON.stringify(p1.body)}`);
  if (!(timeOf(p1.body.round) * 1000 > t)) bad(`drand round ${p1.body?.round} is not after the lock ${t}`);
  if (lockRound(t) !== roundAt(Math.ceil(t / 1000)) + 1) bad('lockRound is not the round after roundAt(lock)');
  if (!rec || rec.n !== 1 || rec.pick.id !== 'win' || rec.pick.p !== 0.55 || rec.lockedAt !== t || rec.roles.join() !== 'leader,coach') bad(`lock record: ${JSON.stringify(pl.preds)}`);
  if (!near(pl.bonus[100 + 5], ACTIVE_BONUS * PRED_VOID)) bad(`a predicted game does not pay PRED_VOID: ${JSON.stringify(pl.bonus)}`);
  const bad1 = await call(lib.game, env, { k: kc, now: t + 1000, body: { pick: { id: 'win', p: 0.01 } } });
  const pl2 = JSON.parse((await rowOf(kc)).player);
  if (bad1.status !== 200 || bad1.body.games !== 2 || 'round' in bad1.body || pl2.preds[d8].length !== 1) bad(`a pick out of range was stored or the game not counted: ${JSON.stringify(bad1.body)}`);
  const gm = { opp: 'guild:0123456789ab', guild: 'sys-owls', date: '2026-12-02', hash: '0a1b2c3d', slot: 4, sp: false, commit: 'f'.repeat(40) };   /* #1208 */
  await call(lib.game, env, { k: kc, now: t + 2000, body: { pick: { id: 'hit', p: 0.6, game: gm } } });
  const g3 = JSON.parse((await rowOf(kc)).player).preds[d8][1];
  if (!g3 || JSON.stringify(g3.pick.game) !== JSON.stringify(gm)) bad(`the lock game was not stored with the pick: ${JSON.stringify(g3)}`);
  const past = await call(lib.game, env, { k: kc, now: t + 3000, body: { pick: { id: 'hit', p: 0.6 } } });
  const pl3 = JSON.parse((await rowOf(kc)).player);
  if ('round' in past.body || pl3.preds[d8].length !== 2 || pl3.preds[d8][1].n !== 3) bad(`a pick past the cap was stored: ${JSON.stringify(pl3.preds)}`);
  db.sql.prepare("UPDATE guilds SET coach = 'someone' WHERE id = 'gx'").run();
  for (let k = 1; k <= PRED_KEEP_DAYS + 1; k++) await call(lib.game, env, { k: kc, now: t + k * DAY, body: { pick: { id: 'lose', p: 0.45 } } });
  const pl4 = JSON.parse((await rowOf(kc)).player), days = Object.keys(pl4.preds).map(Number);
  if (days.length !== PRED_KEEP_DAYS || Math.min(...days) !== d8 + 3 - PRED_KEEP_DAYS + 1) bad(`lock days kept: ${days}`);
  if (pl4.preds[d8 + 3][0].roles.join() !== 'leader') bad(`roles not read at lock time: ${JSON.stringify(pl4.preds[d8 + 3])}`);
  const B = 'ab'.repeat(32), s1 = predSeed(B, pid, 1);
  if (s1 !== predSeed(B, pid, 1) || s1 === predSeed(B, pid, 2) || s1 === predSeed(B, 'other', 1) || !(s1 >= 0 && s1 < 2 ** 32)) bad('predSeed is not a pure 32-bit function of (beacon, pid, n)');
  let threw = false; try { predSeed('', pid, 1); } catch (e) { threw = true; } if (!threw) bad('predSeed accepts a missing beacon');
  /* no pick: the row is as before #1206 (no preds key) */
  const plain = creditGame({ train: { a: 1 } }, { growthDay: 1, day8: 1 }); if ('preds' in plain.player || plain.lock) bad('a game with no pick stores a lock'); }

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('effort.check ok');
