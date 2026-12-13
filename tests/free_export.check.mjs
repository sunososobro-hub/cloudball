/* #1307 part 3a (server): GET /api/guilds/export carries guildless players' 友誼賽 locks so the nightly recompute (league/tools/pred_hits.mjs)
 * can rebuild their games. Real handlers against in-memory SQLite. Fails when
 *   - a guildless player (left his guild) who locked a 預測 has no page-level `free` entry equal to league/friendly_free.js freeExport,
 *     or his lock is not in `preds` with guild 'free-<pid>';
 *   - a guild member, a guildless player without locks, or a released ('free:<pid>') player gets a `free` entry;
 *   - a later page (?after=) repeats `free` or the guildless locks;
 *   - league/pred_hits.js locksOf does not read his lock with guildId 'free-<pid>', or POST /api/player/game drops his pick.game guild;
 *   - (part 3b) GET /api/guild of a guildless player has no `free` equal to his export entry (the browser 友誼賽 box would build another game
 *     than the night), or a guild member's GET carries one.
 * Usage: node tests/free_export.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { drawName } from '../league/freeagents.js';
import { utc8Day } from '../league/effort.js';
import { locksOf } from '../league/pred_hits.js';
import { freeExport, freeGuildId } from '../league/friendly_free.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const sql = new DatabaseSync(':memory:');
const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
  run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
const env = { DB: { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, { method = 'POST', k, body, now, path = '/api/x' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.9.${Math.floor(ipN / 250)}.${ipN++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, now });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status) => { if (r.status !== status) bad(`${what}: expected ${status}, got ${r.status} ${JSON.stringify(r.body)}`); };
const sha = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };
const fan = async () => {
  const k = key(); is('register', await call(agents.register, { k }), 201);
  const seed = sql.prepare('SELECT seed FROM agents WHERE id = ?').get(await sha(k)).seed >>> 0;
  const used = new Set(sql.prepare('SELECT name FROM players').all().map(r => r.name));
  let d = 0; while (d < 20 && used.has(drawName(seed, d))) d++;
  is('create', await call(agents.create, { k, body: { ...BAT, nameDraw: d } }), 201);
  is('seat', await call(guild.mine, { method: 'GET', k }), 200);   /* #916: seated in a 系統工會 */
  return k;
};
const pidOf = async k => sql.prepare('SELECT pid FROM players WHERE agent_id = ?').get(await sha(k)).pid;
const guildOf = async k => sql.prepare('SELECT guild_id FROM guild_members WHERE agent_id = ?').get(await sha(k))?.guild_id ?? null;
const NOW = Date.UTC(2026, 11, 3, 4), D8 = utc8Day(NOW), COMMIT = 'a'.repeat(40);
const pick = g => ({ id: 'win', p: 0.5, game: { opp: 'team:3', guild: g, date: '2026-12-03', hash: '0123abcd', slot: 1, sp: false, commit: COMMIT } });
const play = async (k, g) => is('game', await call(agents.game, { k, now: NOW, body: { pick: pick(g) } }), 200);

const kMember = await fan(), kFree = await fan(), kIdle = await fan(), kGone = await fan();
const gMember = await guildOf(kMember);
if (!gMember) bad('setup: the member was not seated in a 系統工會');
for (const k of [kFree, kIdle, kGone]) is('leave', await call(guild.leave, { k }), 200);
for (const k of [kFree, kIdle, kGone]) if (await guildOf(k)) bad('setup: a fan who left still holds a seat');
const [pFree, pGone] = [await pidOf(kFree), await pidOf(kGone)];
await play(kMember, gMember);
await play(kFree, freeGuildId(pFree));
await play(kGone, freeGuildId(pGone));
const stored = JSON.parse(sql.prepare('SELECT player FROM players WHERE pid = ?').get(pFree).player).preds?.[D8]?.[0];
if (stored?.pick?.game?.guild !== freeGuildId(pFree)) bad(`POST /api/player/game must keep a guildless pick.game guild free-<pid>, stored ${JSON.stringify(stored)}`);
is('release', await call(agents.release, { k: kGone }), 200);   /* his row moves to agent 'free:<pid>' */

const pages = [];
for (let after = ''; ;) {
  const j = await (await guild.exportPage({ request: new Request(HOST + '/api/guilds/export' + (after ? '?after=' + after : '')), env })).json();
  pages.push(j); if (!j.next) break; after = j.next;
}
const [first, ...rest] = pages;
const row = sql.prepare('SELECT name, kind, ovr, player FROM players WHERE pid = ?').get(pFree), pos = JSON.parse(row.player).pos || JSON.parse(row.player).role || null;
const want = [freeExport(pFree, { name: row.name, kind: row.kind, ovr: row.ovr, pos })];
if (JSON.stringify(first.free) !== JSON.stringify(want)) bad(`page 1 free must be exactly the guildless player with locks, got ${JSON.stringify(first.free)} want ${JSON.stringify(want)}`);
if (rest.some(p => 'free' in p)) bad('a later page must not repeat free');
const all = pages.flatMap(p => p.preds);
const fl = all.filter(x => x.pid === pFree);
if (fl.length !== 1 || fl[0].guild !== freeGuildId(pFree) || fl[0].n !== 1 || fl[0].d !== D8) bad(`his lock must ride once with guild free-<pid>, got ${JSON.stringify(fl)}`);
if (all.some(x => x.pid === pGone)) bad('a released player\'s locks must not ride as a guildless player');
const pMember = await pidOf(kMember), ml = all.filter(x => x.guild === gMember && x.pid === pMember);
if (ml.length !== 1) bad(`the member's lock must ride once under his guild, got ${JSON.stringify(ml)}`);
if (all.some(x => typeof x.guild === 'string' && x.guild.startsWith('free-') && x.pid !== pFree)) bad('only the guildless player with locks rides as free-<pid>');
const lk = locksOf(pages, D8).find(x => x.pid === pFree);
if (!lk || lk.guildId !== freeGuildId(pFree) || lk.pick?.game?.guild !== lk.guildId) bad(`locksOf must read his lock with guildId free-<pid>, got ${JSON.stringify(lk)}`);

/* part 3b: the 友誼賽 box reads his entry from GET /api/guild; it must be the export's bytes */
const gFree = await call(guild.mine, { method: 'GET', k: kFree });
if (JSON.stringify(gFree.body && gFree.body.free) !== JSON.stringify(want[0])) bad(`GET /api/guild free must equal his export entry, got ${JSON.stringify(gFree.body && gFree.body.free)}`);
const gIdle = await call(guild.mine, { method: 'GET', k: kIdle }), pIdle = await pidOf(kIdle);
if (!gIdle.body || !gIdle.body.free || gIdle.body.free.id !== freeGuildId(pIdle)) bad(`a guildless player without locks must still get his free entry, got ${JSON.stringify(gIdle.body && gIdle.body.free)}`);
const gMem = await call(guild.mine, { method: 'GET', k: kMember });
if (!gMem.body || !gMem.body.guild || 'free' in gMem.body) bad('a guild member must get his guild and no free entry');

if (problems.length) { console.error(`free_export check FAILED: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log('free_export ok: a guildless player\'s 友誼賽 locks ride in the export as free-<pid> with his freeExport entry on page 1 only; members, idle and released players do not');
