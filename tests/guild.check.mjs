/* Guilds (#800 part 1): the real handlers of functions/lib/guild.js against an in-memory SQLite behind the same small D1 shim as agent.check.mjs.
 * Fails when
 *   - without the DB binding, or on a production host, the guild route answers anything but 503 {"ok":false,"why":"closed"};
 *   - a call without a valid key is let in;
 *   - a name off the rules (empty, over 12 characters, markup characters, not text) or an unknown base team is accepted;
 *   - the founder is not 領隊 and the first member, or he holds 總教練 (#1303 part 3: the NPC does), or his player is missing from the member list;
 *   - a second guild of one fan, or two guilds with one name, is accepted;
 *   - an answer shows an agent id, or one fan sees another fan's guild.
 *   - (part 2) a join without a free seat or twice is accepted (#1001 part 3: a fan of another guild may move, a 領隊 may not); a leave / remove writes more than the member row;
 *     the 領隊 can leave or remove himself, a member can remove; a leaving 總教練 does not hand the seat back to the NPC; an agent id shows; a move past the daily cap is accepted.
 *   - (part 3) the lineup is saved by anyone but the 總教練, or off the rules (not nine distinct batting slots, a bad starter slot); a save is not shown back;
 *     no save plays the automatic lineup; the 領隊 hands the seat to a non-member / to himself / a member can hand it over; the new 總教練 cannot save, the 領隊 can;
 *     the seat given back to the NPC does not play the automatic lineup (view and export).
 *   - (#809 part 2) the export is not closed without the binding / on production, repeats or skips a guild across pages, shows an agent id, or writes.
 *   - (#916) a 系統工會 is missing from the export or has another base, or the nightly run does not play it as its league team's 一軍 NPCs (a member takes one seat).
 * Usage: node tests/guild.check.mjs */
import { createRequire } from 'node:module';
import { CREATE } from '../league/freeagents.js';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { TEAMS } from '../league/teams.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SYSTEM_GUILDS, isSystemId } from '../league/system_guild.js';
import { siteRoster } from '../league/site_roster.js';
import { guildNight } from '../league/guild_night.js';
import { makePlay } from '../league/tools/guild_night.mjs';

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
const key = (() => { let n = 0; return () => { let h = 0x811c9dc5, out = ''; for (let i = 0; i < 64; i++) { h = Math.imul(h ^ (n * 131 + i * 17 + 1), 0x01000193) >>> 0; out += (h >>> 8 & 255).toString(16).padStart(2, '0').slice(0, 1) + (h >>> 16 & 255).toString(16).padStart(2, '0').slice(1); } n++; return out.slice(0, 64); }; })();   /* fixed key sequence (#1495): the key is the name seed, random keys collided with league names by chance */
let ipN = 0;
const call = async (handler, env, { method = 'GET', k, body, host = HOST, q = '' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.0.0.${++ipN}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(host + '/api/guild' + q, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };

/* closed without the binding and on production */
for (const [h, method] of [[guild.mine, 'GET'], [guild.create, 'POST'], [guild.lineup, 'POST'], [guild.coach, 'POST']]) {
  const a = await call(h, {}, { method, k: key() }), b = await call(h, { DB: makeDb() }, { method, k: key(), host: 'https://cloudball-3uy.pages.dev' });
  for (const r of [a, b]) if (r.status !== 503 || r.body?.why !== 'closed') bad(`a guild route must answer 503 closed (no binding / production), got ${r.status}`);
}

const db = makeDb(), env = { DB: db };
const BASE = TEAMS[0].id, [ka, kb, kc] = [key(), key(), key()];
for (const k of [ka, kb, kc]) is('register', await call(agents.register, env, { method: 'POST', k }), 201);
is('GET without a key', await call(guild.mine, env), 401, 'key');
is('POST without a key', await call(guild.create, env, { method: 'POST', body: { name: 'x', base: BASE } }), 401, 'key');
is('GET with an unknown key', await call(guild.mine, env, { k: key() }), 401, 'unknown');

const none = await call(guild.mine, env, { k: ka }); is('GET before founding', none, 200);
if (none.body.guild !== null || 'bases' in none.body || none.body.nameMax !== guild.NAME_MAX) bad('GET before founding must give guild:null and nameMax, and no base teams to pick (#1001)');

const post = (k, body) => call(guild.create, env, { method: 'POST', k, body });
is('no body', await call(guild.create, env, { method: 'POST', k: ka }), 400, 'invalid');
for (const name of ['', '   ', 'x'.repeat(guild.NAME_MAX + 1), '<b>', 'a&b', 'a"b', "a'b", 'tab\there', 7, null])
  is(`name ${JSON.stringify(name)}`, await post(ka, { name, base: BASE }), 400, 'invalid');
if (db.sql.prepare("SELECT COUNT(*) AS n FROM guilds WHERE id NOT LIKE 'sys-%'").get().n) bad('a refused call must create nothing');

/* #1001: a base in the body (a stale page) is ignored; the new guild has no base team and holds no league team's players */
const made = await post(ka, { name: '  雲端隊  ', base: BASE }); is('found a guild', made, 201);
const g = made.body?.guild;
if (!g || g.name !== '雲端隊') bad('the name must be stored trimmed');
if (g?.base !== null) bad(`a new guild must have no base team, got ${JSON.stringify(g?.base)}`);
if (db.sql.prepare("SELECT base FROM guilds WHERE name = '雲端隊'").get()?.base !== guild.NO_BASE) bad('a new guild must store an empty base');
if (g?.members.length !== 1 || !g.members[0].leader || g.members[0].coach || g.members[0].player !== null || g.npcCoach !== true) bad('the founder must be the only member and 領隊 with no player yet; the NPC holds 總教練 (#1303 part 3)');
if ('leader' in (g || {}) || /[0-9a-f]{64}/.test(JSON.stringify(made.body))) bad('an agent id must never be in an answer');
const again = await call(guild.mine, env, { k: ka });
if (JSON.stringify({ ...again.body?.guild, pop: undefined }) !== JSON.stringify(g))   /* GET adds 球團人氣 (#1233) */
  bad('GET must show the guild just founded');
is('a second guild of one fan', await post(ka, { name: '另一隊', base: BASE }), 409, 'already');
is('a taken name', await post(kb, { name: '雲端隊', base: BASE }), 409, 'name');
if (db.sql.prepare("SELECT COUNT(*) AS n FROM guilds WHERE id NOT LIKE 'sys-%'").get().n !== 1) bad('exactly one guild must exist');
if ((await call(guild.mine, env, { k: kb })).body?.guild !== null) bad("a fan must not see another fan's guild");

/* part 2: invite link, join, leave, remove */
const INV = g.id;
const peek = await call(guild.mine, env, { k: kb, q: `?join=${INV}` });
if (peek.body?.invite?.name !== '雲端隊' || peek.body.invite.taken !== 0 ||   /* #1303 part 4: the playerless founder takes no seat */
   peek.body.invite.seats !== guild.GUILD_SEATS || peek.body.guild !== null) bad('?join must show the invite (name, seats taken) to a fan with no guild');
if (JSON.stringify(peek.body?.invite).includes('members')) bad('the invite preview must not list members');
if ((await call(guild.mine, env, { k: kb, q: '?join=zzzz' })).body?.invite !== null) bad('a bad invite code must show nothing');
const jn = (k, guildId) => call(guild.join, env, { method: 'POST', k, body: { guild: guildId } });
is('join without a body', await call(guild.join, env, { method: 'POST', k: kb }), 400, 'invalid');
is('join with a bad code', await jn(kb, 'nope'), 400, 'invalid');
is('join an unknown guild', await jn(kb, '0'.repeat(12)), 404, 'none');
const joined = await jn(kb, INV); is('join by the invite', joined, 200);
if (joined.body?.guild?.members.length !== 2 || joined.body.guild.members.filter(m => m.leader || m.coach).length !== 1) bad('the joiner must be a plain second member');
is('join twice', await jn(kb, INV), 409, 'already');
is('the founder joins his own guild', await jn(ka, INV), 409, 'already');
if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_members').get().n !== 2) bad('join must add exactly one member row (the founder + the joiner)');
if (/[0-9a-f]{64}/.test(JSON.stringify(joined.body))) bad('a join answer must not show an agent id');
const leaderView = (await call(guild.mine, env, { k: ka })).body.guild, plain = leaderView.members.find(m => !m.leader);
const refs = leaderView.members.map(m => m.ref);
if (refs.some(r => !/^[0-9a-f]{10}$/.test(r)) || new Set(refs).size !== refs.length) bad('every member needs his own ref');
const rm = (k, ref) => call(guild.remove, env, { method: 'POST', k, body: { ref } });
is('a member removes the 領隊', await rm(kb, leaderView.members.find(m => m.leader).ref), 403, 'leader');
is('the 領隊 removes himself', await rm(ka, leaderView.members.find(m => m.leader).ref), 404, 'member');
is('remove an unknown ref', await rm(ka, '0'.repeat(10)), 404, 'member');
is('交棒領隊 is gone: one account = one role (#1303 part 4)', await call(guild.leader, env, { method: 'POST', k: ka, body: { ref: plain.ref } }), 409, 'role');
is('leave with no guild', await call(guild.leave, env, { method: 'POST', k: kc }), 404, 'none');
const gone = await rm(ka, plain.ref); is('the 領隊 removes a member', gone, 200);
if (gone.body?.guild?.members.length !== 1) bad('the removed member must be gone');
if ((await call(guild.mine, env, { k: kb })).body?.guild !== null) bad('a removed fan must have no guild');
/* he is free to move at once: no cooldown. A 總教練 who leaves hands the seat back to the NPC (#1303 part 3) */
is('rejoin at once', await jn(kb, INV), 200);
db.sql.prepare('UPDATE guilds SET coach = (SELECT agent_id FROM guild_members WHERE guild_id = ?1 AND agent_id != leader) WHERE id = ?1').run(INV);
if ((await call(guild.mine, env, { k: ka })).body.guild.members.find(m => m.coach)?.leader) bad('test setup: the joiner should be 總教練');
const lv = await call(guild.leave, env, { method: 'POST', k: kb }); is('a member leaves', lv, 200);
if (lv.body?.guild !== null) bad('leave answers guild:null');
const after = (await call(guild.mine, env, { k: ka })).body.guild;
if (after.members.length !== 1 || after.members[0].coach || after.npcCoach !== true) bad('after the 總教練 leaves, the NPC must be 總教練 again (never the 領隊)');
/* #1377 B4: the server-written member log, newest first: founder join, joiner join, removed, rejoin, leave */
if (JSON.stringify(after.log?.map(e => e.kind)) !== JSON.stringify(['leave', 'join', 'remove', 'join', 'join'])) bad(`member log kinds must be leave, join, remove, join, join, got ${JSON.stringify(after.log)}`);
if (!after.log?.every(e => Number.isFinite(e.at) && 'name' in e)) bad('every log entry needs at and name');
if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_members').get().n !== 1) bad('leave must delete exactly the member row');

/* part 3: the 總教練's lineup and the hand-over of his seat */
const fresh = (await call(guild.mine, env, { k: ka })).body.guild;
const auto = [0, 1, 2, 3, 4, 5, 6, 7, 8];
if (JSON.stringify(fresh.lineup) !== JSON.stringify({ batting: auto, sp: 0, saved: false })) bad('with nothing saved the lineup must be the automatic one (saved:false)');
const save = (k, order, sp) => call(guild.lineup, env, { method: 'POST', k, body: { order, sp } });
is('lineup without a body', await call(guild.lineup, env, { method: 'POST', k: ka }), 400, 'invalid');
for (const [what, order, sp] of [['eight batters', auto.slice(1), 0], ['a repeated slot', [0, 0, 2, 3, 4, 5, 6, 7, 8], 0], ['a slot out of range', [0, 1, 2, 3, 4, 5, 6, 7, 9], 0],
  ['text slots', auto.map(String), 0], ['not a list', 'x', 0], ['sp out of range', auto, 5], ['sp negative', auto, -1], ['sp not whole', auto, 1.5], ['sp missing', auto, undefined]])
  is(`lineup with ${what}`, await save(ka, order, sp), 400, 'invalid');
if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_lineups').get().n) bad('a refused lineup must save nothing');
is('lineup with no guild', await save(kb, auto, 0), 404, 'none');
const LU = [8, 7, 6, 5, 4, 3, 2, 1, 0];
is('the 領隊 saves a lineup (the NPC is 總教練)', await save(ka, LU, 3), 403, 'coach');
is('a member joins for the hand-over', await jn(kb, INV), 200);
is('a plain member saves a lineup', await save(kb, LU, 0), 403, 'coach');
const hand = (k, ref) => call(guild.coach, env, { method: 'POST', k, body: { ref } });
const lv2 = (await call(guild.mine, env, { k: ka })).body.guild, other = lv2.members.find(m => !m.leader), mine = lv2.members.find(m => m.leader);
is('hand-over without a body', await call(guild.coach, env, { method: 'POST', k: ka }), 400, 'invalid');
is('a member hands over the seat', await hand(kb, other.ref), 403, 'leader');
is('a member gives the seat to the NPC', await hand(kb, guild.NPC_REF), 403, 'leader');
is('hand-over to nobody', await hand(ka, '0'.repeat(10)), 404, 'member');
is('the 領隊 takes the seat himself (#1303 part 3)', await hand(ka, mine.ref), 409, agents.ROLE);
const ho = await hand(ka, other.ref); is('the 領隊 hands over the seat', ho, 200);
if (!ho.body?.guild?.members.find(m => m.coach && !m.leader) || !ho.body?.guild?.members.find(m => m.leader && !m.coach) || ho.body.guild.npcCoach) bad('after the hand-over the member is 總教練 and the 領隊 stays 領隊 only');
const sv = await save(kb, LU, 3); is('the 總教練 saves a lineup', sv, 200);
if (JSON.stringify(sv.body?.guild?.lineup) !== JSON.stringify({ batting: LU, sp: 3, saved: true })) bad('the saved lineup must be shown back');
const sv2 = await save(kb, auto, 1); is('a second save replaces the first', sv2, 200);
if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_lineups').get().n !== 1 || sv2.body?.guild?.lineup.sp !== 1) bad('one row per guild, the last save wins');
is('the 領隊 saves a lineup (a member is 總教練)', await save(ka, LU, 0), 403, 'coach');
const back = await hand(ka, guild.NPC_REF); is('the 領隊 gives the seat back to the NPC', back, 200);
if (back.body?.guild?.npcCoach !== true || back.body.guild.members.some(m => m.coach)) bad('after giving the seat back the NPC is 總教練 and no member is');
if (JSON.stringify(back.body?.guild?.lineup) !== JSON.stringify({ batting: auto, sp: 0, saved: false })) bad('an NPC 總教練 plays the automatic lineup, not a save left behind');
is('the old 總教練 saves a lineup', await save(kb, LU, 0), 403, 'coach');
const again2 = await hand(ka, other.ref); is('the 領隊 hands the seat over again', again2, 200);
if (JSON.stringify(again2.body?.guild?.lineup) !== JSON.stringify({ batting: auto, sp: 1, saved: true })) bad('the saved lineup must survive the hand-overs');
/* #808: an unchanged lineup writes nothing; the save number SAVES_PER_DAY + 1 of a day is 429 limit */
{
  const { SAVES_PER_DAY } = await import('../functions/lib/caps.js');
  is('a lineup to start from', await save(kb, LU, 2), 200);
  const before = db.sql.prepare('SELECT total_changes() AS n').get().n;
  is('the same lineup again', await save(kb, LU, 2), 200);
  if (db.sql.prepare('SELECT total_changes() AS n').get().n !== before) bad('an unchanged lineup save must write nothing (no row, no counter)');
  let n = 0, last;
  for (let i = 0; i < SAVES_PER_DAY + 2; i++) { last = await save(kb, auto, i % 2 ? 4 : 3); if (last.status === 429) break; n++; }
  if (last.status !== 429 || last.body?.why !== 'limit') bad('lineup save past SAVES_PER_DAY must be 429 limit');
  if (n > SAVES_PER_DAY) bad(`${n} lineup saves accepted in one day, the cap is ${SAVES_PER_DAY}`);
  if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_lineups').get().n !== 1) bad('capped lineup saves must still be one row per guild');
}
if (/[0-9a-f]{64}/.test(JSON.stringify(ho.body))) bad('a hand-over answer must not show an agent id');
if (guild.lineupAtLock({ batting: 'not json', sp: 0 }).saved || guild.lineupAtLock({ batting: '[1,2]', sp: 0 }).saved || guild.lineupAtLock(null).saved) bad('a row that does not parse, or off the rules, must fall back to the automatic lineup');
is('the member leaves again', await call(guild.leave, env, { method: 'POST', k: kb }), 200);

/* seats: a guild takes GUILD_SEATS members next to its playerless 領隊 (#1303 part 4), the next join is refused and counts nothing in the guild */
for (let i = 0; i < guild.GUILD_SEATS; i++) db.sql.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, ?2, ?3)').run('fill' + i, INV, i);
is('a full guild', await jn(kb, INV), 409, 'full');
db.sql.prepare("DELETE FROM guild_members WHERE agent_id LIKE 'fill%'").run();

/* the daily move cap (#808): moves of one fan are counted in his guild_fans row; a leave and a join are two moves */
let capped = null;
for (let i = 0; i < 12 && !capped; i++) { const r = await call(guild.join, env, { method: 'POST', k: kb, body: { guild: INV } }); if (r.status === 429) capped = r; else await call(guild.leave, env, { method: 'POST', k: kb }); }
if (!capped || capped.body?.why !== 'limit') bad('moves past GUILD_MOVES_PER_DAY must answer 429 limit');
if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_fans').get().n > 2) bad('the counter is one row per fan, never one row per move');

/* #1303: one account = one role. A fan with a player cannot found a guild (409 role); a 領隊 cannot make a player (409 role); the founder has no player */
const PIT = { kind: 'pit', role: 'SP', throws: 'R', build: 'power', look: { head: 3, skin: 2, hair: 5 }, points: { stuff: 66, ctrl: 62, arm: 55 }, nameDraw: 0 };
/* the agent's seed is random, so draw 0 can name him like a player made earlier (409 name, ~1 in 25 runs, #1059): take the next name draw, as the page does */
const makePit = async k => { let r; for (let nameDraw = 0; nameDraw <= CREATE.maxNameDraw; nameDraw++) { r = await call(agents.create, env, { method: 'POST', k, body: { ...PIT, nameDraw } }); if (!(r.status === 409 && r.body?.why === 'name')) break; } return r; };
const kp = key(); is('register', await call(agents.register, env, { method: 'POST', k: kp }), 201);
is('create a player', await makePit(kp), 201);
const guildsBefore = db.sql.prepare('SELECT COUNT(*) AS n FROM guilds').get().n;
is('a player owner founds a guild', await post(kp, { name: '球員的團', base: BASE }), 409, agents.ROLE);
if (db.sql.prepare('SELECT COUNT(*) AS n FROM guilds').get().n !== guildsBefore) bad('a refused founding must write no guild');
if ((await call(guild.mine, env, { k: kp })).body?.hasPlayer !== true) bad('GET /api/guild must say hasPlayer for a player owner (the maker hides 創團)');
const gc = (await post(kc, { name: '十二個字十二個字十二個字', base: TEAMS[1].id })).body?.guild;
if (!gc || gc.members[0].player !== null || !gc.members[0].leader) bad('the founder must be the 領隊 with no player');
if ((await call(guild.mine, env, { k: kc })).body?.hasPlayer !== false) bad('GET /api/guild must say hasPlayer:false for a 領隊');
is('a 領隊 creates a player', await makePit(kc), 409, agents.ROLE);
if (db.sql.prepare('SELECT COUNT(*) AS n FROM players WHERE agent_id = (SELECT leader FROM guilds WHERE id = ?)').get(gc?.id ?? '').n) bad('a refused create must write no player');
/* #1303: a player create and a guild founding at the same moment (two tabs) leave exactly one role: the test sits inside each INSERT */
for (let round = 0; round < 4; round++) {
  const kr = key(); is('register', await call(agents.register, env, { method: 'POST', k: kr }), 201);
  const [pr, gr] = await Promise.all([makePit(kr), post(kr, { name: `同時${round}`, base: BASE })]);
  const leads = db.sql.prepare('SELECT COUNT(*) AS n FROM guilds WHERE name = ?').get(`同時${round}`).n;
  if ((pr.status === 201) === (gr.status === 201) || (gr.status === 201) !== (leads === 1)) bad(`two creates at once must leave exactly one role, got player ${pr.status} guild ${gr.status} (${leads} guild rows)`);
  if (![pr, gr].some(r => r.status === 409 && r.body?.why === agents.ROLE)) bad(`the losing create must answer 409 role, got ${pr.status} ${pr.body?.why} / ${gr.status} ${gr.body?.why}`);
}
/* #1303: an account that already holds both roles (dev data from before the rule) keeps both, and both reads still answer */
{
  const kl = key(); is('register', await call(agents.register, env, { method: 'POST', k: kl }), 201);
  const pl = await makePit(kl); is('create a player', pl, 201);
  const aid = db.sql.prepare('SELECT agent_id FROM players WHERE name = ?').get(pl.body?.player?.name)?.agent_id;
  db.sql.prepare("INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES ('dual00000000', '雙身份團', '', ?1, ?1, 1)").run(aid);
  db.sql.prepare("INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, 'dual00000000', 1)").run(aid);
  const gl = await call(guild.mine, env, { k: kl }), plr = await call(agents.mine, env, { k: kl });
  if (gl.body?.guild?.id !== 'dual00000000' || gl.body.hasPlayer !== true || gl.body.guild.members[0]?.player?.name !== pl.body?.player?.name) bad('a legacy dual account must still read his guild with his player and hasPlayer');
  if (plr.body?.player?.name !== pl.body?.player?.name) bad('a legacy dual account must still read his player');
}
if (gc && [...gc.name].length !== guild.NAME_MAX) bad('a name of exactly the maximum length must be accepted');

/* #1001 part 3: a fan who has a guild joins another one = he leaves the old one (one guild per fan, no cooldown); a 領隊 stays with his guild */
{
  const kd = key(); is('register', await call(agents.register, env, { method: 'POST', k: kd }), 201);
  const where = async k => (await call(guild.mine, env, { k })).body?.guild?.id ?? null;
  is('a recruit joins the first guild', await jn(kd, gc.id), 200);
  if (await where(kd) !== gc.id) bad('the recruit must be in the first guild');
  is('the recruit joins another guild', await jn(kd, INV), 200);
  if (await where(kd) !== INV) bad('the recruit must now be in the new guild');
  if ((await call(guild.mine, env, { k: kc })).body?.guild?.members.length !== 1) bad('the old guild must lose the recruit');
  if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?1').get(INV).n !== 2) bad('one guild per fan: the new guild must hold its founder + the recruit, once');
  is('the recruit joins his own guild again', await jn(kd, INV), 409, 'already');
  is('a 領隊 joins another guild', await jn(kc, INV), 409, 'leader');
  if (await where(kc) !== gc.id) bad('a refused 領隊 must stay in his guild');
  db.sql.prepare('DELETE FROM guild_members WHERE guild_id = ?1 AND agent_id NOT IN (SELECT leader FROM guilds)').run(INV);
}

/* #809 part 2: GET /api/guilds/export, public data, keyset paging, no write */
{
  const exp = async (q = '', e = env, host = HOST) => { const res = await guild.exportPage({ request: new Request(host + '/api/guilds/export' + q), env: e }); return { status: res.status, body: await res.json().catch(() => null) }; };
  for (const r of [await exp('', {}), await exp('', env, 'https://cloudball-3uy.pages.dev')]) if (r.status !== 503) bad('the export must answer 503 without the binding and on production');
  is('export, bad after', await exp('?after=nope'), 400, 'invalid');
  const before = db.sql.prepare('SELECT COUNT(*) AS n FROM guilds').get().n;
  for (let i = 0; i < guild.EXPORT_PAGE + 3; i++) db.sql.prepare('INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES (?1, ?2, ?3, ?4, ?4, 1)').run(String(i).padStart(12, '0').replace(/./g, c => 'abcdef0123'[+c % 10]).slice(0, 12).replace(/^./, 'f'), 'N' + i, BASE, 'L' + i);
  const total = before + guild.EXPORT_PAGE + 3, seen = [];
  let q = '', pages = 0, next;
  do { const r = await exp(q); is('export page', r, 200); pages++; seen.push(...r.body.guilds); next = r.body.next; q = '?after=' + next; if (r.body.guilds.length > guild.EXPORT_PAGE) bad('a page holds more than EXPORT_PAGE guilds'); } while (next && pages < 10);
  if (seen.length !== total || new Set(seen.map(x => x.id)).size !== total) bad(`the pages must list every guild exactly once, got ${seen.length} of ${total}`);
  if (seen.some((x, i) => i && seen[i - 1].id >= x.id)) bad('guilds must come in id order');
  if (/[0-9a-f]{64}|agent|ref/.test(JSON.stringify(seen.map(x => ({ ...x, id: 0 }))))) bad('the export must show no agent id or member ref');
  /* #918 part 10: every guild exports its saved starter slot (0 = nothing saved); the saved one (above, sp 1) shows up */
  if (seen.some(x => !Number.isInteger(x.sp) || x.sp < 0 || x.sp >= guild.ROTATION_SLOTS)) bad('every exported guild must carry sp 0..ROTATION_SLOTS-1');
  /* #1303 part 3: a guild whose 總教練 is the NPC exports as unsaved (automatic lineup, sp 0), whatever row a past 總教練 left */
  const NPC_LED = "SELECT 1 FROM guilds g WHERE g.id = l.guild_id AND g.coach LIKE 'npc:%'";
  if (!db.sql.prepare(`SELECT COUNT(*) AS n FROM guild_lineups l WHERE EXISTS (${NPC_LED})`).get().n) bad('test setup: a saved lineup under an NPC 總教練 should exist');
  for (const x of seen.filter(x => db.sql.prepare(`SELECT 1 AS x FROM guild_lineups l WHERE l.guild_id = ?1 AND EXISTS (${NPC_LED})`).get(x.id))) if ('bo' in x || x.sp !== 0) bad(`guild ${x.id}: an NPC 總教練 must export the automatic lineup`);
  { const lr = db.sql.prepare(`SELECT guild_id, batting FROM guild_lineups l WHERE NOT EXISTS (${NPC_LED})`).all();   /* #918 part 11: a saved batting order exports as bo, an unsaved one has no bo */
    for (const x of seen) { const r = lr.find(y => y.guild_id === x.id); if (r ? JSON.stringify(x.bo) !== r.batting : 'bo' in x) bad(`guild ${x.id}: bo must be the saved batting order only`); } }
  const spRows = db.sql.prepare(`SELECT guild_id, sp FROM guild_lineups l WHERE NOT EXISTS (${NPC_LED})`).all();
  for (const r of spRows) if (seen.find(x => x.id === r.guild_id)?.sp !== r.sp) bad('a saved starter must export as the guild sp');
  const mine = seen.find(x => x.id === INV);
  if (!mine || mine.members.length !== 1 || !mine.members[0].leader || mine.members[0].coach || mine.settings !== null) bad('a guild must list its members with the leader / coach flags (the NPC 總教練 is no member) and settings null');
  /* #916: every 系統工會 is in the export with its league team as base, and the nightly run plays it as that team's 一軍 NPCs
   * (no member = the team's own roster, byte for byte; a member takes one seat, the rest stay NPCs; only members get lines) */
  const sysEx = seen.filter(x => isSystemId(x.id));
  if (sysEx.map(x => `${x.id}>${x.base}`).sort().join() !== SYSTEM_GUILDS.map(g => `${g.id}>${g.base}`).sort().join()) bad(`the export must list every 系統工會 with its team as base, got ${sysEx.map(x => x.id).join()}`);
  const sitePlayers = JSON.parse(readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'));
  const night = makePlay(sitePlayers);
  for (const x of sysEx) {
    const team = siteRoster(sitePlayers, x.base, 1), empty = night.rosterOf({ ...x, members: [] });
    if (JSON.stringify(empty) !== JSON.stringify(team)) bad(`${x.id} with no member must play its league team's 一軍 roster`);
    const seat = 2, one = night.rosterOf({ ...x, members: [{ leader: false, coach: false, player: { name: '系統測試', kind: 'bat', ovr: 70, pos: team.bat[seat].pos } }] });
    const diff = one.bat.map((b, i) => (JSON.stringify(b) === JSON.stringify(team.bat[i]) ? -1 : i)).filter(i => i >= 0);
    if (diff.join() !== String(seat) || one.bat[seat].name !== '系統測試' || JSON.stringify(one.pit) !== JSON.stringify(team.pit)) bad(`${x.id}: a member must take exactly his seat, the other NPCs stay (changed seats ${diff.join()})`);
  }
  if (sysEx.length >= 2) {
    const files = guildNight({ exp: { guilds: sysEx }, date: '2026-12-01', commit: 'abc1234', season: 1, night: 0, prev: {}, ...night });
    const nf = JSON.parse(files['league/site/guilds/night-2026-12-01.json']), who = new Set(sysEx.flatMap(x => x.members.filter(mm => mm.player).map(mm => `${x.id}:${mm.player.name}`)));
    if (nf.games.length !== Math.floor(sysEx.length / 2)) bad(`the 系統工會 must play ${Math.floor(sysEx.length / 2)} games a night, got ${nf.games.length}`);
    for (const gm of nf.games) for (const k of Object.keys(gm.lines)) if (!who.has(k)) bad(`a 系統工會 line of a non-member: ${k}`);
  }
  /* #795 part 4b: a member's stored, non-neutral 經紀人 set rides along as player.tactics (canonical); a neutral set, a set saved for an
   * earlier player, or none -> no tactics key (the export of a fan without a set is unchanged) */
  {
    const G = seen[seen.length - 1].id, put = (aid, pid, name, kind, set) => {
      db.sql.prepare("INSERT INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at) VALUES (?1, ?2, ?3, ?4, 60, '{}', '{}', 1)").run(aid, pid, name, kind);
      db.sql.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, ?2, ?3)').run(aid, G, name.length);
      if (set !== undefined) db.sql.prepare('INSERT INTO guild_saves (agent_id, agentset) VALUES (?1, ?2)').run(aid, set);
    };
    const hot = { v: 1, kind: 'bat', rows: { normal: { steal: 4, bunt: 0 } } };
    put('t1', 'p-t1', 'T一', 'bat', JSON.stringify({ pid: 'p-t1', set: hot }));
    put('t2', 'p-t2', 'T二二', 'bat', JSON.stringify({ pid: 'p-t2', set: { v: 1, kind: 'bat', rows: {} } }));
    put('t3', 'p-t3', 'T三三三', 'bat', JSON.stringify({ pid: 'p-old', set: hot }));
    put('t4', 'p-t4', 'T四四四四', 'pit');
    const r = await exp('?after=' + seen[seen.length - 2].id), gm = r.body?.guilds?.find(x => x.id === G), by = n => gm && gm.members.find(x => x.player && x.player.name === n);
    if (!gm || gm.members.length < 4) bad('the export must list the tactics test members');
    else {
      if (JSON.stringify(by('T一').player.tactics) !== JSON.stringify(hot)) bad(`a stored set must export as player.tactics, got ${JSON.stringify(by('T一').player.tactics)}`);
      for (const n of ['T二二', 'T三三三', 'T四四四四']) if ('tactics' in by(n).player) bad(`${n}: a neutral, other-player or missing set must export no tactics`);
      if (/[0-9a-f]{64}|agent|ref/.test(JSON.stringify({ ...gm, id: 0 }))) bad('the export with tactics must still show no agent id or member ref');
    }
  }
  /* #978: members carry joined (UTC day) and npc (only a code-generated seat), a guild carries idleDays (days since a fan member was seen; none for a 系統工會 / no fan) */
  {
    const GI = 'ee0000000001', today = Math.floor(Date.now() / guild.EXPORT_DAY_MS), DAY = guild.EXPORT_DAY_MS;
    db.sql.prepare('INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES (?1, ?2, ?3, ?4, ?4, 1)').run(GI, 'IdleG', BASE, 'LIdle');
    const seat = (aid, name, player, day) => {
      db.sql.prepare("INSERT INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at) VALUES (?1, ?2, ?3, 'bat', 60, ?4, '{}', 1)").run(aid, 'p-' + aid, name, player);
      db.sql.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, ?2, ?3)').run(aid, GI, 10 * DAY + 5);
      if (day != null) db.sql.prepare('INSERT INTO agent_seen (agent_id, day) VALUES (?1, ?2)').run(aid, day);
    };
    seat('i1', '閒人一', '{}', today - 3); seat('i2', '閒人二', '{}', today - 9); seat('sys:i3', '電腦三', '{"system":true}', null);
    const gi = (await exp('?after=ee0000000000')).body.guilds.find(x => x.id === GI), by = n => gi.members.find(m => m.player.name === n).player;
    if (gi.idleDays !== 3) bad(`idleDays must be days since the most recent fan member was seen (3), got ${gi.idleDays}`);
    if (by('電腦三').npc !== true || 'npc' in by('閒人一')) bad('only a code-generated seat is marked npc');
    if (by('電腦三').joined !== 10 || by('閒人一').joined !== 10) bad('player.joined must be the UTC day he took the seat');
    db.sql.prepare('DELETE FROM agent_seen WHERE agent_id = ?1').run('i1'); db.sql.prepare('DELETE FROM agent_seen WHERE agent_id = ?1').run('i2');
    const gj = (await exp('?after=ee0000000000')).body.guilds.find(x => x.id === GI);
    if (gj.idleDays !== today - 10) bad(`a fan never seen counts from the day he joined, got ${gj.idleDays}`);
    const all = (await exp('')).body.guilds.filter(x => isSystemId(x.id));
    if (all.some(x => 'idleDays' in x)) bad('a 系統工會 never exports idleDays (never dormant)');
    /* #1208 part 3: a member's 預測 locks (player.preds) export as page-level preds rows { pid, guild, d, n, pick, lockedAt, roles }; the guild objects stay as they were */
    const lock = { n: 1, pick: { id: 'win', p: 0.5, game: { opp: 'team:1', guild: GI, date: '2026-12-02', hash: '0a1b2c3d', slot: 2, sp: false, commit: 'c'.repeat(40) } }, lockedAt: 5, roles: ['coach'] };
    db.sql.prepare('UPDATE players SET player = ?2 WHERE agent_id = ?1').run('i2', JSON.stringify({ preds: { 20789: [lock, { ...lock, n: 2 }] } }));
    const pg = (await exp('?after=ee0000000000')).body, pr = (pg.preds || []).filter(x => x.guild === GI);
    if (JSON.stringify(pr.map(x => [x.pid, x.d, x.n])) !== '[["p-i2",20789,1],["p-i2",20789,2]]' || JSON.stringify(pr[0].pick) !== JSON.stringify(lock.pick) || pr[0].lockedAt !== 5 || pr[0].roles[0] !== 'coach') bad(`the export must list each lock as a preds row, got ${JSON.stringify(pr)}`);
    if (JSON.stringify(pg.guilds.find(x => x.id === GI)).includes('preds')) bad('locks must not ride inside the guild objects (the nightly lock freezes them)');
    if (pg.preds.some(x => x.pid !== 'p-i2')) bad('a member without locks must add no preds row');
    db.sql.prepare('DELETE FROM guild_members WHERE guild_id = ?1').run(GI);
    if ('idleDays' in (await exp('?after=ee0000000000')).body.guilds.find(x => x.id === GI)) bad('a guild with no member exports no idleDays');
  }
  const w = db.sql.prepare('SELECT COUNT(*) AS n FROM guild_members').get().n;
  await exp(); if (db.sql.prepare('SELECT COUNT(*) AS n FROM guild_members').get().n !== w) bad('the export must write nothing');
}

/* #800 part 8: name + colour by the 領隊 only, palette only, unchanged writes nothing, a taken name is refused */
{
  const sty = (k, body) => call(guild.style, env, { method: 'POST', k, body });
  const C = guild.GUILD_COLORS[2], [kl, km, kn] = [key(), key(), key()];
  for (const k of [kl, km, kn]) is('register', await call(agents.register, env, { method: 'POST', k }), 201);
  const founded = await post(kl, { name: '風格隊', base: BASE }); is('found for the style check', founded, 201);
  is('a member joins for the style check', await call(guild.join, env, { method: 'POST', k: km, body: { guild: founded.body?.guild?.id } }), 200);
  is('style with no body', await call(guild.style, env, { method: 'POST', k: kl }), 400, 'invalid');
  is('style with nothing to change', await sty(kl, {}), 400, 'invalid');
  is('style off the palette', await sty(kl, { color: 'red' }), 400, 'invalid');
  is('style with markup in the name', await sty(kl, { name: '<b>x' }), 400, 'invalid');
  is('style with no guild', await sty(kn, { color: C }), 404, 'none');
  is('a member styles the guild', await sty(km, { color: C }), 403, 'leader');
  const ok = await sty(kl, { name: '改名隊', color: C });
  is('the 領隊 styles the guild', ok, 200);
  if (ok.body?.guild?.name !== '改名隊' || ok.body.guild.color !== C) bad('a style change must show back the new name and colour');
  const rows = () => db.sql.prepare('SELECT COALESCE(SUM(saves_today), 0) AS n FROM guild_saves').get().n;
  const before = rows();
  is('the same style again', await sty(kl, { name: '改名隊', color: C }), 200);
  if (rows() !== before) bad('an unchanged style must write nothing (no counter bump)');
  if ((await call(guild.mine, env, { k: kl })).body?.guild?.color !== C) bad('the colour must be kept');
  is('clear the colour', await sty(kl, { color: null }), 200);
  if ((await call(guild.mine, env, { k: kl })).body?.guild?.color !== null) bad('a null colour must clear it');
  const other = key(); is('register for the name clash', await call(agents.register, env, { method: 'POST', k: other }), 201);
  is('found a second guild', await post(other, { name: '另一隊', base: BASE }), 201);
  is('rename to a taken name', await sty(other, { name: '改名隊' }), 409, 'name');
}

/* #978 part 2: 休賽 by the 領隊 only, shown in the view and the export, unchanged writes nothing, a 系統工會 cannot rest; #1308: tonight only */
{
  const rst = (k, body) => call(guild.rest, env, { method: 'POST', k, body }), [kl, km, kn] = [key(), key(), key()];
  for (const k of [kl, km, kn]) is('register', await call(agents.register, env, { method: 'POST', k }), 201);
  const founded = await post(kl, { name: '休賽隊', base: BASE }); is('found for the rest check', founded, 201);
  const id = founded.body?.guild?.id;
  is('a member joins for the rest check', await call(guild.join, env, { method: 'POST', k: km, body: { guild: id } }), 200);
  const exp = async () => {
    for (let after = ''; ;) {
      const res = await guild.exportPage({ request: new Request(HOST + '/api/guilds/export' + (after ? '?after=' + after : '')), env }), j = await res.json();
      const hit = j.guilds.find(x => x.id === id); if (hit || !j.next) return hit; after = j.next;
    }
  };
  is('rest with no body', await call(guild.rest, env, { method: 'POST', k: kl }), 400, 'invalid');
  is('rest that is not a boolean', await rst(kl, { rest: 'yes' }), 400, 'invalid');
  is('rest with no guild', await rst(kn, { rest: true }), 404, 'none');
  is('a member sets rest', await rst(km, { rest: true }), 403, 'leader');
  /* #1308 part 2a: 休賽 is tonight only. A fixed clock (Taipei = UTC+8): 18:00 is before the earliest lock export (19:15), 19:30 is after it */
  const realNow = Date.now, at = iso => { Date.now = () => Date.parse(iso); };
  try {
    at('2026-12-03T10:00:00Z');   /* 18:00 Taipei, Dec 3 */
    if ('rest' in (await exp())) bad('a guild that plays must export no rest flag');
    const on = await rst(kl, { rest: true }); is('the 領隊 sets rest', on, 200);
    if (on.body?.guild?.rest !== true) bad('the view must show rest after it is set');
    const rows = () => db.sql.prepare('SELECT COALESCE(SUM(saves_today), 0) AS n FROM guild_saves').get().n, before = rows();
    is('rest set again', await rst(kl, { rest: true }), 200);
    if (rows() !== before) bad('setting the rest it already has must write nothing (no counter bump)');
    at('2026-12-03T11:30:00Z');   /* 19:30 Taipei: tonight's lock export */
    if ((await exp())?.rest !== true) bad('a rest set before the lock must rest tonight (export rest: true)');
    at('2026-12-04T11:30:00Z');   /* the next night's export */
    if ('rest' in (await exp())) bad('a rest must be gone the next night (tonight only)');
    if ((await call(guild.mine, env, { k: kl })).body?.guild?.rest !== false) bad('the view must show rest false once that night has passed');
    const late = await rst(kl, { rest: true }); is('the 領隊 sets rest after the lock export', late, 200);   /* 19:30 Taipei, Dec 4 */
    if (late.body?.guild?.rest !== true) bad('a rest set after the lock must show in the view');
    if ('rest' in (await exp())) bad('a rest set after the lock must not rest tonight');
    at('2026-12-05T11:30:00Z');
    if ((await exp())?.rest !== true) bad('a rest set after the lock must rest the next night');
    at('2026-12-06T10:00:00Z');
    const back = await rst(kl, { rest: true }); is('rest again for a later night', back, 200);
    const off = await rst(kl, { rest: false }); is('the 領隊 clears rest', off, 200);
    at('2026-12-06T11:30:00Z');
    if (off.body?.guild?.rest !== false || 'rest' in (await exp())) bad('clearing rest must show back and leave the export');
    if ((await call(guild.mine, env, { k: kl })).body?.guild?.rest !== false) bad('mine must show rest false for a guild that plays');
    db.sql.prepare('UPDATE guilds SET rest = 1 WHERE id = ?1').run(id);   /* the old persistent switch (#978) */
    if ((await call(guild.mine, env, { k: kl })).body?.guild?.rest !== false || 'rest' in (await exp())) bad('an old rest value 1 must read as expired');
  } finally { Date.now = realNow; }
  if (SYSTEM_GUILDS.some(g => (db.sql.prepare('SELECT rest FROM guilds WHERE id = ?1').get(g.id) || {}).rest)) bad('a 系統工會 never rests');
}

if (problems.length) { console.error(`FAILED: ${problems.length} problem(s)`); for (const p of problems) console.error('  ' + p); process.exit(1); }
console.log(`OK: guild routes closed without the binding and on production, name and base rules, founder is 領隊 and the NPC is 總教練 (#1303), one guild per fan, unique names.`);
