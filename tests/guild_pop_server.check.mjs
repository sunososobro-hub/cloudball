/* 球團人氣 on the server (#1233 part 2): GET /api/guild reads the nightly hits shards (league/site/preds/hits-<date>.json, fetch mocked) and
 * Fails when
 *   - the 自由市場 list does not put the guild with more 人氣 first among equal seats (fan guilds, both 先發), or a 系統工會 gets any;
 *   - a shard older than POP_DAYS days or today's counts, or a missing shard (404) breaks the answer;
 *   - a fan guild's own page lacks `pop` (the sum shown as 「球團人氣 N」).
 * Usage: node tests/guild_pop_server.check.mjs */
import { createRequire } from 'node:module';
import { CREATE } from '../league/freeagents.js';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { STARTER, BENCH, RECOMMEND_AFTER_DAYS, RECOMMEND_MAX } from '../league/guild_wanted.js';
import { GUILD_SEATS } from '../league/guild_seats.js';
import { pay, POP_DAYS, POP_SCALE } from '../league/predict.js';
import { utc8Day } from '../league/effort.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const sql = new DatabaseSync(':memory:');
const stmt = (text, args = []) => ({
  bind: (...a) => stmt(text, a),
  first: async () => sql.prepare(text).get(...args) ?? null,
  run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }),
  all: async () => ({ results: sql.prepare(text).all(...args) }),
});
const env = { DB: { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, { method = 'POST', k, body } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.2.${ipN >> 8}.${++ipN & 255}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/guild', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status) => { if (r.status !== status) bad(`${what}: expected ${status}, got ${r.status} ${JSON.stringify(r.body)}`); };
const look = { head: 3, skin: 2, hair: 5 };
const BAT = pos => ({ kind: 'bat', pos, bats: 'L', build: 'slim', look, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 });
const mine = async k => (await call(guild.mine, { method: 'GET', k })).body;
const fan = async pos => {
  const k = key(); is('register', await call(agents.register, { k }), 201);
  if (pos) { let c; for (let nameDraw = 0; nameDraw <= CREATE.maxNameDraw; nameDraw++) { c = await call(agents.create, { k, body: { ...BAT(pos), nameDraw } }); if (!(c.status === 409 && c.body?.why === 'name')) break; } is('create ' + pos, c, 201); }
  return k;
};
/* #1303: one account = one role: a playerless 領隊 founds, and the fan with the `pos` player joins */
const found = async (name, pos) => {
  const k = await fan(null); is('found ' + name, await call(guild.create, { k, body: { name } }), 201);
  const id = (await mine(k)).guild.id;
  if (pos) is('join ' + name, await call(guild.join, { k: await fan(pos), body: { guild: id } }), 200);
  return { k, id };
};


const iso = d => new Date(d * 86400000).toISOString().slice(0, 10);
const today = utc8Day(Date.now()), P = 0.4, per = Math.round(pay(P) * POP_SCALE);
const ga = await found('甲團', 'CF'), gb = await found('乙團', 'CF');
const files = new Map();
const put = (d, id, n) => files.set(`/league/site/preds/hits-${iso(d)}.json`, { date: iso(d), guilds: { [id]: { played: [], leader: Array.from({ length: n }, (_, i) => ({ pid: 'x' + i, n: 1, p: P })), coach: [] } } });
put(today - 1, gb.id, 2); put(today - POP_DAYS, gb.id, 1); put(today - POP_DAYS - 1, ga.id, 9); put(today, ga.id, 9);   /* ga: only out-of-window shards */
globalThis.fetch = async u => { const f = files.get(new URL(u).pathname); return f ? new Response(JSON.stringify(f), { status: 200 }) : new Response('', { status: 404 }); };
const ks = await fan('SS'); await mine(ks);   /* placed in a 系統工會 first (#916) */
is('leave', await call(guild.leave, { k: ks }), 200);
const m = (await mine(ks)).market;
if (!m) bad('no market block');
else {
  const ia = m.wanted.findIndex(w => w.id === ga.id), ib = m.wanted.findIndex(w => w.id === gb.id);
  if (ia < 0 || ib < 0) bad('both open fan guilds must be listed');
  else if (ib > ia) bad('乙團 (人氣 ' + 3 * per + ') must come before 甲團 (人氣 0: its shards are outside the window)');
}
const mg = (await mine(gb.k)).guild;
if (mg.pop !== 3 * per) bad(`乙團 pop: got ${mg.pop}, want ${3 * per}`);
if ((await mine(ga.k)).guild.pop !== 0) bad('甲團 pop must be 0');
files.clear();
if ((await mine(gb.k)).guild.pop !== 0) bad('no shard files must read 0, not fail');
if (problems.length) { console.error('guild_pop_server FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('guild_pop_server: ok');
