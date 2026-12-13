/* #1303 part 5a: a 領隊 without a player locks team 預測 of his guild's 友誼賽 (POST /api/guild/pred, guild_saves.preds, league/effort.js leadLock).
 * Fails when:
 *   - a playerless 領隊 cannot lock a team pick, or the answer has no { n, round };
 *   - a batter / starter pick, a 4th lock in one UTC+8 day, a member, a fan with no guild or a 領隊 who still has a player can lock;
 *   - the lock writes anything but his one guild_saves row, or a refused lock writes at all;
 *   - the export does not carry his locks as pid lead:<guild> with roles ['leader'], or carries them twice;
 *   - leadLock is not pure / deterministic, keeps days older than PRED_KEEP_DAYS, or numbers locks wrong;
 *   - an old guild_saves table without the preds column is not migrated;
 *   - (part 5b) GET /api/guild does not give the playerless 領隊 his lock count today (leadGames), or gives one to anyone else.
 * Usage: node tests/lead_pred.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { TEAMS } from '../league/teams.js';
import { leadOnly } from '../ui/friendly_pick.js';
import { leadLock, LEAD_PICK, PRED_KEEP_DAYS, EFFORT_GAMES_FULL, lockRound } from '../league/effort.js';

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
const call = async (handler, env, { method = 'GET', k, body, path = '/api/guild' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.1.0.${++ipN % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };

/* pure part */
{
  const day8 = 20000, at = 1.7e12, win = { id: 'win', p: 0.55 };
  const a = leadLock(null, { day8, pick: win, lockedAt: at }), b = leadLock(null, { day8, pick: win, lockedAt: at });
  if (JSON.stringify(a) !== JSON.stringify(b)) bad('leadLock: same input must give the same output');
  if (!a.changed || a.lock.n !== 1 || JSON.stringify(a.lock.roles) !== '["leader"]' || a.preds[day8].length !== 1) bad(`leadLock: first lock wrong ${JSON.stringify(a)}`);
  let cur = a.preds;
  for (let i = 2; i <= EFFORT_GAMES_FULL; i++) { const c = leadLock(cur, { day8, pick: { id: 'runs-over-7.5', p: 0.5 }, lockedAt: at + i }); if (c.lock?.n !== i) bad(`leadLock: lock ${i} numbered ${c.lock?.n}`); cur = c.preds; }
  if (leadLock(cur, { day8, pick: win, lockedAt: at }).changed) bad(`leadLock: lock ${EFFORT_GAMES_FULL + 1} in one day must change nothing`);
  for (const id of ['hit', 'no-hit', 'tb2', 'hr', 'k-over-5', 'ra-max-2']) if (LEAD_PICK.test(id) || leadLock(null, { day8, pick: { id, p: 0.5 }, lockedAt: at }).changed) bad(`leadLock: ${id} is not a team pick`);
  for (const id of ['win', 'lose', 'runs-over-8.5', 'runs-under-9']) if (!LEAD_PICK.test(id)) bad(`leadLock: ${id} is a team pick`);
  const later = leadLock(cur, { day8: day8 + PRED_KEEP_DAYS, pick: win, lockedAt: at });
  if (day8 in later.preds || later.lock.n !== 1) bad('leadLock: a day older than PRED_KEEP_DAYS must be dropped and a new day starts at 1');
  const kept = leadLock(cur, { day8: day8 + 1, pick: win, lockedAt: at });
  if (!(day8 in kept.preds)) bad('leadLock: yesterday must stay for the nightly export');
}

/* routes */
const db = makeDb(), env = { DB: db }, BASE = TEAMS[0].id;
const [kl, km, kn] = [key(), key(), key()];
for (const k of [kl, km, kn]) is('register', await call(agents.register, env, { method: 'POST', k }), 201);
const founded = await call(guild.create, env, { method: 'POST', k: kl, body: { name: '預測隊', base: BASE } }); is('a playerless fan founds a guild', founded, 201);
const gid = founded.body?.guild?.id;
const pr = (k, pick) => call(guild.pred, env, { method: 'POST', k, body: pick === undefined ? undefined : { pick }, path: '/api/guild/pred' });
const total = () => db.sql.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().reduce((s, t) => s + db.sql.prepare(`SELECT COUNT(*) AS n FROM "${t.name}"`).get().n, 0);
const predsRow = () => db.sql.prepare('SELECT s.preds FROM guild_saves s JOIN agents a ON a.id = s.agent_id WHERE s.agent_id = (SELECT leader FROM guilds WHERE id = ?1)').get(gid)?.preds ?? null;

is('no key', await call(guild.pred, env, { method: 'POST', body: { pick: { id: 'win', p: 0.5 } }, path: '/api/guild/pred' }), 401, 'key');
is('no pick', await pr(kl), 400, 'invalid');
is('a pick out of range', await pr(kl, { id: 'win', p: 0.01 }), 400, 'invalid');
is('a fan with no guild', await pr(kn, { id: 'win', p: 0.5 }), 404, 'none');

/* #1303 part 5b: GET /api/guild tells the playerless 領隊 his locks today (leadGames), so the box draws slate game n + 1 */
const lg = async k => (await call(guild.mine, env, { k })).body;
{ const g0 = await lg(kl); if (!leadOnly(g0?.guild, g0?.hasPlayer)) bad('the guild page must put the playerless 領隊 in lead-only mode (ui/friendly_pick.js leadOnly)');
  if (g0?.leadGames !== 0 || g0?.hasPlayer !== false) bad(`a fresh 領隊 must read leadGames 0, hasPlayer false, got ${JSON.stringify({ leadGames: g0?.leadGames, hasPlayer: g0?.hasPlayer })}`); }
{ const gn = await lg(kn); if (gn?.leadGames !== null) bad(`a fan who leads nothing must get leadGames null, got ${gn?.leadGames}`); }
const before = total();
const r1 = await pr(kl, { id: 'win', p: 0.55 }); is('the 領隊 locks 勝', r1, 200);
if (r1.body?.locked !== true || r1.body?.n !== 1 || !Number.isInteger(r1.body?.round)) bad(`the first lock must answer locked, n 1 and a round, got ${JSON.stringify(r1.body)}`);
if (total() - before > 1) bad(`a lock must add at most his one guild_saves row, added ${total() - before}`);
const r2 = await pr(kl, { id: 'runs-under-8.5', p: 0.45 }); if (r2.body?.n !== 2) bad(`the second lock must be n 2, got ${JSON.stringify(r2.body)}`);
const snap = predsRow();
const hit = await pr(kl, { id: 'hit', p: 0.5 }); is('a batter pick', hit, 200);
if (hit.body?.locked !== false || predsRow() !== snap) bad('a batter pick must lock nothing and write nothing');
const r3 = await pr(kl, { id: 'lose', p: 0.45 }); if (r3.body?.n !== 3) bad(`the third lock must be n 3, got ${JSON.stringify(r3.body)}`);
{ const g3 = await lg(kl); if (g3?.leadGames !== 3) bad(`after 3 locks GET must say leadGames 3, got ${g3?.leadGames}`); }
const at3 = predsRow(), r4 = await pr(kl, { id: 'win', p: 0.55 });
if (r4.body?.locked !== false || predsRow() !== at3) bad(`lock ${EFFORT_GAMES_FULL + 1} in a day must lock nothing and write nothing`);

/* a 系統工會 member (every fan with a player is seated in one, #916) is not a 領隊 */
const MEMBER = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 } };
let mk;   /* a name already taken is skipped by drawing on, as the site does */
for (let nameDraw = 0; nameDraw <= 999; nameDraw++) { mk = await call(agents.create, env, { method: 'POST', k: km, body: { ...MEMBER, nameDraw }, path: '/api/player' }); if (!(mk.status === 409 && mk.body?.why === 'name')) break; }
if (mk.status !== 201) bad(`member create: ${mk.status} ${JSON.stringify(mk.body)}`);
if (mk.status === 201) {
  await call(guild.mine, env, { k: km });
  const m = await pr(km, { id: 'win', p: 0.5 });
  const mg = await lg(km); if (mg?.leadGames !== null) bad(`a member with a player must get leadGames null, got ${mg?.leadGames}`);
  if (m.status === 200) bad(`a fan who is not a 領隊 must not lock a guild 預測, got ${m.status} ${JSON.stringify(m.body)}`);
}
/* legacy dual role: a 領隊 who still has a player locks through /api/player/game */
db.sql.prepare("UPDATE players SET agent_id = (SELECT leader FROM guilds WHERE id = ?1) WHERE agent_id = (SELECT id FROM agents WHERE id <> (SELECT leader FROM guilds WHERE id = ?1) AND id IN (SELECT agent_id FROM players) LIMIT 1)").run(gid);
const dual = db.sql.prepare('SELECT COUNT(*) AS n FROM players WHERE agent_id = (SELECT leader FROM guilds WHERE id = ?1)').get(gid).n;
if (!dual) bad('the legacy dual-role case was not set up');
if (dual) {
  is('a 領隊 who still has a player', await pr(kl, { id: 'win', p: 0.5 }), 409, 'role');
  db.sql.prepare("UPDATE players SET agent_id = 'free:moved' WHERE agent_id = (SELECT leader FROM guilds WHERE id = ?1)").run(gid);
}

/* export: his locks ride as pid lead:<guild>, roles leader, once each */
const rows = [];
for (let after = ''; ;) {
  const j = await (await guild.exportPage({ request: new Request(HOST + '/api/guilds/export' + (after ? '?after=' + after : '')), env })).json();
  rows.push(...j.preds); if (!j.next) break; after = j.next;
}
const mine = rows.filter(x => x.guild === gid);
if (mine.length !== 3 || mine.some(x => x.pid !== guild.LEAD_PID(gid) || JSON.stringify(x.roles) !== '["leader"]')) bad(`the export must carry his 3 locks as ${guild.LEAD_PID(gid)} with roles leader, got ${JSON.stringify(mine)}`);
if (JSON.stringify(mine.map(x => [x.n, x.pick.id])) !== JSON.stringify([[1, 'win'], [2, 'runs-under-8.5'], [3, 'lose']])) bad(`export locks in the wrong order: ${JSON.stringify(mine)}`);
if (mine.some(x => x.lockedAt !== undefined && lockRound(x.lockedAt) < 1)) bad('a lock time must give a drand round');

/* migration: a guild_saves table made before part 5 */
{
  const odb = makeDb();
  odb.sql.exec('CREATE TABLE guild_saves (agent_id TEXT PRIMARY KEY, saved_day INTEGER NOT NULL DEFAULT 0, saves_today INTEGER NOT NULL DEFAULT 0, agentset TEXT)');
  odb.sql.exec("INSERT INTO guild_saves (agent_id, saves_today) VALUES ('old', 2)");
  is('register (old table)', await call(agents.register, { DB: odb }, { method: 'POST', k: key() }), 201);
  const cols = odb.sql.prepare("SELECT name FROM pragma_table_info('guild_saves')").all().map(r => r.name);
  if (!cols.includes('preds')) bad('an old guild_saves table must get the preds column');
  if (odb.sql.prepare("SELECT saves_today AS n FROM guild_saves WHERE agent_id = 'old'").get()?.n !== 2) bad('the migration must keep the old rows');
}

if (problems.length) { console.error(`lead_pred check FAILED: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`lead_pred check ok: a playerless 領隊 locks up to ${EFFORT_GAMES_FULL} team picks a day in his guild_saves row, refusals write nothing, the export carries them as lead:<guild>, old table migrated`);
