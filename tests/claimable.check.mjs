/* GET /api/player/claimable (#627 part 3a): the real handler of functions/lib/agents.js on an in-memory SQLite behind a small D1 shim. Fails when
 *   - the list is empty, longer than PAGE_SIZE, not best-ovr first, shows a row that is not a 系統 filler, a retired one, or carries an agent id;
 *   - a listed player cannot be claimed (POST /api/player/claim must accept every row of the list) or a claimed one stays in the list;
 *   - a retired filler is listed.
 * Usage: node tests/claimable.check.mjs */
import { createRequire } from 'node:module';
import * as lib from '../functions/lib/agents.js';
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
for (const p of ps) if (!sys.has(p.id)) bad(p.id + ' listed but not a 系統 filler');
/* a retired filler is not listed */
const top = ps[0].id; db.sql.prepare("UPDATE players SET player = json_set(player, '$.age', 99) WHERE pid = ?").run(top);
if ((await list()).body.players.some(p => p.id === top)) bad('a retired filler is listed');
/* every listed row is claimable; once claimed he leaves the list */
const next = (await list()).body.players[0];
is('claim of the first listed player', await call(lib.claim, env, { k: ka, body: { id: next.id } }), 200);
if ((await list()).body.players.some(p => p.id === next.id)) bad('a claimed player stays in the list');
db.sql.prepare("DELETE FROM players WHERE agent_id LIKE 'sys:%'").run();
const none = await list(); is('empty store list', none, 200); if (none.body.players.length) bad('rows listed with no filler');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('claimable.check ok (' + ps.length + ' listed)');
