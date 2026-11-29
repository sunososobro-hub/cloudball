/* 系統 fillers signed by a 領隊 (#1040): POST /api/guild/sign and /api/guild/autofill of functions/lib/guild.js against an in-memory SQLite
 * behind the same small D1 shim as tests/guild.check.mjs. Fails when
 *   - sign is accepted from a member who is not the 領隊, for a fan's player or an unknown id, for a filler already in a guild, or into a full guild;
 *   - a signed filler is not a member row 'sys:<pid>', is not marked npc in the guild view and the export, or shows "undefined" / a missing player wrongly;
 *   - autofill is accepted from a non-領隊, does not fill to GUILD_SEATS, leaves a fielding position (FIELD_POSITIONS) open when a free filler has it,
 *     seats nobody on the mound, puts one filler in two guilds, or writes anything (even a move count) when the guild is already full;
 *   - the free-agent list does not mark a signed filler `seated` (so the recruiting view hides him), or a filler can take the 總教練 seat.
 * Usage: node tests/guild_sign.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { recruitRows } from '../league/guild_recruit.js';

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
const call = async (handler, env, { method = 'GET', k, body, path = '/api/guild', q = '' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.0.1.${++ipN}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + path + q, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };

const db = makeDb(), env = { DB: db }, n = sql => db.sql.prepare(sql).get().n;
const [ka, kb, kc, kd] = [key(), key(), key(), key()];
for (const k of [ka, kb, kc, kd]) is('register', await call(agents.register, env, { method: 'POST', k }), 201);
const sign = (k, pid) => call(guild.sign, env, { method: 'POST', k, body: { pid } });
const fill = k => call(guild.autofill, env, { method: 'POST', k, body: {} });
const PIT = { kind: 'pit', role: 'SP', throws: 'R', build: 'normal', look: { head: 0, skin: 0, hair: 0 }, points: { stuff: 66, ctrl: 62, arm: 55 } };
/* a drawn name can clash with a filler's: try the next draw */
let made = null;
for (let d = 0; d < 5 && made?.status !== 201; d++) made = await call(agents.create, env, { method: 'POST', k: kd, body: { ...PIT, nameDraw: d } });
is('a fan makes his own player', made, 201);
const fanPid = db.sql.prepare("SELECT pid FROM players WHERE agent_id NOT LIKE 'sys:%' AND agent_id NOT LIKE 'free:%'").get()?.pid;

is('found A', await call(guild.create, env, { method: 'POST', k: ka, body: { name: 'A團' } }), 201);
is('found C', await call(guild.create, env, { method: 'POST', k: kc, body: { name: 'C團' } }), 201);
const gA = db.sql.prepare("SELECT id FROM guilds WHERE name = 'A團'").get().id, gC = db.sql.prepare("SELECT id FROM guilds WHERE name = 'C團'").get().id;
is('b joins A', await call(guild.join, env, { method: 'POST', k: kb, body: { guild: gA } }), 200);

const fillers = db.sql.prepare("SELECT pid, kind, player FROM players WHERE agent_id LIKE 'sys:%' ORDER BY pid").all();
const f1 = fillers.find(f => f.kind === 'pit').pid;
is('sign with no body', await call(guild.sign, env, { method: 'POST', k: ka }), 400, 'invalid');
is('sign a non-text id', await call(guild.sign, env, { method: 'POST', k: ka, body: { pid: 7 } }), 400, 'invalid');
is('sign by a member who is not the 領隊', await sign(kb, f1), 403, 'leader');
is('sign by a fan with no guild', await sign(kd, f1), 404, 'none');
is("sign a fan's player", await sign(ka, fanPid), 409, 'notsys');
is('sign an unknown id', await sign(ka, 'nobody'), 409, 'notsys');
if (n("SELECT COUNT(*) AS n FROM guild_members WHERE agent_id LIKE 'sys:%'")) bad('a refused sign must seat nobody');

const s1 = await sign(ka, f1); is('the 領隊 signs a filler', s1, 200);
if (db.sql.prepare('SELECT guild_id FROM guild_members WHERE agent_id = ?').get('sys:' + f1)?.guild_id !== gA) bad("a signed filler must be the member row 'sys:<pid>' of the guild");
const npcA = (s1.body?.guild?.members || []).filter(m => m.npc);
if (npcA.length !== 1 || !npcA[0].player || !npcA[0].player.pos || !Number.isFinite(npcA[0].player.ovr) || npcA[0].me || npcA[0].leader || npcA[0].coach) bad(`the signed filler must show as one npc member with name, position and overall: ${JSON.stringify(npcA)}`);
if (/undefined/.test(JSON.stringify(s1.body))) bad('the guild view must not carry "undefined"');
is('another 領隊 signs the same filler', await sign(kc, f1), 409, 'taken');
is('the same filler twice', await sign(ka, f1), 409, 'taken');
is('a filler cannot take the 總教練 seat', await call(guild.coach, env, { method: 'POST', k: ka, body: { ref: npcA[0]?.ref } }), 404, 'member');

/* autofill: leader only; C (the 領隊 alone, no player) is filled to GUILD_SEATS, every fielding position first, a pitcher, nobody from A */
is('autofill by a non-領隊', await fill(kb), 403, 'leader');
is('autofill by a fan with no guild', await fill(kd), 404, 'none');
const fc = await fill(kc); is('autofill C', fc, 200);
const seatsC = n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gC}'`);
if (seatsC !== guild.GUILD_SEATS || fc.body?.signed !== guild.GUILD_SEATS - 1) bad(`autofill must fill C to ${guild.GUILD_SEATS}, got ${seatsC} (signed ${fc.body?.signed})`);
const posC = new Set((fc.body?.guild?.members || []).filter(m => m.npc && m.player?.kind === 'bat').map(m => m.player.pos));
const missing = guild.FIELD_POSITIONS.filter(p => !posC.has(p));
if (missing.length) bad(`autofill must cover every fielding position first, missing ${missing.join(' ')}`);
if (!(fc.body?.guild?.members || []).some(m => m.player?.kind === 'pit')) bad('autofill must seat a pitcher');
if (n("SELECT COUNT(*) AS n FROM guild_members WHERE agent_id = 'sys:" + f1 + "'") !== 1) bad('a filler must sit in one guild only');
const movesC = () => db.sql.prepare("SELECT moves_today AS n FROM guild_fans f JOIN guilds g ON g.leader = f.agent_id WHERE g.id = ?").get(gC)?.n;
const before = movesC(), again = await fill(kc); is('autofill a full guild', again, 200);
if (again.body?.signed !== 0 || n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gC}'`) !== guild.GUILD_SEATS || movesC() !== before) bad('autofill of a full guild must write nothing');
const free = db.sql.prepare("SELECT pid FROM players p WHERE agent_id LIKE 'sys:%' AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.agent_id = p.agent_id)").get()?.pid;
if (!free) bad('the fixture needs a free filler left'); else is('sign into a full guild', await sign(kc, free), 409, 'full');

/* A fills too (what is left); nobody sits twice, the export marks every filler seat npc, the free-agent list marks them seated */
const fa = await fill(ka); is('autofill A', fa, 200);
if (n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gA}'`) !== guild.GUILD_SEATS) bad('autofill must fill A to GUILD_SEATS while fillers are free');
if (n('SELECT COUNT(*) AS n FROM guild_members') !== n('SELECT COUNT(DISTINCT agent_id) AS n FROM guild_members')) bad('one player in two guilds');
const ex = await call(guild.exportPage, env, { path: '/api/guilds/export' }); is('export', ex, 200);
const exC = (ex.body?.guilds || []).find(x => x.id === gC);
if (!exC || exC.members.filter(m => m.player?.npc).length !== guild.GUILD_SEATS - 1) bad('the export must mark every signed filler npc');
const list = await call(agents.list, env, { path: '/api/freeagents' }), seated = (list.body?.players || []).filter(p => p.seated).length;
/* the list is one page (#1048: the refilled pool is longer than a page): every seated row is a signed filler, and every listed signed filler is seated */
const signedIds = new Set(db.sql.prepare("SELECT substr(agent_id, 5) AS id FROM guild_members WHERE agent_id LIKE 'sys:%'").all().map(r => r.id));
if (!seated || (list.body?.players || []).some(p => !!p.seated !== signedIds.has(p.id) || (p.seated && !p.player?.system))) bad(`the free-agent list must mark exactly the signed fillers seated, got ${seated}`);
const seatedIds = new Set((list.body?.players || []).filter(p => p.seated).map(p => p.id));
if (!seatedIds.size || recruitRows(list.body?.players, fa.body?.guild, '').some(r => seatedIds.has(r.id))) bad('the recruiting view must list no seated filler');

/* a signed filler whose row is gone (claimed / replaced) shows as an npc member with no player, never "undefined" */
db.sql.prepare('DELETE FROM players WHERE pid = ?').run(f1);
const gone = await call(guild.mine, env, { k: ka });
if (!(gone.body?.guild?.members || []).some(m => m.npc && m.player === null) || /undefined/.test(JSON.stringify(gone.body))) bad('a gone filler must show as an npc member with player null');

if (problems.length) { console.error(`guild_sign: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('guild_sign: ok');
