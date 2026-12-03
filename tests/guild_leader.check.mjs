/* 領隊 hand-over and dissolving (#1055): the real handlers of functions/lib/guild.js (leader, leave, sign) against an in-memory SQLite behind the same
 * small D1 shim as tests/guild_sign.check.mjs. Fails when
 *   - a hand-over is accepted from a non-領隊, to himself, to an unknown ref, to a signed 系統球員 (npc seat), or does not move leader (#1303 part 3: the new 領隊 never holds 總教練, the NPC does);
 *   - the old 領隊 is not a plain member afterwards, or the new one cannot style the guild;
 *   - the 領隊 can leave while another fan member is in (409 handover, nothing written);
 *   - the last fan leaving (only npc seats left, or nobody) does not delete the guild, its lineup, every member row (the npc seats must be signable by
 *     another guild again) and free the name for a new guild;
 *   - ui/guild.js has no 交棒領隊 button, uses a browser dialog, or has no second-tap confirm for the last fan.
 * Usage: node tests/guild_leader.check.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';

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
  const headers = { 'CF-Connecting-IP': `10.2.0.${++ipN}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/guild', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };
const count = (t, w = '1=1', ...a) => Number(sql.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${w}`).get(...a).n);
const view = async k => (await call(guild.mine, { method: 'GET', k })).body?.guild;

const [ka, kb, kc] = [key(), key(), key()];
for (const k of [ka, kb, kc]) is('register', await call(agents.register, { k }), 201);
is('found', await call(guild.create, { k: ka, body: { name: '交棒團' } }), 201);
const gid = sql.prepare("SELECT id FROM guilds WHERE name = '交棒團'").get().id;
is('b joins', await call(guild.join, { k: kb, body: { guild: gid } }), 200);
const filler = sql.prepare("SELECT pid FROM players WHERE agent_id LIKE 'sys:%' LIMIT 1").get().pid;
is('sign an npc seat', await call(guild.sign, { k: ka, body: { pid: filler } }), 200);
sql.prepare('INSERT INTO guild_lineups (guild_id, batting, sp, saved_at) VALUES (?, ?, 0, 1)').run(gid, JSON.stringify([...guild.AUTO_LINEUP.batting]));

const v0 = await view(ka), me = v0.members.find(m => m.me), other = v0.members.find(m => !m.me && !m.npc), npc = v0.members.find(m => m.npc);
const hand = (k, ref) => call(guild.leader, { k, body: { ref } });
is('hand-over with no body', await call(guild.leader, { k: ka }), 400, 'invalid');
is('a member hands over', await hand(kb, me.ref), 403, 'leader');
is('a fan with no guild hands over', await hand(kc, me.ref), 404, 'none');
is('hand-over to himself', await hand(ka, me.ref), 404, 'member');
is('hand-over to an unknown ref', await hand(ka, 'nobody'), 404, 'member');
is('hand-over to an npc seat', await hand(ka, npc.ref), 404, 'member');
if (sql.prepare('SELECT leader FROM guilds WHERE id = ?').get(gid).leader === sql.prepare("SELECT agent_id FROM guild_members WHERE agent_id LIKE 'sys:%'").get().agent_id) bad('an npc seat became 領隊');

/* the 領隊 cannot leave while another fan is in */
const rows = count('guild_members', 'guild_id = ?', gid);
is('the 領隊 leaves with a fan member in', await call(guild.leave, { k: ka }), 409, guild.HANDOVER);
if (count('guilds', 'id = ?', gid) !== 1 || count('guild_members', 'guild_id = ?', gid) !== rows) bad('a refused leave must write nothing');

/* hand-over (#1303 part 3): the member who is 總教練 becomes 領隊, so the seat goes back to the NPC */
is('the member takes the 總教練 seat', await call(guild.coach, { k: ka, body: { ref: other.ref } }), 200);
const ho = await hand(ka, other.ref); is('hand over', ho, 200);
const after = await view(kb);
if (!after?.members.find(m => m.me)?.leader || after.members.some(m => m.coach) || after.npcCoach !== true) bad('the new 領隊 must be 領隊 and the 總教練 seat must go to the NPC');
if ((await view(ka)).members.find(m => m.me)?.leader) bad('the old 領隊 must be a plain member');
is('the old 領隊 hands over again', await hand(ka, other.ref), 403, 'leader');
is('the new 領隊 styles the guild', await call(guild.style, { k: kb, body: { name: '新領隊團' } }), 200);
is('the old 領隊 leaves as a member', await call(guild.leave, { k: ka }), 200);
if (count('guild_members', 'guild_id = ?', gid) !== rows - 1) bad('a plain leave must remove only him');

/* the last fan out dissolves: guild, lineup, members (npc seats back in the pool), name free */
const out = await call(guild.leave, { k: kb }); is('the last fan leaves', out, 200);
if (out.body?.guild !== null || out.body?.dissolved !== true) bad('the answer must say the guild is gone');
if (count('guilds', 'id = ?', gid) || count('guild_members', 'guild_id = ?', gid) || count('guild_lineups', 'guild_id = ?', gid)) bad('a dissolved guild must leave no guild, member or lineup row');
is('another fan founds under the freed name', await call(guild.create, { k: kc, body: { name: '新領隊團' } }), 201);
const gid2 = sql.prepare("SELECT id FROM guilds WHERE name = '新領隊團'").get().id;
is('the freed npc seat is signable again', await call(guild.sign, { k: kc, body: { pid: filler } }), 200);
if (count('guild_members', 'agent_id = ? AND guild_id = ?', 'sys:' + filler, gid2) !== 1) bad('the freed npc seat must join the new guild');

/* a 領隊 alone with only npc seats dissolves too (no other fan) */
is('the lone 領隊 leaves', await call(guild.leave, { k: kc }), 200);
if (count('guilds', 'id = ?', gid2) || count('guild_members', 'guild_id = ?', gid2)) bad('a 領隊 with only npc seats left must dissolve the guild');

const ui = readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8');
if (!ui.includes('交棒領隊') || !ui.includes("'/leader'") || !ui.includes('解散球團')) bad('ui/guild.js must offer 交棒領隊 and warn the last fan about dissolving');
if (/\b(confirm|alert|prompt)\(/.test(ui)) bad('ui/guild.js must not use a browser dialog (second-tap confirm)');

if (problems.length) { console.error(`guild_leader: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('guild_leader: ok');
