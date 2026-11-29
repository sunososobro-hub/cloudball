/* POST /api/player/claim (#627 part 2): the real handler of functions/lib/agents.js on an in-memory SQLite behind a small D1 shim. Fails when
 *   - a fan cannot claim a 系統 二軍 filler, or the claimed row loses his name, ratings, age or ovr, keeps system:true, or does not belong to the fan;
 *   - a second claim by the same fan, a claim after creating a player, a claim of a fan's own / a released player, an unknown id or a bad body is accepted
 *     or answers without its named reason, or any of them changes a row;
 *   - two fans claiming the same filler both win;
 * Usage: node tests/claim_api.check.mjs */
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
const look = { head: 3, skin: 2, hair: 5 };
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };

const db = makeDb(), env = { DB: db };
const [ka, kb, kc, kd] = [key(), key(), key(), key()];
for (const k of [ka, kb, kc, kd]) await call(lib.register, env, { k });
const fillers = () => db.sql.prepare("SELECT * FROM players WHERE agent_id LIKE 'sys:%' ORDER BY created_at, pid").all();
const before = fillers();
if (before.length < 4) bad('the store has fewer than 4 系統 fillers');
const [f1, f2] = before;

is('claim without a key', await call(lib.claim, env, { body: { id: f1.pid } }), 401, 'key');
is('claim with no body', await call(lib.claim, env, { k: ka }), 400, 'invalid');
is('claim with a non-string id', await call(lib.claim, env, { k: ka, body: { id: 7 } }), 400, 'invalid');
is('claim of an unknown id', await call(lib.claim, env, { k: ka, body: { id: 'nobody' } }), 404, 'unknown');
if (JSON.stringify(fillers()) !== JSON.stringify(before)) bad('a refused claim changed a row');

const ok = await call(lib.claim, env, { k: ka, body: { id: f1.pid } });
is('claim a 系統 二軍 filler', ok, 200); if (ok.body?.claimed !== f1.pid) bad('claimed id is not the filler');
const row = db.sql.prepare('SELECT * FROM players WHERE pid = ?').get(f1.pid), was = JSON.parse(f1.player), now = JSON.parse(row.player);
if (row.agent_id === f1.agent_id || row.agent_id.startsWith('sys:')) bad('the claimed row does not belong to the fan');
if (row.name !== f1.name || row.ovr !== f1.ovr || row.ratings !== f1.ratings || row.created_at !== f1.created_at) bad('the claim changed name, ovr, ratings or created_at');
if ('system' in now) bad('the claimed player keeps system:true');
const { system, ...rest } = was; if (JSON.stringify(rest) !== JSON.stringify(now)) bad('the claim changed a field of the player besides `system`');
const mineRes = await call(lib.mine, env, { method: 'GET', k: ka });
if (mineRes.body?.player?.id !== f1.pid) bad('GET /api/player does not show the claimed player');

is('a second claim by the same fan', await call(lib.claim, env, { k: ka, body: { id: f2.pid } }), 409, 'owned');
is('the same filler by another fan', await call(lib.claim, env, { k: kb, body: { id: f1.pid } }), 409, 'taken');
is('a claim of a fan-held player (not 系統)', await call(lib.claim, env, { k: kb, body: { id: f1.pid } }), 409);
const c = await call(lib.create, env, { k: kb, body: BAT }); is('create', c, 201);
is('a claim after creating a player', await call(lib.claim, env, { k: kb, body: { id: f2.pid } }), 409, 'owned');
is('a claim of a created player', await call(lib.claim, env, { k: kc, body: { id: c.body.player.id } }), 409);
is('release', await call(lib.release, env, { k: kb }), 200);
is('a claim of a released (free) player', await call(lib.claim, env, { k: kc, body: { id: c.body.player.id } }), 409);
const f2now = db.sql.prepare('SELECT agent_id FROM players WHERE pid = ?').get(f2.pid);
if (f2now && f2now.agent_id !== f2.agent_id) bad('a refused claim moved f2');

/* two fans at once: one wins */
const f4 = fillers()[0];   /* create above dropped the oldest bat filler: read the live ones */
const [r1, r2] = await Promise.all([call(lib.claim, env, { k: kc, body: { id: f4.pid } }), call(lib.claim, env, { k: kd, body: { id: f4.pid } })]);
if ([r1, r2].filter(r => r.status === 200).length !== 1) bad(`two fans claiming one filler: ${r1.status} + ${r2.status}, want exactly one 200`);

/* a retired filler is refused */
const old = fillers().at(-1).pid;
db.sql.prepare("UPDATE players SET player = json_set(player, '$.age', 99) WHERE pid = ?").run(old);
const ke = key(); await call(lib.register, env, { k: ke });
is('a retired filler', await call(lib.claim, env, { k: ke, body: { id: old } }), 409, 'retired');

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('claim_api.check ok');
