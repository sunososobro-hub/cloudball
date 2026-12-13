/* Database quota bounds (#1225, audit #1214): the real handlers of functions/lib/agents.js and guild.js on an in-memory SQLite behind the D1 shim of
 * tests/claimable.check.mjs, with every statement logged. Fails when
 *   - with many fan players in the table, GET /api/player/claimable, an auto (自動招募) 創團 or the filler pool top-up runs a statement whose
 *     query plan scans the players table (a full scan reads every row; the 系統 fillers must be read through the agent_id key range);
 *   - sysRange holds an id that does not start with 'sys:' or misses one that does;
 *   - a sign-up refused by the per-address limit runs the day's global COUNT(*) (it must cost only that address's index rows), or is not 429 limit;
 *   - 自動招募 foundings go past AUTO_FOUNDINGS_PER_DAY in one UTC day, the refusal is not 429 autolimit, writes a guild, blocks a manual founding,
 *     or a new day does not start the count again; ui/guild.js has no text for `autolimit`.
 * Usage: node tests/quota_bounds.check.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
let log = [];
const makeDb = () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({ text, args, bind: (...a) => stmt(text, a),
    first: async () => (log.push({ text, args }), sql.prepare(text).get(...args) ?? null),
    run: async () => (log.push({ text, args }), { meta: { changes: Number(sql.prepare(text).run(...args).changes) } }),
    all: async () => (log.push({ text, args }), { results: sql.prepare(text).all(...args) }) });
  return { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
};
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let n = 0;
const call = async (handler, env, { method = 'POST', k, body, ip } = {}) => {
  const headers = { 'CF-Connecting-IP': ip || `9.8.${Math.floor(n / 250)}.${n++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/x', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };
/* every logged statement that reads players: its plan must not scan the table (SCAN players / SCAN p); a SEARCH through an index is bounded */
const noScan = (db, what) => {
  for (const { text, args } of log) {
    if (!/\bplayers\b/.test(text) || /^\s*(INSERT|CREATE)/i.test(text)) continue;
    const plan = db.sql.prepare('EXPLAIN QUERY PLAN ' + text).all(...args).map(r => r.detail);
    if (plan.some(d => /^SCAN (players|p)\b/.test(d))) bad(`${what}: full scan of players: ${plan.join(' | ')} for ${text.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
};

/* sysRange is exactly the 'sys:' prefix */
{
  const s = new DatabaseSync(':memory:'); s.exec('CREATE TABLE t (agent_id TEXT PRIMARY KEY)');
  const ids = ['sys:', 'sys:a', 'sys:zz9', 'sys:￿', 'sys', 'sys9', 'sys;', 'sys;a', 'sya:', 'free:x', 'abc', 'Sys:a', 'sys:' + 'f'.repeat(64)];
  for (const id of ids) s.prepare('INSERT INTO t VALUES (?)').run(id);
  const got = s.prepare(`SELECT agent_id FROM t WHERE ${agents.sysRange()} ORDER BY agent_id`).all().map(r => r.agent_id);
  const want = ids.filter(i => i.startsWith('sys:')).sort();
  if (JSON.stringify(got) !== JSON.stringify(want)) bad(`sysRange: got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
}

const db = makeDb(), env = { DB: db };
const ka = key(); is('register', await call(agents.register, env, { k: ka }), 201);
/* many fan players: rows the 系統 filler reads must not touch */
const FANS = 1000, cols = db.sql.prepare('PRAGMA table_info(players)').all().map(c => c.name), tpl = db.sql.prepare("SELECT * FROM players WHERE agent_id >= 'sys:' AND agent_id < 'sys;' LIMIT 1").get();
if (!tpl) bad('no 系統 filler seeded');
else {
  const ins = db.sql.prepare(`INSERT INTO players (${cols}) VALUES (${cols.map(() => '?')})`);
  for (let i = 0; i < FANS; i++) ins.run(...cols.map(c => (c === 'agent_id' ? 'f'.repeat(56) + String(i).padStart(8, '0') : c === 'pid' ? 'fan' + i : c === 'name' ? '球迷' + i : c === 'player' ? JSON.stringify({ ...JSON.parse(tpl.player), system: undefined }) : tpl[c])));
  db.sql.exec('ANALYZE');
}
log = []; is('claimable', await call(agents.claimable, env, { method: 'GET' }), 200); noScan(db, 'claimable');
log = []; is('auto 創團', await call(guild.create, env, { k: ka, body: { name: '配額團', recruit: guild.RECRUIT_AUTO } }), 201); noScan(db, 'auto 創團');
if (!log.some(s => /NOT EXISTS \(SELECT 1 FROM guild_members/.test(s.text))) bad('auto 創團 did not read the free filler pool (the check would not see it)');

/* a refused sign-up: the per-address limit comes first and the global count never runs */
const ip = '7.7.7.7';
for (let i = 0; i < agents.AGENTS_PER_ADDRESS_PER_DAY; i++) is('sign-up from one address', await call(agents.register, env, { k: key(), ip }), 201);
log = []; is('sign-up over the address limit', await call(agents.register, env, { k: key(), ip }), 429, 'limit');
if (log.some(s => /SELECT COUNT\(\*\) FROM reg_seen WHERE day = \?1\)/.test(s.text))) bad('a refused sign-up ran the global COUNT(*) of the day');
if (log.length > 6) bad(`a refused sign-up ran ${log.length} statements`);

/* 自動招募 daily cap */
{
  const day = String(Math.floor(Date.now() / 86400000)), cap = guild.AUTO_FOUNDINGS_PER_DAY;
  if (!(Number.isInteger(cap) && cap > 0 && cap < 200)) bad(`AUTO_FOUNDINGS_PER_DAY ${cap} is not well under 200`);
  const v = () => db.sql.prepare("SELECT v FROM meta WHERE k = 'auto_found'").get()?.v;
  if (v() !== `${day}:1`) bad(`after one auto founding the counter is ${v()}, expected ${day}:1`);
  db.sql.prepare("UPDATE meta SET v = ? WHERE k = 'auto_found'").run(`${day}:${cap - 1}`);
  const kb = key(), kc = key(), kd = key(), ke = key();
  for (const k of [kb, kc, kd, ke]) is('register (cap)', await call(agents.register, env, { k }), 201);
  is('last auto founding of the day', await call(guild.create, env, { k: kb, body: { name: '滿額前', recruit: guild.RECRUIT_AUTO } }), 201);
  const guilds = db.sql.prepare('SELECT COUNT(*) AS n FROM guilds').get().n;
  is('auto founding past the cap', await call(guild.create, env, { k: kc, body: { name: '超額團', recruit: guild.RECRUIT_AUTO } }), 429, guild.AUTO_LIMIT);
  if (db.sql.prepare('SELECT COUNT(*) AS n FROM guilds').get().n !== guilds) bad('a refused auto founding wrote a guild');
  if (v() !== `${day}:${cap}`) bad(`the counter moved past the cap: ${v()}`);
  is('manual founding past the auto cap', await call(guild.create, env, { k: kc, body: { name: '手動團', recruit: guild.RECRUIT_MANUAL } }), 201);
  db.sql.prepare("UPDATE meta SET v = ? WHERE k = 'auto_found'").run(`${Number(day) - 1}:${cap}`);
  is('auto founding on a new day', await call(guild.create, env, { k: kd, body: { name: '新日團', recruit: guild.RECRUIT_AUTO } }), 201);
  if (v() !== `${day}:1`) bad(`a new day did not restart the counter: ${v()}`);
  if (!new RegExp(`\\b${guild.AUTO_LIMIT}:\\s*'[^']+'`).test(readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8'))) bad('ui/guild.js has no message for autolimit');
}

if (problems.length) { console.error('quota bounds check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`quota bounds check: OK (claimable and auto 創團 read the fillers by key range with ${FANS} fan rows; a refused sign-up skips the global count; 自動招募 cap ${guild.AUTO_FOUNDINGS_PER_DAY}/day)`);
