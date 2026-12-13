/* Signing a 自由市場 player (#1001 item 5; the 系統 filler side of the same POST /api/guild/sign is tests/guild_sign.check.mjs, #1040): the real handlers of functions/lib/guild.js (sign) and agents.js (list, release, reclaim) against an in-memory SQLite
 * behind the same small D1 shim as guild.check.mjs. Fails when
 *   - a call without a guild, by a member who is not the 領隊, with a bad id, or for a player nobody released (409 notsys) is accepted;
 *   - a signed player is missing from the guild's member list, still shows in the free list, or can be reclaimed / claimed while a guild holds him;
 *   - two guilds signing the same player at once do not give exactly one 200 and one 409 taken;
 *   - a guild takes more players than GUILD_SEATS (a full guild answers 409 full);
 *   - a removed player does not come back to the free list, or cannot then be signed by another guild;
 *   - a signing is not counted as a guild move (the move after GUILD_MOVES_PER_DAY answers 429 limit);
 *   - the nightly export shows him as anything but an NPC seat (npc:true), or shows an agent id.
 * Usage: node tests/guild_sign_free.check.mjs */
import { createRequire } from 'node:module';
import { CREATE } from '../league/freeagents.js';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { GUILD_MOVES_PER_DAY } from '../functions/lib/caps.js';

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
const call = async (handler, { method = 'POST', k, body, q = '' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.1.0.${++ipN}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/guild' + q, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };
const PIT = { kind: 'pit', role: 'SP', throws: 'R', build: 'power', look: { head: 3, skin: 2, hair: 5 }, points: { stuff: 66, ctrl: 62, arm: 55 }, nameDraw: 0 };
const sign = (k, pid) => call(guild.sign, { k, body: { pid } });
const freeIds = async () => (await call(agents.list, { method: 'GET', q: '?sort=ovr' })).body?.players?.filter(p => p.free).map(p => p.id) ?? [];
const found = async name => { const k = key(); is('register', await call(agents.register, { k }), 201); is('found ' + name, await call(guild.create, { k, body: { name } }), 201); return k; };

/* two released players (a fan creates a player, then lets him go) */
const released = async () => { const k = key(); is('register', await call(agents.register, { k }), 201); let c; for (let nameDraw = 0; nameDraw <= CREATE.maxNameDraw; nameDraw++) { c = await call(agents.create, { k, body: { ...PIT, nameDraw } }); if (!(c.status === 409 && c.body?.why === 'name')) break; } /* random seed: draw 0 may repeat an earlier name (#1059), take the next draw */
  is('create', c, 201); is('release', await call(agents.release, { k }), 200); return { k, pid: c.body.player.id }; };
const [p1, p2] = [await released(), await released()];
const ka = await found('甲團'), kb = await found('乙團'), kc = await found('丙團');
const kd = key(); is('register', await call(agents.register, { k: kd }), 201);

if (!(await freeIds()).includes(p1.pid)) bad('a released player must be on the free list before he is signed');
is('a fan without a guild signs', await sign(kd, p1.pid), 404, 'none');
is('no body', await call(guild.sign, { k: ka }), 400, 'invalid');
for (const id of ['', 7, null, 'x'.repeat(65)]) is(`bad id ${JSON.stringify(id)}`, await sign(ka, id), 400, 'invalid');
is('a player nobody released', await sign(ka, 'nobody'), 409, 'notsys');
is('a plain member signs', await (async () => { is('join', await call(guild.join, { k: kd, body: { guild: (await call(guild.mine, { method: 'GET', k: ka })).body.guild.id } }), 200); return sign(kd, p1.pid); })(), 403, 'leader');

const s1 = await sign(ka, p1.pid); is('the 領隊 signs a free player', s1, 200);
const view = s1.body?.guild;
if (!view || view.members.length !== 3 || view.members.filter(m => !m.leader && m.player === null).length !== 1) bad('the signed player must be a new member next to the 領隊 and the plain member');
if (/[0-9a-f]{64}/.test(JSON.stringify(s1.body))) bad('a sign answer must not show an agent id');
if ((await freeIds()).includes(p1.pid)) bad('a signed player must leave the free list');
is('another guild signs the same player', await sign(kb, p1.pid), 409, 'taken');
is('the same guild again', await sign(ka, p1.pid), 409, 'taken');
is('the former agent reclaims him', await call(agents.reclaim, { k: p1.k, body: { id: p1.pid } }), 409, 'taken');
is('a fan claims him', await call(agents.claim, { k: kd, body: { id: p1.pid } }), 409, 'taken');

/* two guilds at once: exactly one wins */
const [ra, rb] = await Promise.all([sign(kb, p2.pid), sign(kc, p2.pid)]);
const wins = [ra, rb].filter(r => r.status === 200), lost = [ra, rb].filter(r => r.status === 409 && r.body?.why === 'taken');
if (wins.length !== 1 || lost.length !== 1) bad(`two guilds signing one player: expected one 200 and one 409 taken, got ${ra.status} ${rb.status}`);
const winner = ra.status === 200 ? kb : kc, loser = winner === kb ? kc : kb;
if (sql.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE agent_id = ?1').get('free:' + p2.pid).n !== 1) bad('one player must hold exactly one member row');

/* removed: back on the list, another guild may sign him */
const wv = (await call(guild.mine, { method: 'GET', k: winner })).body.guild, ref = wv.members.find(m => !m.leader).ref;
is('the winner removes him', await call(guild.remove, { k: winner, body: { ref } }), 200);
if (!(await freeIds()).includes(p2.pid)) bad('a removed player must come back to the free list');
is('the other guild signs him now', await sign(loser, p2.pid), 200);

/* the nightly export: an NPC seat, no agent id */
const ex = await call(guild.exportPage, { method: 'GET', q: '' }), eg = ex.body?.guilds?.find(x => x.name === '甲團');
const seat = eg?.members.find(m => m.player && !m.leader);
if (!seat || seat.player.npc !== true) bad('a signed free player must export as an NPC seat (npc:true)');
if (/[0-9a-f]{64}/.test(JSON.stringify(ex.body))) bad('the export must not show an agent id');

/* seats: a guild never holds more than GUILD_SEATS (the seats are filled straight in the table: GUILD_SEATS is more than a day's moves) */
const src = sql.prepare('SELECT * FROM players WHERE pid = ?1').get(p1.pid);
const fill = n => { const row = { ...src, agent_id: `free:z${n}`, pid: `z${n}`, name: `替身${n}` }, cols = Object.keys(row); sql.prepare(`INSERT INTO players (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map(c => row[c])); return `z${n}`; };
const kf = await found('滿員團'), gF = (await call(guild.mine, { method: 'GET', k: kf })).body.guild.id;
for (let i = 1; i <= guild.GUILD_SEATS - 1; i++)   /* #1303 part 4: the playerless 領隊 takes no seat */
  sql.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, ?2, 0)').run('free:' + fill(i), gF);
is('the last seat', await sign(kf, fill(98)), 200);
is('the guild is full', await sign(kf, fill(99)), 409, 'full');
if (sql.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?1').get(gF).n !== guild.GUILD_SEATS + 1) bad('a guild must never hold more than GUILD_SEATS members (+ the playerless 領隊)');
if (sql.prepare("SELECT COUNT(*) AS n FROM guild_members WHERE agent_id = 'free:z99'").get().n) bad('a full guild must not take the player');
/* each signing is one guild move: GUILD_MOVES_PER_DAY signings, then 429 */
const kg = await found('簽約團');
for (let i = 1; i <= GUILD_MOVES_PER_DAY; i++) is(`move ${i}`, await sign(kg, fill(200 + i)), 200);
is('the move after the cap', await sign(kg, fill(300)), 429, 'limit');
if (GUILD_MOVES_PER_DAY >= guild.GUILD_SEATS) bad('this check assumes a day has fewer moves than a guild has seats');

if (problems.length) { console.error(`guild_sign_free: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('guild_sign_free: ok');
