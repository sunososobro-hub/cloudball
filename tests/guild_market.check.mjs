/* The 自由市場 block of GET /api/guild (#1062 part 2): the real handlers of functions/lib/guild.js and agents.js against an in-memory SQLite
 * behind the same small D1 shim as guild_sign_free.check.mjs. Fails when
 *   - a fan in a guild (or a fan with no player) gets a `market` block;
 *   - a fan who left his guild does not see a guild with a seat for his position, sees a full guild, or sees the wrong seat (先發 / 板凳);
 *   - 推薦球團 shows anything before RECOMMEND_AFTER_DAYS days, or after them shows a 系統工會, a full guild, more than RECOMMEND_MAX,
 *     or a 板凳 guild ahead of a 先發 one;
 *   - a recommended guild cannot be joined with one tap (POST /api/guild/join), or the answer shows an agent id.
 * Usage: node tests/guild_market.check.mjs */
import { createRequire } from 'node:module';
import { CREATE } from '../league/freeagents.js';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { STARTER, BENCH, RECOMMEND_AFTER_DAYS, RECOMMEND_MAX } from '../league/guild_wanted.js';
import { GUILD_SEATS } from '../league/guild_seats.js';
import { dayOf } from '../functions/lib/caps.js';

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
/* #1303: one account = one role: a playerless 領隊 founds, and the fan with the `pos` player joins (his player sits in the guild) */
const found = async (name, pos) => {
  const k = await fan(null); is('found ' + name, await call(guild.create, { k, body: { name } }), 201);
  const id = (await mine(k)).guild.id;
  if (pos) is('join ' + name, await call(guild.join, { k: await fan(pos), body: { guild: id } }), 200);
  return { k, id };
};

/* guilds: 甲 has nobody at SS (先發), 乙 has an SS (板凳), 丙 is full, 丁 and 戊 are open too (one more than RECOMMEND_MAX fan guilds with a seat) */
const ga = await found('甲團', 'CF'), gb = await found('乙團', 'SS'), gc = await found('丙團'), gd = await found('丁團', 'C'), ge = await found('戊團', '1B');
const fill = sql.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?, ?, 0)');
for (let i = 0; i < GUILD_SEATS; i++) fill.run(`sys:fill-${i}`, gc.id);   /* #1303 part 4: the playerless 領隊 takes no seat */

if ((await mine(ga.k)).market !== null) bad('a fan in a guild must get market: null');
const nobody = await fan(null);
if ((await mine(nobody)).market !== null) bad('a fan with no player is not on the 自由市場 (market: null)');

/* an SS fan is placed in a 系統工會 first (#916), then leaves: he is on the 自由市場 */
const ks = await fan('SS');
if ((await mine(ks)).market !== null) bad('a fan placed in a 系統工會 must get market: null');
is('the SS fan leaves', await call(guild.leave, { k: ks }), 200);
const m0 = (await mine(ks)).market;
if (!m0) bad('a fan who left his guild must get a market block');
else {
  const seatOf = id => m0.wanted.find(w => w.id === id)?.seat;
  if (seatOf(ga.id) !== STARTER) bad(`甲團 has no SS: expected ${STARTER}, got ${seatOf(ga.id)}`);
  if (seatOf(gb.id) !== BENCH) bad(`乙團 has an SS: expected ${BENCH}, got ${seatOf(gb.id)}`);
  if (m0.wanted.some(w => w.id === gc.id)) bad('a full guild must not be listed as wanting him');
  if (!m0.wanted.some(w => w.system)) bad('the open 系統工會 must be listed too');
  if (m0.days !== 0 || m0.after !== RECOMMEND_AFTER_DAYS) bad(`days 0 / after ${RECOMMEND_AFTER_DAYS} expected, got ${m0.days} / ${m0.after}`);
  if (m0.recommend.length) bad('no 推薦球團 before RECOMMEND_AFTER_DAYS days');
  const firstBench = m0.wanted.findIndex(w => w.seat === BENCH), lastStarter = m0.wanted.map(w => w.seat).lastIndexOf(STARTER);
  if (firstBench >= 0 && lastStarter > firstBench) bad('先發 guilds must come before 板凳 ones');
}

/* one day short, then exactly RECOMMEND_AFTER_DAYS whole days later */
const setDay = d => sql.prepare('UPDATE guild_fans SET moved_day = ? WHERE agent_id = (SELECT agent_id FROM players WHERE kind = ? ORDER BY created_at DESC LIMIT 1)').run(d, 'bat');
setDay(dayOf(Date.now()) - (RECOMMEND_AFTER_DAYS - 1));
if ((await mine(ks)).market?.recommend.length) bad(`no 推薦球團 after ${RECOMMEND_AFTER_DAYS - 1} days`);
setDay(dayOf(Date.now()) - RECOMMEND_AFTER_DAYS);
const m3 = (await mine(ks)).market;
if (!m3 || m3.days !== RECOMMEND_AFTER_DAYS) bad(`days must read ${RECOMMEND_AFTER_DAYS}, got ${m3?.days}`);
const rec = m3?.recommend || [];
if (rec.length !== RECOMMEND_MAX) bad(`expected ${RECOMMEND_MAX} 推薦球團 (4 open fan guilds), got ${rec.length}`);
if (rec.some(r => r.system)) bad('a 系統工會 must never be recommended');
if (rec.some(r => r.id === gc.id)) bad('a full guild must never be recommended');
if (rec[0]?.seat !== STARTER) bad('the first 推薦球團 must offer a 先發 seat');
if (rec.findIndex(r => r.id === gb.id) !== -1 && rec.findIndex(r => r.id === gb.id) < rec.findIndex(r => r.id === ga.id)) bad('乙團 (板凳) must not come before 甲團 (先發)');
if (/[0-9a-f]{64}/.test(JSON.stringify(m3))) bad('the market block must not show an agent id');

/* one tap joins; then he is off the 自由市場 */
if (rec[0]) {
  is('one tap joins the first 推薦球團', await call(guild.join, { k: ks, body: { guild: rec[0].id } }), 200);
  if ((await mine(ks)).market !== null) bad('after joining, market must be null');
}

if (problems.length) { console.error(problems.map(p => 'FAIL ' + p).join('\n')); process.exit(1); }
console.log('guild_market: ok');
