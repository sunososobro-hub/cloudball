/* #1449 part 13: the new-player walk against the REAL handlers (in-memory SQLite, no mock rows): register -> POST /api/player -> GET /api/guild ->
 * GET /api/player -> POST /api/player/game with a 友誼賽 pick -> GET /api/player. The 390 px frames use fixed rows; this is what the server really says
 * to a brand-new account on the way the page walks. Fails when
 *   - a fresh account with a player is not seated at once in a 系統工會 with a team name, `system: true`, a seat row of his own (`me`), `hasPlayer`,
 *     no market and no 領隊 games (the page would show a 創團 / founder view instead of the team page, F5);
 *   - the other 系統工會 are not offered (he cannot switch) or a seated fan is offered the market;
 *   - his first pick game answers anything but games 1 / n 1, does not store the pick under his own team id (a pick whose `guild` is not the team he
 *     sits in would play the wrong teams, F6), does not mark the day a team day, or moves his ratings (a pick never edits an ability by itself, F3).
 * Usage: node tests/walk1449.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { drawName } from '../league/freeagents.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const sql = new DatabaseSync(':memory:');
const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
  run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
const env = { DB: { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, { method = 'POST', k, body, now, path = '/api/x' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.9.${Math.floor(ipN / 250)}.${ipN++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, now });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status) => { if (r.status !== status) bad(`${what}: expected ${status}, got ${r.status} ${JSON.stringify(r.body)}`); };
const sha = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };
const NOW = Date.UTC(2026, 11, 3, 4), COMMIT = 'a'.repeat(40);
const k = key(); is('register', await call(agents.register, { k }), 201);
/* the first free name draw: a fixed draw 0 can meet a league player's name (409 name), which made this check flaky */
const seed = sql.prepare('SELECT seed FROM agents WHERE id = ?').get(await sha(k)).seed >>> 0;
const used = new Set(sql.prepare('SELECT name FROM players').all().map(r => r.name));
let d = 0; while (d < 20 && used.has(drawName(seed, d))) d++;
is('create', await call(agents.create, { k, body: { ...BAT, nameDraw: d } }), 201);
const g = await call(guild.mine, { method: 'GET', k, path: '/api/guild' }); is('guild', g, 200);
const t = g.body?.guild;
if (!t || t.system !== true || !t.name || /創團/.test(t.name)) bad(`a fresh player must sit in a named 系統工會: ${JSON.stringify(t && { id: t.id, name: t.name, system: t.system })}`);
if (!t?.members?.some(m => m.me && m.player?.name)) bad('his own seat row (me) must be in the team');
if (g.body?.hasPlayer !== true || g.body?.market !== null || g.body?.leadGames !== null) bad(`seated fan: hasPlayer true, no market, no leadGames, got ${JSON.stringify({ h: g.body?.hasPlayer, m: g.body?.market, l: g.body?.leadGames })}`);
const others = g.body?.systemGuilds || [];
if (others.length < 2 || others.some(o => o.id === t?.id || !o.name)) bad(`the other 系統工會 must be offered by name, without his own: ${JSON.stringify(others)}`);
const before = (await call(agents.mine, { method: 'GET', k })).body?.player;
if (!before || before.free !== false) bad('GET /api/player must return his player, not on the market');
const pick = { id: 'win', p: 0.5, game: { opp: 'team:3', guild: t?.id, date: '2026-12-03', hash: '0123abcd', slot: 1, sp: false, commit: COMMIT } };
const gr = await call(agents.game, { k, now: NOW, body: { pick } }); is('game', gr, 200);
if (gr.body?.games !== 1 || gr.body?.n !== 1 || !Number.isInteger(gr.body?.round)) bad(`first pick game: games 1, n 1, a round, got ${JSON.stringify(gr.body)}`);
const after = (await call(agents.mine, { method: 'GET', k })).body?.player;
const locks = Object.values(after?.player?.preds || {}).flat();
if (locks.length !== 1 || locks[0].pick?.id !== 'win' || locks[0].pick?.game?.guild !== t?.id) bad(`the pick must be stored once under his own team id: ${JSON.stringify(locks)}`);
if (!after?.player?.teamDays || !Object.keys(after.player.teamDays).length) bad('a game in a 系統工會 must mark a team day');
if (JSON.stringify(after?.ratings) !== JSON.stringify(before?.ratings)) bad(`a pick game must not move his ratings: ${JSON.stringify(before?.ratings)} -> ${JSON.stringify(after?.ratings)}`);

if (problems.length) { console.error(`walk1449: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('walk1449: ok');
