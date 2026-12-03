/* 系統 filler pool refill (#1048): refillPlan / refillFillers of functions/lib/agents.js and POST /api/guild/autofill of functions/lib/guild.js against an
 * in-memory SQLite behind the same small D1 shim as tests/guild_sign.check.mjs. Fails when
 *   - an empty pool is not refilled to FILLER_FLOOR_PER_KIND batters + pitchers (one full 26 roster, 13 / 13) with every fielding position, or a full pool is touched;
 *   - one request makes more than FILLER_REFILL_CAP fillers, or the same filler id twice (ids / names are deterministic from the seed index);
 *   - several guilds' 自動招募 in a row do not all reach GUILD_SEATS, leave a fielding position open, or seat one filler in two guilds.
 * Usage: node tests/guild_refill.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const makeDb = () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({
    bind: (...a) => stmt(text, a),
    first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...args) }),
  });
  return { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
};
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, env, { method = 'GET', k, body } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.0.2.${++ipN}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/guild', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const posOf = r => JSON.parse(r.player).pos;

/* pure plan: nothing free -> 13 + 13 with every fielding position; a full pool -> nothing; a hole in the positions -> only batters */
const F = agents.FILLER_FLOOR_PER_KIND;
const none = agents.refillPlan([], { bat: agents.SYSTEM_PER_KIND, pit: agents.SYSTEM_PER_KIND });
if (none.filter(x => x.kind === 'bat').length < F || none.filter(x => x.kind === 'pit').length < F) bad(`an empty pool must refill to ${F} + ${F}, got ${none.length}`);
if (none.length > agents.FILLER_REFILL_CAP) bad(`a refill is capped at ${agents.FILLER_REFILL_CAP}, got ${none.length}`);
if (agents.FILLER_FIELD.some(p => !none.some(x => x.kind === 'bat' && agents.systemChoice('bat', x.i).pos === p))) bad('an empty pool must refill every fielding position');
const full = [...Array(F)].map((_, i) => ({ kind: 'bat', player: JSON.stringify({ pos: agents.FILLER_FIELD[i % 8] }) })).concat(['SP', 'SP', 'SP', 'SP', 'SP', 'MR', 'MR', 'MR', 'RP', 'RP', 'RP', 'RP', 'CL'].map(role => ({ kind: 'pit', player: JSON.stringify({ role }) })));
if (agents.refillPlan(full, { bat: 50, pit: 50 }).length) bad('a full pool must not be refilled');
const hole = full.map(r => (r.kind === 'bat' && posOf(r) === 'SS' ? { ...r, player: JSON.stringify({ pos: 'C' }) } : r));
const fix = agents.refillPlan(hole, { bat: 50, pit: 50 });
if (!fix.length || fix.some(x => x.kind !== 'bat') || !fix.some(x => agents.systemChoice('bat', x.i).pos === 'SS')) bad('a missing position must be refilled with batters, SS included');

/* guilds in a row: each autofill reaches GUILD_SEATS (the seeded pool alone holds 2 x SYSTEM_PER_KIND), nobody sits twice, positions covered */
const db = makeDb(), env = { DB: db }, n = sql => db.sql.prepare(sql).get().n;
const GUILDS = 4, ks = [...Array(GUILDS)].map(key);
for (const k of ks) if ((await call(agents.register, env, { method: 'POST', k })).status !== 201) bad('register');
const ids = [];
for (const [i, k] of ks.entries()) {
  const made = await call(guild.create, env, { method: 'POST', k, body: { name: `補${i}團` } });
  if (made.status !== 201) bad(`found guild ${i}: ${made.status}`);
}
const seeded = n("SELECT COUNT(*) AS n FROM players WHERE agent_id LIKE 'sys:%'");
for (const [i, k] of ks.entries()) {
  const r = await call(guild.autofill, env, { method: 'POST', k, body: {} });
  const gid = db.sql.prepare(`SELECT id FROM guilds WHERE name = '補${i}團'`).get()?.id;
  const seats = gid ? n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gid}'`) : 0;
  if (r.status !== 200 || seats !== guild.GUILD_SEATS + 1) bad(   /* #1303 part 4: GUILD_SEATS players + the playerless 領隊's row */
    `guild ${i}: 自動招募 must reach ${guild.GUILD_SEATS}, got ${seats} (${r.status})`);
  const have = new Set(db.sql.prepare(`SELECT p.player FROM guild_members m JOIN players p ON p.agent_id = m.agent_id WHERE m.guild_id = '${gid}' AND p.kind = 'bat'`).all().map(x => posOf(x)));
  const miss = agents.FILLER_FIELD.filter(p => !have.has(p));
  if (miss.length) bad(`guild ${i}: no filler at ${miss.join(' ')}`);
}
if (!(n("SELECT COUNT(*) AS n FROM players WHERE agent_id LIKE 'sys:%'") > seeded)) bad('the pool must have grown past the seeded fillers');
if (n("SELECT COUNT(*) AS n FROM guild_members m WHERE m.agent_id LIKE 'sys:%' AND NOT EXISTS (SELECT 1 FROM players p WHERE p.agent_id = m.agent_id)")) bad('a seated filler has no player row (players.name is UNIQUE: a refilled name must not collide)');
if (n('SELECT COUNT(*) AS n FROM (SELECT agent_id FROM guild_members GROUP BY agent_id HAVING COUNT(*) > 1)')) bad('a filler sits in two guilds');
if (n("SELECT COUNT(*) AS n FROM (SELECT pid FROM players GROUP BY pid HAVING COUNT(*) > 1)")) bad('a filler id was made twice');
if (n("SELECT COUNT(*) AS n FROM players WHERE agent_id LIKE 'sys:%'") - seeded > agents.FILLER_REFILL_CAP * GUILDS) bad('refills are over the cap');

if (problems.length) { console.log('FAIL guild_refill\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`ok guild_refill: ${GUILDS} guilds of ${guild.GUILD_SEATS} filled in a row, pool ${seeded} -> ${n("SELECT COUNT(*) AS n FROM players WHERE agent_id LIKE 'sys:%'")}`);
