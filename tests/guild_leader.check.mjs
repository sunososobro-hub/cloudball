/* 領隊 leaving and dissolving (#1055, #1303 part 4): the real handlers of functions/lib/guild.js (leader, leave, sign) against an in-memory SQLite behind the
 * same small D1 shim as tests/guild_sign.check.mjs. Fails when
 *   - POST /api/guild/leader (交棒領隊) answers anything but 409 role (one account = one role: every fan member owns a player) or writes anything;
 *   - the playerless 領隊's member row counts as a seat (`taken`);
 *   - a 領隊 leaving while another fan is in does not leave the guild to the NPC 領隊 (unique `npc:` marker, 電腦領隊 on the page) with the members and
 *     the 總教練 intact, or a fan's guild_members row of his survives;
 *   - the last fan leaving (only npc seats left, or nobody; also under the NPC 領隊) does not delete the guild, its lineup, every member row (the npc seats
 *     must be signable by another guild again) and free the name for a new guild;
 *   - ui/guild.js still offers 交棒領隊 / calls /leader, uses a browser dialog, or has no second-tap confirm for leaving.
 * Usage: node tests/guild_leader.check.mjs */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { guildRoles, NPC_LEADER_TEXT, npcLeaderOf } from '../league/system_guild.js';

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

const v0 = await view(ka), me = v0.members.find(m => m.me), other = v0.members.find(m => !m.me && !m.npc);
if (v0.taken !== 2 || v0.members.length !== 3) bad(`the playerless 領隊 takes no seat: expected taken 2 of 3 rows, got ${v0.taken} of ${v0.members.length}`);
const hand = (k, ref) => call(guild.leader, { k, body: { ref } });
const rows = count('guild_members', 'guild_id = ?', gid), lead0 = sql.prepare('SELECT leader FROM guilds WHERE id = ?').get(gid).leader;
is('交棒領隊 to a fan member', await hand(ka, other.ref), 409, 'role');
is('交棒領隊 by a member', await hand(kb, me.ref), 409, 'role');
if (sql.prepare('SELECT leader FROM guilds WHERE id = ?').get(gid).leader !== lead0 || count('guild_members', 'guild_id = ?', gid) !== rows) bad('a refused hand-over must write nothing');

/* the 領隊 leaves while a fan is in: the NPC takes the 領隊 seat, the members and the 總教練 stay */
is('the member takes the 總教練 seat', await call(guild.coach, { k: ka, body: { ref: other.ref } }), 200);
const lv = await call(guild.leave, { k: ka }); is('the 領隊 leaves with a fan member in', lv, 200);
if (lv.body?.guild !== null || lv.body?.dissolved || lv.body?.npcLeader !== true) bad(`the answer must say the NPC leads now: ${JSON.stringify(lv.body)}`);
const g1 = sql.prepare('SELECT leader, coach FROM guilds WHERE id = ?').get(gid);
if (!g1 || g1.leader !== npcLeaderOf(gid) || count('guild_members', 'guild_id = ?', gid) !== rows - 1) bad(`the guild must stay with the NPC 領隊 and lose only his row: ${JSON.stringify(g1)}`);
const after = await view(kb);
if (!after?.npcLeader || after.members.some(m => m.leader) || !after.members.find(m => m.me)?.coach || after.taken !== 2) bad('the members must keep their seats and the 總教練 under the NPC 領隊');
if (guildRoles(after, m => m?.player?.name || '你').leader !== NPC_LEADER_TEXT) bad(`the page must name the 電腦領隊`);
if ((await call(guild.mine, { method: 'GET', k: ka })).body?.guild !== null) bad('the old 領隊 must have no guild');
is('a member styles the NPC-led guild', await call(guild.style, { k: kb, body: { name: '新領隊團' } }), 403, 'leader');

/* the last fan out dissolves: guild, lineup, members (npc seats back in the pool), name free */
const out = await call(guild.leave, { k: kb }); is('the last fan leaves', out, 200);
if (out.body?.guild !== null || out.body?.dissolved !== true) bad('the answer must say the guild is gone');
if (count('guilds', 'id = ?', gid) || count('guild_members', 'guild_id = ?', gid) || count('guild_lineups', 'guild_id = ?', gid)) bad('a dissolved guild must leave no guild, member or lineup row');
is('another fan founds under the freed name', await call(guild.create, { k: kc, body: { name: '交棒團' } }), 201);
const gid2 = sql.prepare("SELECT id FROM guilds WHERE name = '交棒團'").get().id;
is('the freed npc seat is signable again', await call(guild.sign, { k: kc, body: { pid: filler } }), 200);
if (count('guild_members', 'agent_id = ? AND guild_id = ?', 'sys:' + filler, gid2) !== 1) bad('the freed npc seat must join the new guild');

/* a 領隊 alone with only npc seats dissolves too (no other fan) */
is('the lone 領隊 leaves', await call(guild.leave, { k: kc }), 200);
if (count('guilds', 'id = ?', gid2) || count('guild_members', 'guild_id = ?', gid2)) bad('a 領隊 with only npc seats left must dissolve the guild');

const ui = readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8');
if (ui.includes('交棒領隊') || ui.includes("'/leader'") || !ui.includes('解散球團') || !ui.includes('電腦當領隊')) bad('ui/guild.js must not offer 交棒領隊, and must warn before a leave dissolves the guild or leaves it to the 電腦領隊');
if (/\b(confirm|alert|prompt)\(/.test(ui)) bad('ui/guild.js must not use a browser dialog (second-tap confirm)');

if (problems.length) { console.error(`guild_leader: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('guild_leader: ok');
