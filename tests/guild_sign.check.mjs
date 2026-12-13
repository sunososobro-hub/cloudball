/* 系統 fillers signed by a 領隊 (#1040): POST /api/guild/sign and /api/guild/autofill of functions/lib/guild.js against an in-memory SQLite
 * behind the same small D1 shim as tests/guild.check.mjs. Fails when
 *   - sign is accepted from a member who is not the 領隊, for a fan's player or an unknown id, for a filler already in a guild, or into a full guild;
 *   - a signed filler is not a member row 'sys:<pid>', is not marked npc in the guild view and the export, or shows "undefined" / a missing player wrongly;
 *   - autofill is accepted from a non-領隊, does not fill to GUILD_SEATS, leaves a fielding position (FIELD_POSITIONS) open when a free filler has it,
 *     seats nobody on the mound, puts one filler in two guilds, or writes anything (even a move count) when the guild is already full;
 *   - the free-agent list does not mark a signed filler `seated` (so the recruiting view hides him), or a filler can take the 總教練 seat.
 * #1046: also fails when 創團 with recruit 'auto' does not fill the new guild to GUILD_SEATS in the same request (every fielding position, a pitcher),
 * 'manual' (or no recruit) seats anyone but the founder, a bad recruit is accepted,
 * or a guild of one carries an entry gate (#1308: none); and when ui/guild.js names other seat or recruit values.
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
/* #1046: a 26-seat guild needs more 系統 fillers than the seeded pool (SYSTEM_PER_KIND per kind): POOL_COPIES extra copies of each, new pid and name */
const POOL_COPIES = 2;
const growPool = db => {
  const cols = db.sql.prepare('PRAGMA table_info(players)').all().map(c => c.name), rows = db.sql.prepare("SELECT * FROM players WHERE agent_id LIKE 'sys:%'").all();
  const ins = db.sql.prepare(`INSERT INTO players (${cols}) VALUES (${cols.map(() => '?')})`);
  for (let c = 1; c <= POOL_COPIES; c++) for (const r of rows) ins.run(...cols.map(k => (k === 'agent_id' ? `sys:${r.pid}c${c}` : k === 'pid' ? `${r.pid}c${c}` : k === 'name' ? `${r.name}${c}` : r[k])));
};
const HOST = 'https://dev.cloudball-3uy.pages.dev';
/* #1760: the handlers read site files (standings.json, line shards) from HOST; the check never goes to the network. A fixed standings file and no shards
 * make the export's read budget (EXPORT_READS) end a page after one full guild, the way the live site did, so the `next` paging (#1762) is always exercised. */
const asked = [];
globalThis.fetch = async u => { asked.push(String(u)); return /\/standings\.json$/.test(new URL(u).pathname) ? new Response(JSON.stringify({ season: 1 }), { status: 200 }) : new Response('', { status: 404 }); };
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
growPool(db);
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

/* autofill: leader only; C (the 領隊 alone, no player) is filled to GUILD_SEATS, every fielding position first, a pitcher, nobody from A.
 * #1303 part 4: the playerless 領隊 takes no seat, so GUILD_SEATS fillers sit next to him (member rows = GUILD_SEATS + 1) */
is('autofill by a non-領隊', await fill(kb), 403, 'leader');
is('autofill by a fan with no guild', await fill(kd), 404, 'none');
const fc = await fill(kc); is('autofill C', fc, 200);
const seatsC = n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gC}'`);
if (seatsC !== guild.GUILD_SEATS + 1 || fc.body?.signed !== guild.GUILD_SEATS || fc.body?.guild?.taken !== guild.GUILD_SEATS) bad(`autofill must fill C to ${guild.GUILD_SEATS} seats next to the 領隊, got ${seatsC} rows (signed ${fc.body?.signed}, taken ${fc.body?.guild?.taken})`);
const posC = new Set((fc.body?.guild?.members || []).filter(m => m.npc && m.player?.kind === 'bat').map(m => m.player.pos));
const missing = guild.FIELD_POSITIONS.filter(p => !posC.has(p));
if (missing.length) bad(`autofill must cover every fielding position first, missing ${missing.join(' ')}`);
if (!(fc.body?.guild?.members || []).some(m => m.player?.kind === 'pit')) bad('autofill must seat a pitcher');
if (n("SELECT COUNT(*) AS n FROM guild_members WHERE agent_id = 'sys:" + f1 + "'") !== 1) bad('a filler must sit in one guild only');
const movesC = () => db.sql.prepare("SELECT moves_today AS n FROM guild_fans f JOIN guilds g ON g.leader = f.agent_id WHERE g.id = ?").get(gC)?.n;
const before = movesC(), again = await fill(kc); is('autofill a full guild', again, 200);
if (again.body?.signed !== 0 || n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gC}'`) !== guild.GUILD_SEATS + 1 || movesC() !== before) bad('autofill of a full guild must write nothing');
const free = db.sql.prepare("SELECT pid FROM players p WHERE agent_id LIKE 'sys:%' AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.agent_id = p.agent_id)").get()?.pid;
if (!free) bad('the fixture needs a free filler left'); else is('sign into a full guild', await sign(kc, free), 409, 'full');

/* A fills too (what is left); nobody sits twice, the export marks every filler seat npc, the free-agent list marks them seated */
const fa = await fill(ka); is('autofill A', fa, 200);
if (n(`SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = '${gA}'`) !== guild.GUILD_SEATS + 1) bad('autofill must fill A to GUILD_SEATS seats (+ the playerless 領隊) while fillers are free');
if (n('SELECT COUNT(*) AS n FROM guild_members') !== n('SELECT COUNT(DISTINCT agent_id) AS n FROM guild_members')) bad('one player in two guilds');
/* #1762: a page ends early when its site reads would pass EXPORT_READS (#1635 part 4; with the site reachable, as in CI, one guild uses ~27 of 40), `next` names
 * the last guild kept: follow it, so which of the two guilds sorts first (random ids) cannot decide the result */
const ex = await call(guild.exportPage, env, { path: '/api/guilds/export' }); is('export', ex, 200);
const exGuilds = [...(ex.body?.guilds || [])];
for (let next = ex.body?.next, hop = 0; next && hop < 10; hop++) {
  const more = await call(guild.exportPage, env, { path: '/api/guilds/export', q: '?after=' + next }); is('export next page', more, 200);
  exGuilds.push(...(more.body?.guilds || [])); next = more.body?.next;
}
const exC = exGuilds.find(x => x.id === gC);
if (!asked.some(u => new URL(u).origin === HOST)) bad('setup: the export must read its site files through the stubbed fetch');
if (!exC || exC.members.filter(m => m.player?.npc).length !== guild.GUILD_SEATS) bad('the export must mark every signed filler npc');
/* the list is one page (the pool grown for #1046 is longer): every listed filler is `seated` exactly when he holds a guild seat */
const list = await call(agents.list, env, { path: '/api/freeagents' }), inGuild = new Set(db.sql.prepare("SELECT agent_id FROM guild_members WHERE agent_id LIKE 'sys:%'").all().map(r => r.agent_id.slice(guild.FILLER_PREFIX.length)));
const wrong = (list.body?.players || []).filter(p => !!p.seated !== (!!p.player?.system && inGuild.has(p.id)));
if (wrong.length || !(list.body?.players || []).some(p => p.seated)) bad(`the free-agent list must mark exactly the signed fillers seated, wrong: ${wrong.map(p => p.id)}`);
const seatedIds = new Set((list.body?.players || []).filter(p => p.seated).map(p => p.id));
if (!seatedIds.size || recruitRows(list.body?.players, fa.body?.guild, '').some(r => seatedIds.has(r.id))) bad('the recruiting view must list no seated filler');

/* #1377 B1: a signed filler whose player row is gone (claimed by a fan) is not shown and his seat is freed: no member row, no "undefined", the guild count drops */
const seatBefore = n(`SELECT COUNT(*) AS n FROM guild_members WHERE agent_id = 'sys:${f1}'`);
db.sql.prepare('DELETE FROM players WHERE pid = ?').run(f1);
const gone = await call(guild.mine, env, { k: ka });
if (seatBefore !== 1) bad('setup: the signed filler must hold a seat before his player is gone');
if ((gone.body?.guild?.members || []).some(m => m.npc && m.player === null) || /undefined/.test(JSON.stringify(gone.body))) bad('a gone filler must not show as a member row');
if (n(`SELECT COUNT(*) AS n FROM guild_members WHERE agent_id = 'sys:${f1}'`) !== 0) bad('a gone filler\'s seat row must be deleted');
if (gone.body?.guild?.taken !== (gone.body?.guild?.members || []).filter(m => !(m.leader && !m.player)).length) bad('taken must match the shown members after a filler is gone: ' + JSON.stringify([gone.body?.guild?.taken, (gone.body?.guild?.members || []).map(m => [!!m.leader, !!m.player])]));

/* #1046: 創團 自動招募 / 手動招募 (no `ready` since #1308), on a fresh store (the one above has few free fillers left) */
{
  const db2 = makeDb(), env2 = { DB: db2 }, seats = gid => Number(db2.sql.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?').get(gid).n);
  const [ke, km, kn] = [key(), key(), key()];
  const ko = key();
  for (const k of [ke, km, kn, ko]) is('register (#1046)', await call(agents.register, env2, { method: 'POST', k }), 201);
  growPool(db2);
  const found = (k, body) => call(guild.create, env2, { method: 'POST', k, body });
  is('a recruit mode that does not exist', await found(ke, { name: '錯團', recruit: 'both' }), 400, 'invalid');
  if (Number(db2.sql.prepare('SELECT COUNT(*) AS n FROM guilds WHERE leader NOT LIKE ?').get('npc:%').n)) bad('a refused create must write no guild');
  const auto = await found(ke, { name: '自動團', recruit: guild.RECRUIT_AUTO }); is('found with 自動招募', auto, 201);
  const ga = auto.body?.guild;
  if (!ga || seats(ga.id) !== guild.GUILD_SEATS + 1 || ga.taken !== guild.GUILD_SEATS) bad(`自動招募 must fill the new guild to ${guild.GUILD_SEATS}, got ${ga && seats(ga.id)}`);
  if (ga && ga.members.filter(m => m.npc).length !== guild.GUILD_SEATS) bad('自動招募 must seat GUILD_SEATS 系統 fillers next to the playerless founder (#1303 part 4)');
  const posA = new Set((ga?.members || []).filter(m => m.npc && m.player?.kind === 'bat').map(m => m.player.pos));
  if (guild.FIELD_POSITIONS.some(p => !posA.has(p)) || !(ga?.members || []).some(m => m.player?.kind === 'pit')) bad('自動招募 must use the autofill picks (every fielding position, a pitcher)');
  const kinds = { bat: 0, pit: 0 }, roles = {};
  for (const m of ga?.members || []) if (m.player) { kinds[m.player.kind]++; roles[m.player.pos] = (roles[m.player.pos] || 0) + 1; }
  const relief = (roles.MR || 0) + (roles.RP || 0);
  /* the founder has no player of his own and takes no seat: every pitcher seat is filled, the fielders take the rest */
  if (kinds.bat !== guild.GUILD_SEATS - guild.PITCHER_SEATS || kinds.bat > guild.FIELDER_SEATS || kinds.pit !== guild.PITCHER_SEATS || roles.SP !== guild.PITCHER_GROUPS[0].seats || relief !== guild.PITCHER_GROUPS[1].seats || roles.CL !== guild.PITCHER_GROUPS[2].seats)
    bad(`自動招募 must follow the 26-man split (13 fielders, 13 pitchers: SP / relief / CL), got ${JSON.stringify({ kinds, roles })}`);
  if (ga?.seats !== guild.GUILD_SEATS || auto.body?.seats !== guild.GUILD_SEATS) bad(`a full new guild must show seats ${guild.GUILD_SEATS}: ${JSON.stringify({ seats: ga?.seats })}`);
  if (db2.sql.prepare('SELECT moves_today FROM guild_fans WHERE agent_id = (SELECT leader FROM guilds WHERE id = ?)').get(ga?.id)?.moves_today) bad('創團 must not count a move');
  const man = await found(km, { name: '手動團', recruit: guild.RECRUIT_MANUAL }); is('found with 手動招募', man, 201);
  const gm = man.body?.guild;
  if (!gm || seats(gm.id) !== 1 || gm.members.length !== 1 || !gm.members[0].leader || gm.taken !== 0) bad(`手動招募 must leave only the founder, got ${gm && seats(gm.id)}`);
  /* #1308 part 2a: no 26/26 entry gate; a guild of one plays (empty seats are stand-ins), so the view carries no `ready` flag and no refusal exists */
  if (!gm || 'ready' in gm || ['NOT_FULL', 'isReady', 'entryRefusal'].some(k => k in guild)) bad('a guild of one must have no entry gate (no ready flag, no NOT_FULL / isReady / entryRefusal)');
  const old = await found(kn, { name: '舊版團' }); is('found with no recruit (old client)', old, 201);
  if (old.body?.guild && seats(old.body.guild.id) !== 1) bad('a create without recruit must stay 手動招募');
  is('autofill the 手動招募 guild', await call(guild.autofill, env2, { method: 'POST', k: km, body: {} }), 200);
  const after = (await call(guild.mine, env2, { k: km })).body?.guild;
  if (!after || 'ready' in after) bad('an autofilled guild must carry no ready flag');
  const left = Number(db2.sql.prepare("SELECT COUNT(*) AS n FROM players p WHERE agent_id LIKE 'sys:%' AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.agent_id = p.agent_id)").get().n);
  const thin = (await found(ko, { name: '缺人團', recruit: guild.RECRUIT_AUTO })).body?.guild;
  /* #1048: a thin pool tops itself up, so 自動招募 still reaches a full roster */
  if (left >= guild.GUILD_SEATS || !thin || thin.taken !== guild.GUILD_SEATS) bad(`自動招募 with too few free fillers (${left}) must refill the pool and reach ${guild.GUILD_SEATS}, got ${thin?.taken}`);
  const pool = db2.sql.prepare("SELECT agent_id, kind, ovr, player FROM players WHERE agent_id LIKE 'sys:%'").all(), pits = pool.filter(r => r.kind === 'pit').slice(0, guild.PITCHER_SEATS);
  if (guild.autofillPicks(pool.filter(r => !pits.includes(r)), pits, guild.GUILD_SEATS).some(r => r.kind === 'pit')) bad('autofill must add no pitcher to a guild that has PITCHER_SEATS of them');
  const ui = (await import('node:fs')).readFileSync(new URL('../ui/guild.js', import.meta.url), 'utf8');
  if (!ui.includes("import { GUILD_SEATS } from '../league/guild_seats.js'") || /seats = \d|\/ ?\d+ 人|／\d/.test(ui) || !ui.includes(`RECRUIT_AUTO = '${guild.RECRUIT_AUTO}', RECRUIT_MANUAL = '${guild.RECRUIT_MANUAL}'`)) bad('ui/guild.js must take the seat count from league/guild_seats.js (no literal) and use the server recruit modes');
}

if (problems.length) { console.error(`guild_sign: ${problems.length} problem(s)\n  ` + problems.join('\n  ')); process.exit(1); }
console.log('guild_sign: ok');
