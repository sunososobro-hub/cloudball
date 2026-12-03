/* 系統工會 (#916, #800 part 5): league/system_guild.js and the real handlers of functions/lib/guild.js against an in-memory SQLite (D1 shim of guild.check.mjs).
 * Fails when
 *   - there is not one 系統工會 per league team (its name, base, an NPC 領隊 / 總教練, the top division);
 *   - placeFan does not take the most open seats, is not the same for the same input, does not spread a tie, or seats a fan in a full guild;
 *   - the database has no 系統工會 rows, or a fan guild can take a league team's name (create or rename);
 *   - a fan with a player and no guild is not placed on GET /api/guild, a fan with no player is, or a fan who left is placed again;
 *   - a placed fan can save the lineup, rename, remove or hand over (the NPC 總教練 keeps the automatic lineup), or cannot leave or join by invite; a placed fan (he has a player) may found a guild (#1303: 409 role);
 *   - the guild page text (guildRoles) calls a 系統工會's NPC 領隊 / 總教練 "你" or a fan's own name, drops the note, or shows a fan guild's roles wrong
 *     (#1303 part 3: a fan guild with the NPC 總教練 shows 電腦總教練, never the 領隊);
 *   - the #1303 part 3 migration leaves a fan guild's 領隊 as 總教練, touches a 系統工會 or a real 總教練, or runs twice;
 *   - a 系統工會 is placed past GUILD_SEATS, or an answer shows an agent id;
 *   - a guildless fan cannot see the 系統工會 list, preview one or join one by choice, a placed fan cannot switch to another, a fan guild member sees the list,
 *     or a join by choice takes a full 系統工會, an unknown sys- id, or the one he is already in.
 * Usage: node tests/system_guild.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { TEAMS } from '../league/teams.js';
import { SYSTEM_GUILDS, TOP_DIVISION, placeFan, isSystemId, isSystemName, guildRoles, NPC_LEADER_TEXT, NPC_COACH_TEXT, SYSTEM_NOTE, NPC_COACH, isNpcRole } from '../league/system_guild.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);

/* pure part */
if (SYSTEM_GUILDS.length !== TEAMS.length) bad('one 系統工會 per league team');
for (const [i, g] of SYSTEM_GUILDS.entries()) {
  const t = TEAMS[i];
  if (g.name !== t.name || g.base !== t.id || !isSystemId(g.id) || g.division !== TOP_DIVISION) bad(`${g.id}: name / base / id / division off`);
  if (!/^npc:/.test(g.leader) || g.leader !== g.coach) bad(`${g.id}: 領隊 and 總教練 must be the NPC`);
}
if (isSystemId('abcdef012345') || !isSystemName(` ${TEAMS[0].name} `) || isSystemName('雲端隊')) bad('isSystemId / isSystemName off');
const nm = m => (m && m.player ? m.player.name : '你');
const sysView = { system: true, members: [{ me: true, leader: false, coach: false, player: { name: '小明' } }] };
const rs = guildRoles(sysView, nm);
if (rs.leader !== NPC_LEADER_TEXT || rs.coach !== NPC_COACH_TEXT || rs.note !== SYSTEM_NOTE || /你/.test(rs.leader + rs.coach)) bad('guildRoles: a 系統工會 shows NPC 領隊 / 總教練 and the note');
const fv = { system: false, members: [{ leader: true, coach: false, me: true, player: null }, { leader: false, coach: true, me: false, player: { name: '阿華' } }] };
const rf = guildRoles(fv, nm);
if (rf.leader !== '你' || rf.coach !== '阿華' || rf.note !== '') bad('guildRoles: a fan guild shows its members, no note');
const rn = guildRoles({ system: false, npcCoach: true, members: [{ leader: true, coach: false, me: true, player: null }] }, nm);
if (rn.leader !== '你' || rn.coach !== NPC_COACH_TEXT || rn.note !== '') bad('guildRoles: a fan guild with the NPC 總教練 shows 電腦總教練 (#1303 part 3)');
if (!isNpcRole(NPC_COACH) || /^[0-9a-f]{64}$/.test(NPC_COACH) || isNpcRole('a'.repeat(64)) || isNpcRole(null)) bad('NPC_COACH must be an npc: marker and never an agent id');
const [a, b, c, d] = SYSTEM_GUILDS.map(g => g.id);
if (placeFan({ [a]: 3, [b]: 1, [c]: 2, [d]: 2 }, 10, 'x') !== b) bad('placeFan must take the guild with the most open seats');
if (placeFan({ [a]: 10, [b]: 10, [c]: 10, [d]: 10 }, 10, 'x') !== null) bad('placeFan must give null when every guild is full');
if (placeFan({ [a]: 10, [b]: 10, [c]: 10 }, 10, 'x') !== d) bad('placeFan must skip full guilds');
const spread = new Set(Array.from({ length: 40 }, (_, i) => placeFan({}, 10, 'fan' + i)));
if (spread.size < 3) bad(`a tie must spread fans over the guilds, got ${spread.size}`);
if (placeFan({}, 10, 'fan7') !== placeFan({}, 10, 'fan7')) bad('placeFan must be the same for the same input');

/* server part */
const makeDb = () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({
    bind: (...x) => stmt(text, x),
    first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }),
    all: async () => ({ results: sql.prepare(text).all(...args) }),
  });
  return { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
};
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, env, { method = 'GET', k, body, query = '' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.1.${ipN >> 8 & 255}.${++ipN & 255}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/guild' + query, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };
const db = makeDb(), env = { DB: db };
const BAT = n => ({ ...agents.systemChoice('bat', n), nameDraw: 0 });
const fan = async (n, withPlayer = true) => {
  const k = key(); is('register', await call(agents.register, env, { method: 'POST', k }), 201);
  /* a drawn name may already be taken: draw again (nameDraw 0..20) */
  if (withPlayer) { let r; for (let draw = 0; draw <= 20 && (!r || r.body?.why === 'name'); draw++) r = await call(agents.create, env, { method: 'POST', k, body: { ...BAT(n), nameDraw: draw } }); if (r.status !== 201) bad(`create player ${n}: ${r.status} ${JSON.stringify(r.body)}`); }
  return k;
};

const k0 = await fan(0, false);
const g0 = await call(guild.mine, env, { k: k0 }); is('GET, no player', g0, 200);
if (g0.body?.guild !== null) bad('a fan with no player must not be placed');
const rows = db.sql.prepare("SELECT * FROM guilds WHERE id LIKE 'sys-%' ORDER BY id").all();
if (rows.length !== TEAMS.length || rows.some(r => !SYSTEM_GUILDS.some(g => g.id === r.id && g.name === r.name && g.leader === r.leader))) bad('the database must hold one 系統工會 row per team');
is('found with a team name', await call(guild.create, env, { method: 'POST', k: k0, body: { name: TEAMS[1].name, base: TEAMS[1].id } }), 409, 'name');

const k1 = await fan(1);
const p1 = await call(guild.mine, env, { k: k1 }); is('GET, placed', p1, 200);
const sg = p1.body?.guild;
if (!sg || !sg.system || !isSystemId(sg.id) || sg.members.length !== 1 || !sg.members[0].me || sg.members[0].leader || sg.members[0].coach) bad(`a fan with a player and no guild must be placed in a 系統工會 as a plain member, got ${JSON.stringify(sg)}`);
if (sg && sg.lineup.saved !== false) bad('a 系統工會 plays the automatic lineup');
if (/[0-9a-f]{64}/.test(JSON.stringify(p1.body))) bad('an agent id must never be in an answer');
if (JSON.stringify((await call(guild.mine, env, { k: k1 })).body?.guild) !== JSON.stringify(sg)) bad('a second GET must show the same 系統工會');
is('placed fan saves a lineup', await call(guild.lineup, env, { method: 'POST', k: k1, body: { order: [8, 7, 6, 5, 4, 3, 2, 1, 0], sp: 1 } }), 403, 'coach');
is('placed fan renames', await call(guild.style, env, { method: 'POST', k: k1, body: { name: '我的隊' } }), 403, 'leader');
is('placed fan hands over', await call(guild.coach, env, { method: 'POST', k: k1, body: { ref: sg?.members[0].ref } }), 403, 'leader');

/* #1303: one account = one role: a placed fan (he has a player) cannot found a guild and keeps his 系統工會 seat; a playerless 領隊 founds one */
is('placed fan founds a guild', await call(guild.create, env, { method: 'POST', k: k1, body: { name: '球員團', base: TEAMS[0].id } }), 409, 'role');
if (db.sql.prepare("SELECT COUNT(*) AS n FROM guild_members WHERE guild_id LIKE 'sys-%'").get().n !== 1) bad('a refused founding must keep the 系統工會 seat');
const kf = await fan(9, false);
const own = await call(guild.create, env, { method: 'POST', k: kf, body: { name: '雲端隊', base: TEAMS[0].id } }); is('a playerless fan founds a guild', own, 201);
if (!own.body?.guild || own.body.guild.system || !own.body.guild.members[0]?.leader) bad('a playerless fan must be able to found his own guild and lead it');
is('rename to a team name', await call(guild.style, env, { method: 'POST', k: kf, body: { name: TEAMS[2].name } }), 409, 'name');

/* placed fans join by invite (the 系統工會 seat goes), and leaving keeps him guildless */
is('placed fan joins by invite', await call(guild.join, env, { method: 'POST', k: k1, body: { guild: own.body?.guild?.id } }), 200);
if (db.sql.prepare("SELECT COUNT(*) AS n FROM guild_members WHERE guild_id LIKE 'sys-%'").get().n) bad('joining must give up the 系統工會 seat');
const k2 = await fan(2);
if (!(await call(guild.mine, env, { k: k2 })).body?.guild?.system) bad('the second fan must be placed');
const j = await call(guild.join, env, { method: 'POST', k: k2, body: { guild: own.body?.guild?.id } }); is('second placed fan joins by invite', j, 200);
if (j.body?.guild?.id !== own.body?.guild?.id || db.sql.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?').get(own.body?.guild?.id ?? '').n !== 3 || db.sql.prepare("SELECT COUNT(*) AS n FROM guild_members WHERE guild_id LIKE 'sys-%'").get().n) bad('a join must move the placed fan, one member row each');
is('leave', await call(guild.leave, env, { method: 'POST', k: k2 }), 200);
if ((await call(guild.mine, env, { k: k2 })).body?.guild !== null) bad('a fan who left must not be placed again');

/* joining a 系統工會 by choice (#916 part 2): the list, the preview, the join, a switch */
if ((await call(guild.mine, env, { k: k1 })).body?.systemGuilds?.length !== 0) bad('a fan guild member must not get the 系統工會 list');
const left = (await call(guild.mine, env, { k: k2 })).body?.systemGuilds;
if (!Array.isArray(left) || left.length !== TEAMS.length || left.some((x, i) => x.id !== SYSTEM_GUILDS[i].id || x.name !== TEAMS[i].name || x.seats !== guild.GUILD_SEATS || x.taken !== 0)) bad(`a guildless fan must get every 系統工會 with its seats, got ${JSON.stringify(left)}`);
const pv = (await call(guild.mine, env, { k: k2, query: `?join=${b}` })).body?.invite;
if (!pv || pv.id !== b || pv.name !== TEAMS[1].name || pv.taken !== 0) bad(`?join=<系統工會> must preview it, got ${JSON.stringify(pv)}`);
is('join an unknown sys- id', await call(guild.join, env, { method: 'POST', k: k2, body: { guild: 'sys-nope' } }), 400, 'invalid');
const pick = await call(guild.join, env, { method: 'POST', k: k2, body: { guild: b } }); is('guildless fan picks a 系統工會', pick, 200);
if (pick.body?.guild?.id !== b || !pick.body.guild.system || pick.body.guild.members.length !== 1 || !pick.body.guild.members[0].me) bad('a pick must seat him in that 系統工會');
is('pick the 系統工會 he is in', await call(guild.join, env, { method: 'POST', k: k2, body: { guild: b } }), 409, 'already');
const others = (await call(guild.mine, env, { k: k2 })).body?.systemGuilds;
if (!Array.isArray(others) || others.length !== TEAMS.length - 1 || others.some(x => x.id === b)) bad('a placed fan must see the other 系統工會 only');
is('placed fan switches 系統工會', await call(guild.join, env, { method: 'POST', k: k2, body: { guild: c } }), 200);
if (db.sql.prepare('SELECT guild_id FROM guild_members WHERE guild_id LIKE \'sys-%\'').all().map(r => r.guild_id).join() !== c) bad('a switch must move his one row');
is('leave after a pick', await call(guild.leave, env, { method: 'POST', k: k2 }), 200);

/* seats: placement stops at GUILD_SEATS per 系統工會 */
const total = guild.GUILD_SEATS * TEAMS.length;
const placed = [];
for (let i = 0; i < total + 2; i++) { const k = await fan(10 + i); placed.push([k, (await call(guild.mine, env, { k })).body?.guild]); }
const per = db.sql.prepare("SELECT guild_id, COUNT(*) AS n FROM guild_members WHERE guild_id LIKE 'sys-%' GROUP BY guild_id").all();
if (per.length !== TEAMS.length || per.some(r => r.n !== guild.GUILD_SEATS)) bad(`every 系統工會 must fill to exactly GUILD_SEATS, got ${JSON.stringify(per)}`);
if (placed.slice(-2).some(([, g]) => g !== null)) bad('a fan must stay guildless when every 系統工會 is full');
is('pick a full 系統工會', await call(guild.join, env, { method: 'POST', k: placed[placed.length - 1][0], body: { guild: a } }), 409, 'full');

/* a placed fan may leave (the NPC 領隊 is never him) */
const [kp, gp] = placed[0];
if (!gp?.system) bad('the first of the seat run must be placed');
is('placed fan leaves', await call(guild.leave, env, { method: 'POST', k: kp }), 200);
if ((await call(guild.mine, env, { k: kp })).body?.guild !== null) bad('a placed fan who left must stay guildless');

/* #1303 part 3: the one-shot migration gives the NPC the 總教練 seat a fan 領隊 still holds; a 系統工會 and a real 總教練 stay as they are */
{
  const L = 'a'.repeat(64), M = 'b'.repeat(64), L2 = 'c'.repeat(64);
  db.sql.prepare("DELETE FROM meta WHERE k = 'npc_coach'").run();
  db.sql.prepare("INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES ('mig000000001', '舊團一', '', ?1, ?1, 1), ('mig000000002', '舊團二', '', ?2, ?3, 1)").run(L, L2, M);
  await agents.migrateNpcCoach(db);
  const coachOf = id => db.sql.prepare('SELECT coach FROM guilds WHERE id = ?1').get(id)?.coach;
  if (coachOf('mig000000001') !== NPC_COACH) bad('migration: a fan guild whose 領隊 is 總教練 must get the NPC 總教練');
  if (coachOf('mig000000002') !== M) bad('migration: a real member 總教練 must keep the seat');
  for (const g of SYSTEM_GUILDS) if (coachOf(g.id) !== g.coach) bad(`migration: ${g.id} must keep its own NPC`);
  db.sql.prepare("UPDATE guilds SET coach = leader WHERE id = 'mig000000001'").run();
  await agents.migrateNpcCoach(db);
  if (coachOf('mig000000001') !== L) bad('migration: it must run once per database (meta npc_coach)');
  db.sql.prepare("DELETE FROM guilds WHERE id LIKE 'mig%'").run();
}

if (problems.length) { console.error(`FAILED: ${problems.length} problem(s)`); for (const p of problems) console.error('  ' + p); process.exit(1); }
console.log(`OK system_guild: ${TEAMS.length} 系統工會 (NPC 領隊 + 總教練, top division), placement by open seats up to ${guild.GUILD_SEATS}, placed fans can join / leave but not found (#1303), a 系統工會 can be picked, team names reserved.`);
