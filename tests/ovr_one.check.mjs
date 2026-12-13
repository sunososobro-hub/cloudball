/* #1635: one player, one overall. The card (GET /api/player) grows a created player on every read; the guild member list, the batting order, the
 * 友誼賽 link (`m=1~b.SS.<ovr>.<name>`) and the nightly export read the stored `players.ovr`, which used to move only with a checkpoint (every
 * CKPT_EVERY days). Real handlers against in-memory SQLite, players back-dated so they have grown. Fails when, after the fan opens his card or his
 * guild page,
 *   - his own row in GET /api/guild (member list / batting order) shows another overall than his card, or the 友誼賽 member text carries another one;
 *   - GET /api/guilds/export (what the nightly games and the 預測 rebuild read) carries another one, or a guildless player's `free` entry does
 *     (also when he opened nothing since he grew, #1635 part 5);
 *   - the stored column or an ability sort column (a_<key>) is not the card's number, or a second read writes again / changes the number;
 *   - a guild page read writes the player JSON (a checkpoint belongs to the card read; tests that move the clock by hand rely on it);
 *   - nobody in the set has grown (the check would prove nothing), no 二軍 player or no pitcher is in the set, or the checkpoint path (> CKPT_EVERY
 *     days) and the plain follow path (< CKPT_EVERY days) are not both walked.
 * Usage: node tests/ovr_one.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { drawName, DEFAULT_PLACE } from '../league/freeagents.js';
import { CKPT_EVERY } from '../league/growth.js';
import { practiceMembers, memberParam } from '../league/practice_guild.js';
import { freeGuildId } from '../league/friendly_free.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m), DAY = 86400000;
globalThis.fetch = async () => new Response('', { status: 404 });   /* no published guild nights: plain training on every read, no network */
const sql = new DatabaseSync(':memory:');
const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
  run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
const env = { DB: { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, { method = 'POST', k, body, path = '/api/x' } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.7.${Math.floor(ipN / 250)}.${ipN++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status) => { if (r.status !== status) bad(`${what}: expected ${status}, got ${r.status} ${JSON.stringify(r.body)}`); };
const sha = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const look = { head: 3, skin: 2, hair: 5 };
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };
const PIT = { kind: 'pit', role: 'SP', throws: 'R', build: 'power', look, points: { stuff: 66, ctrl: 62, arm: 55 }, nameDraw: 0 };
/* a fan with a player created `days` days ago, seated in a 系統工會 (#916) unless `leave` */
const fan = async (choice, days, leave = false) => {
  const k = key(); is('register', await call(agents.register, { k }), 201);
  const id = await sha(k), seed = sql.prepare('SELECT seed FROM agents WHERE id = ?').get(id).seed >>> 0;
  const used = new Set(sql.prepare('SELECT name FROM players').all().map(r => r.name));
  let d = 0; while (d < 20 && used.has(drawName(seed, d))) d++;
  is('create', await call(agents.create, { k, body: { ...choice, nameDraw: d } }), 201);
  is('seat', await call(guild.mine, { method: 'GET', k }), 200);
  if (leave) is('leave', await call(guild.leave, { k }), 200);
  sql.prepare('UPDATE players SET created_at = created_at - ? WHERE agent_id = ?').run(days * DAY, id);
  return { k, id, days, leave };
};
const col = f => sql.prepare(`SELECT pid, name, kind, ovr, a_con, a_stuff, player, json_extract(ratings, '$.ovr') AS born FROM players WHERE agent_id = ?`).get(f.id);
const exportAll = async () => {
  const pages = [];
  for (let after = ''; ;) {
    const j = await (await guild.exportPage({ request: new Request(HOST + '/api/guilds/export' + (after ? '?after=' + after : '')), env })).json();
    pages.push(j); if (!j.next) break; after = j.next;
  }
  return pages;
};

/* even index = the card is read first, odd = the guild page first; one player past a checkpoint on each side */
const SET = [await fan(BAT, 20), await fan(PIT, 12), await fan(BAT, CKPT_EVERY + 15), await fan(BAT, CKPT_EVERY + 4), await fan(BAT, 17, true), await fan(PIT, 9), await fan(BAT, 0)];
let grown = 0, second = 0, pits = 0, followed = 0, ckpts = 0;
for (const [i, f] of SET.entries()) {
  const before = col(f), tag = `${before.name} (${before.kind}, ${f.days} days${f.leave ? ', no guild' : ''})`;
  /* odd ones open the guild page first, even ones the card first: either way every reader must end on the card's number */
  const first = i % 2 ? await call(guild.mine, { method: 'GET', k: f.k }) : await call(agents.mine, { method: 'GET', k: f.k });
  is(`${tag}: first read`, first, 200);
  if (i % 2 && sql.prepare('SELECT player FROM players WHERE agent_id = ?').get(f.id).player !== before.player) bad(`${tag}: GET /api/guild wrote the player JSON`);
  const card = await call(agents.mine, { method: 'GET', k: f.k }), g = await call(guild.mine, { method: 'GET', k: f.k });
  is(`${tag}: card`, card, 200); is(`${tag}: guild`, g, 200);
  const ovr = card.body && card.body.player && card.body.player.ovr;
  if (!Number.isInteger(ovr)) { bad(`${tag}: the card has no overall`); continue; }
  if (ovr !== card.body.player.ratings.ovr) bad(`${tag}: the card row ovr ${ovr} is not its ratings.ovr ${card.body.player.ratings.ovr}`);
  if (ovr !== before.born) grown++;   /* against the creation number: a teammate's guild page (followGuild) may already have moved his column */
  if (card.body.player.player.place === DEFAULT_PLACE && DEFAULT_PLACE === 'second') second++;
  if (before.kind === 'pit') pits++;
  if (f.days > CKPT_EVERY) ckpts += i % 2 ? 10 : 1; else if (ovr !== before.born) followed++;
  const now = col(f);
  if (now.ovr !== ovr) bad(`${tag}: stored overall ${now.ovr}, the card shows ${ovr} (was ${before.ovr})`);
  const sortCol = before.kind === 'pit' ? ['a_stuff', 'stuff'] : ['a_con', 'con'];
  if (now[sortCol[0]] !== card.body.player.ratings[sortCol[1]]) bad(`${tag}: sort column ${sortCol[0]} ${now[sortCol[0]]}, the card shows ${card.body.player.ratings[sortCol[1]]}`);
  if (f.leave) {
    const free = g.body && g.body.free, p = free && free.members && free.members[0] && free.members[0].player;
    if (!p || p.ovr !== ovr) bad(`${tag}: the guildless 友誼賽 entry carries ${p && p.ovr}, the card shows ${ovr}`);
    if (free && free.id !== freeGuildId(now.pid)) bad(`${tag}: free entry id ${free.id}`);
  } else {
    const view = g.body && g.body.guild, me = view && view.members.find(m => m.me);
    if (!me || !me.player) { bad(`${tag}: no own row in the guild view`); continue; }
    if (me.player.ovr !== ovr) bad(`${tag}: the guild list shows 綜合 ${me.player.ovr}, the card shows ${ovr}`);
    /* the 友誼賽 link: the member text the browser game is built from (league/practice_guild.js) */
    const text = memberParam({ side: 1, members: practiceMembers(view) }), want = `.${ovr}.${before.name}`;
    if (!text.split('~').some(x => x.endsWith(want))) bad(`${tag}: the 友誼賽 member text has no "${want}" (${text.split('~').find(x => x.endsWith('.' + before.name))})`);
  }
  /* a second read of both pages: same number, nothing written */
  const snap = JSON.stringify(sql.prepare('SELECT ovr, player FROM players WHERE agent_id = ?').get(f.id));
  const card2 = await call(agents.mine, { method: 'GET', k: f.k }); await call(guild.mine, { method: 'GET', k: f.k });
  if (card2.body.player.ovr !== ovr) bad(`${tag}: a second card read shows ${card2.body.player.ovr}, the first ${ovr}`);
  if (JSON.stringify(sql.prepare('SELECT ovr, player FROM players WHERE agent_id = ?').get(f.id)) !== snap) bad(`${tag}: a second read wrote the row again`);
}
/* what the engine receives at night: the export's member rows (and nothing else) for every guild member of the set */
const pages = await exportAll(), members = pages.flatMap(p => p.guilds.flatMap(x => x.members)).filter(m => m.player);
for (const f of SET.filter(x => !x.leave)) {
  const c = col(f), card = (await call(agents.mine, { method: 'GET', k: f.k })).body.player.ovr, m = members.filter(x => x.player.name === c.name);
  if (m.length !== 1 || m[0].player.ovr !== card) bad(`${c.name}: the export carries ${JSON.stringify(m.map(x => x.player.ovr))}, the card shows ${card}`);
}
/* #1635 part 2: a teammate who never opens anything. Fan T (grown 20 days, nothing read since) sits in V's guild; V opens his guild page:
 * T's row in V's member list, his stored column and the export must already be T's card number. The site is served (standings + empty line shards)
 * so the per-member shard path is walked; one guild page read fetches no URL twice and at most 1 + GUILD_SEATS site files for the follow. */
{
  const V = await fan(BAT, 3), T = await fan(PIT, 0);
  const gid = sql.prepare('SELECT guild_id FROM guild_members WHERE agent_id = ?').get(V.id).guild_id;
  sql.prepare('UPDATE guild_members SET guild_id = ? WHERE agent_id = ?').run(gid, T.id);
  sql.prepare('UPDATE players SET created_at = created_at - ? WHERE agent_id = ?').run(20 * DAY, T.id);
  const before = col(T), seen = [], plain = globalThis.fetch;
  globalThis.fetch = async u => { const s = String(u); seen.push(s);
    return s.endsWith('/standings.json') ? Response.json({ season: 1, date: '2026-12-01' }) : s.includes('/lines/') ? Response.json({}) : new Response('', { status: 404 }); };
  const g = await call(guild.mine, { method: 'GET', k: V.k });
  globalThis.fetch = plain;
  is('teammate: V guild page', g, 200);
  const follow = seen.filter(u => u.endsWith('/standings.json') || u.includes('/lines/'));
  if (follow.length !== new Set(follow).size) bad(`teammate: one guild page read fetched a site file twice: ${follow.join(', ')}`);
  const seats = (await import('../league/guild_seats.js')).GUILD_SEATS;
  if (follow.length > 1 + seats) bad(`teammate: ${follow.length} site reads for the follow, budget ${1 + seats}`);
  if (!follow.some(u => u.includes('/lines/'))) bad('teammate: no line shard was read: the per-member 比賽經驗 path was not walked');
  const stored = col(T), card = (await call(agents.mine, { method: 'GET', k: T.k })).body.player.ovr;
  if (card === before.ovr) bad(`teammate: ${before.name} did not grow in 20 days: the check proves nothing`);
  if (stored.ovr !== card) bad(`teammate: ${before.name}'s stored overall after V's guild page is ${stored.ovr}, his card shows ${card} (was ${before.ovr})`);
  if (stored.player !== before.player) bad('teammate: V\'s guild page wrote T\'s player JSON');
  const row = g.body && g.body.guild && g.body.guild.members.find(m => m.player && m.player.name === before.name);
  if (!row || row.player.ovr !== card) bad(`teammate: V's member list shows ${before.name} at ${row && row.player.ovr}, his card shows ${card}`);
  const ex = (await exportAll()).flatMap(p => p.guilds.flatMap(x => x.members)).filter(m => m.player && m.player.name === before.name);
  if (ex.length !== 1 || ex[0].player.ovr !== card) bad(`teammate: the export carries ${JSON.stringify(ex.map(x => x.player.ovr))}, his card shows ${card}`);
}
/* #1635 part 3: a read that could not reach the site's files (fetch throws) has no 比賽經驗 map: it must write neither a checkpoint nor the follow column,
 * or it would store a lower overall than the card shows once the files are back. A 404 (no nights yet) is a real empty map and writes as before. */
{
  const U = await fan(BAT, CKPT_EVERY + 6), plain = globalThis.fetch, before = sql.prepare('SELECT ovr, player FROM players WHERE agent_id = ?').get(U.id);
  globalThis.fetch = async () => { throw new Error('site unreachable'); };
  is('unreachable: card', await call(agents.mine, { method: 'GET', k: U.k }), 200); is('unreachable: guild', await call(guild.mine, { method: 'GET', k: U.k }), 200);
  globalThis.fetch = plain;
  if (JSON.stringify(sql.prepare('SELECT ovr, player FROM players WHERE agent_id = ?').get(U.id)) !== JSON.stringify(before)) bad('unreachable site: a read wrote a checkpoint or column without the 比賽經驗 map');
  is('reachable: card', await call(agents.mine, { method: 'GET', k: U.k }), 200);
  const after = col(U), card = (await call(agents.mine, { method: 'GET', k: U.k })).body.player.ovr;
  if (after.ovr !== card) bad(`unreachable site: after the site is back the stored overall is ${after.ovr}, the card shows ${card}`);
  if (sql.prepare('SELECT player FROM players WHERE agent_id = ?').get(U.id).player === before.player) bad('unreachable site: the checkpoint was never written once the site was back');
}
/* #1635 part 4: a guild nobody opens. Fans G0..G14 sit in one guild, grown 20 days, and nobody reads a card or a guild page after creation: the nightly
 * export alone must carry each one's card number. The site is served, so the export walks the shard path; each export request fetches no site file twice
 * and at most EXPORT_READS; a page whose next guild would not fit ends early (followPage keeps only the first guild after 15 member reads). */
{
  const crew = []; for (let i = 0; i < 15; i++) crew.push(await fan(i % 3 ? BAT : PIT, 20));
  const gid = sql.prepare('SELECT guild_id FROM guild_members WHERE agent_id = ?').get(crew[0].id).guild_id;
  for (const f of crew) sql.prepare('UPDATE guild_members SET guild_id = ? WHERE agent_id = ?').run(gid, f.id);
  const before = crew.map(col), plain = globalThis.fetch;
  let seen = [];
  globalThis.fetch = async u => { const s = String(u); seen.push(s);
    return s.endsWith('/standings.json') ? Response.json({ season: 1, date: '2026-12-01' }) : s.includes('/lines/') ? Response.json({}) : new Response('', { status: 404 }); };
  const pages = [];
  for (let after = ''; ;) {
    seen = [];
    const j = await (await guild.exportPage({ request: new Request(HOST + '/api/guilds/export' + (after ? '?after=' + after : '')), env })).json();
    const site = seen.filter(u => u.endsWith('/standings.json') || u.includes('/lines/'));
    if (site.length !== new Set(site).size) bad(`unopened guild: one export page fetched a site file twice`);
    if (site.length > guild.EXPORT_READS) bad(`unopened guild: one export page made ${site.length} site reads, cap ${guild.EXPORT_READS}`);
    pages.push(j); if (!j.next || pages.length > 50) break; after = j.next;
  }
  const ids = pages.flatMap(p => p.guilds.map(g => g.id)), want = sql.prepare('SELECT COUNT(*) AS n FROM guilds').get().n;
  if (ids.length !== want || new Set(ids).size !== want) bad(`unopened guild: the export pages hold ${ids.length} guilds (${new Set(ids).size} distinct), the store ${want}`);
  const rows = pages.flatMap(p => p.guilds.flatMap(x => x.members)).filter(m => m.player);
  /* a second guild after one of 15 member reads does not fit EXPORT_READS: the page keeps only the first */
  seen = [];
  const other = sql.prepare('SELECT id FROM guilds WHERE id <> ? ORDER BY id LIMIT 1').get(gid).id;
  for (const f of crew) sql.prepare('UPDATE players SET ovr = ovr - 1 WHERE agent_id = ?').run(f.id);   /* behind again, so the follow reads every shard */
  const kept = await guild.followPage(env.DB, [{ id: gid }, { id: other }], async u => { seen.push(u); return u.endsWith('/standings.json') ? { season: 1, date: '2026-12-01' } : {}; });
  if (kept.length !== 1 || 1 + 15 + 1 + guild.GUILD_SEATS <= guild.EXPORT_READS) bad(`unopened guild: followPage kept ${kept.length} guilds after ${new Set(seen).size} reads (cap ${guild.EXPORT_READS})`);
  globalThis.fetch = plain;
  let moved = 0;
  for (const [i, f] of crew.entries()) {
    const card = (await call(agents.mine, { method: 'GET', k: f.k })).body.player.ovr, m = rows.filter(x => x.player.name === before[i].name);
    if (card !== before[i].ovr) moved++;
    if (m.length !== 1 || m[0].player.ovr !== card) bad(`unopened guild: the export carries ${before[i].name} at ${JSON.stringify(m.map(x => x.player.ovr))}, his card shows ${card} (stored ${before[i].ovr} before)`);
  }
  if (!moved) bad('unopened guild: nobody grew in 20 days: the check proves nothing');
}
/* #1635 part 5: a guildless player with 預測 locks who opens nothing. The export's page-level `free` list (his one-member 球團 for the nightly 預測
 * rebuild) must carry his card number, not the stored column; the follow writes only the column (never the player JSON) and a second export writes nothing. */
{
  const F = await fan(BAT, 0, true);
  sql.prepare(`UPDATE players SET player = json_set(player, '$.preds', json('{}')), created_at = created_at - ? WHERE agent_id = ?`).run(20 * DAY, F.id);
  const before = col(F), first = (await exportAll())[0], entry = (first.free || []).find(x => x.id === freeGuildId(before.pid));
  const after = col(F), card = (await call(agents.mine, { method: 'GET', k: F.k })).body.player.ovr, p = entry && entry.members && entry.members[0] && entry.members[0].player;
  if (card === before.ovr) bad(`guildless: ${before.name} did not grow in 20 days: the check proves nothing`);
  if (!p || p.ovr !== card) bad(`guildless: the export's free entry carries ${p && p.ovr}, his card shows ${card} (stored ${before.ovr} before)`);
  if (after.ovr !== card) bad(`guildless: stored overall after the export ${after.ovr}, the card shows ${card}`);
  if (after.player !== before.player) bad('guildless: the export wrote the player JSON');
  const snap = JSON.stringify(col(F)); await exportAll();
  if (JSON.stringify(col(F)) !== snap) bad('guildless: a second export wrote the row again');
}
if (grown < 3) bad(`only ${grown} of ${SET.length} players grew: the check proves nothing`);
if (!second) bad('no 二軍 player in the set');
if (!pits) bad('no pitcher in the set');
if (!followed) bad(`no player under ${CKPT_EVERY} days moved his overall: the follow write was not walked`);
if (ckpts < 11) bad('the set needs a player past a checkpoint read card-first and one read guild-first');

if (problems.length) { console.error(`ovr_one check FAILED: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`ovr_one ok: ${SET.length} players (${grown} grown, ${second} 二軍, ${pits} pitchers, ${followed} by the follow write, ${ckpts % 10 + Math.floor(ckpts / 10)} past a checkpoint): card = guild list = 友誼賽 text = export = stored column`);
