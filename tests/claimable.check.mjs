/* GET /api/player/claimable (#627 part 3a): the real handler of functions/lib/agents.js on an in-memory SQLite behind a small D1 shim. Fails when
 *   - the list is empty, longer than PAGE_SIZE, not best-ovr first, shows a row that is not a 系統 filler, a retired one, or carries an agent id;
 *   - a listed player cannot be claimed (POST /api/player/claim must accept every row of the list) or a claimed one stays in the list;
 *   - a retired filler is listed.
 * Usage: node tests/claimable.check.mjs */
import { createRequire } from 'node:module';
import * as lib from '../functions/lib/agents.js';
import SNAP from '../league/site/players.json' with { type: 'json' };
const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const makeDb = () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
  return { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
};
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let n = 0;
const call = async (handler, env, { method = 'POST', k, body } = {}) => {
  const headers = { 'CF-Connecting-IP': `9.9.${Math.floor(n / 250)}.${n++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/x', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };
const db = makeDb(), env = { DB: db }, ka = key(); await call(lib.register, env, { k: ka });
const list = async () => await call(lib.claimable, env, { method: 'GET' });
const l0 = await list(); is('claimable list', l0, 200);
const ps = l0.body?.players || [];
if (!ps.length) bad('the list is empty');
if (ps.length > lib.PAGE_SIZE) bad(`${ps.length} rows, more than PAGE_SIZE`);
if (/agent|sys:/.test(JSON.stringify(l0.body))) bad('the list shows an agent id');
for (let i = 1; i < ps.length; i++) if (ps[i].ovr > ps[i - 1].ovr) bad('not best ovr first at row ' + i);
const sys = new Set(db.sql.prepare("SELECT pid FROM players WHERE agent_id LIKE 'sys:%'").all().map(r => r.pid));
/* a row is a 系統 filler, or (#627 part 5) a 自由市場 player of the day-1 snapshot (tier 3, no row yet, `place` free) */
const snapIds = new Set(Object.entries(SNAP).filter(([, p]) => p.tier === 3).map(([id]) => id));
for (const p of ps) if (!sys.has(p.id) && !(snapIds.has(p.id) && p.player.place === 'free')) bad(p.id + ' listed but neither a 系統 filler nor a 自由市場 snapshot player');
/* a retired filler is not listed */
/* two fillers get ovr 1000 / 999 so they head the list whatever the snapshot players hold */
const [top, second] = [...sys]; db.sql.prepare("UPDATE players SET ovr = 1000, player = json_set(player, '$.age', 99) WHERE pid = ?").run(top); db.sql.prepare('UPDATE players SET ovr = 999 WHERE pid = ?').run(second);
if ((await list()).body.players.some(p => p.id === top)) bad('a retired filler is listed');
/* every listed row is claimable; once claimed he leaves the list */
const next = (await list()).body.players[0];
is('claim of the first listed player', await call(lib.claim, env, { k: ka, body: { id: next.id } }), 200);
if ((await list()).body.players.some(p => p.id === next.id)) bad('a claimed player stays in the list');
/* 自由市場 snapshot players: listed with place free, claimable (every listed one), gone from the list once claimed, and not listed when a row holds his name */
db.sql.prepare("DELETE FROM players WHERE agent_id LIKE 'sys:%'").run();
const kb = key(); await call(lib.register, env, { k: kb });
const fl = await list(); is('list with no filler', fl, 200);
if (!fl.body.players.length || fl.body.players.some(p => !snapIds.has(p.id) || p.player.place !== 'free')) bad('with no filler the list is the 自由市場 snapshot players, place free');
for (let i = 1; i < fl.body.players.length; i++) if (fl.body.players[i].ovr > fl.body.players[i - 1].ovr) bad('snapshot rows not best ovr first at row ' + i);
const fs = fl.body.players[0];
is('claim of a listed 自由市場 player', await call(lib.claim, env, { k: kb, body: { id: fs.id } }), 200);
if ((await list()).body.players.some(p => p.id === fs.id)) bad('a claimed 自由市場 player stays in the list');
const nm = (await list()).body.players[0];
db.sql.prepare("UPDATE players SET name = ? WHERE agent_id = ?").run(nm.name, db.sql.prepare("SELECT agent_id FROM players WHERE pid = ?").get(fs.id).agent_id);
if ((await list()).body.players.some(p => p.name === nm.name)) bad('a snapshot player whose name a row holds is listed');
const kc = key(); await call(lib.register, env, { k: kc });
const lp = (await list()).body.players[0], lr = await call(lib.claim, env, { k: kc, body: { id: lp.id } }); if (lr.status !== 200) bad(`listed ${lp.id} not claimable: ${lr.status} ${JSON.stringify(lr.body)}`);
db.sql.prepare("DELETE FROM players").run();
for (const id of snapIds) db.sql.prepare("INSERT INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at) SELECT 'x'||?1, ?1, ?1, 'bat', 1, '{}', '{}', 0").run(id);
const none = await list(); is('empty store list', none, 200); if (none.body.players.length) bad('rows listed with nobody to claim');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('claimable.check ok (' + ps.length + ' listed)');
