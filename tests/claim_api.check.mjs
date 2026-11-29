/* POST /api/player/claim (#627 part 2): the real handler of functions/lib/agents.js on an in-memory SQLite behind a small D1 shim. Fails when
 *   - a fan cannot claim a 系統 二軍 filler, or the claimed row loses his name, ratings, age or ovr, keeps system:true, or does not belong to the fan;
 *   - a second claim by the same fan, a claim after creating a player, a claim of a fan's own / a released player, an unknown id or a bad body is accepted
 *     or answers without its named reason, or any of them changes a row;
 *   - two fans claiming the same filler both win;
 *   - (#627 part 4) a 自由市場 player of the day-1 snapshot cannot be claimed into a row of his own with his name, ratings (overall = his site overall
 *     within 1), kind, age and place 'free', a pitcher likewise; a snapshot 一軍 or 二軍 player, a second claim, a second fan for him, or a claim after
 *     creating a player is accepted or answers without its named reason; the snapshot file or another row changes;
 * Usage: node tests/claim_api.check.mjs */
import { createRequire } from 'node:module';
import * as lib from '../functions/lib/agents.js';
const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const makeDb = () => {
  const sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
  return { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
};
const HOST = 'https://dev.cloudball-3uy.pages.dev';
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let n = 0;
const call = async (handler, env, { method = 'POST', k, body } = {}) => {
  const headers = { 'CF-Connecting-IP': `9.9.${Math.floor(n / 250)}.${n++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/x', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status, why) => { if (r.status !== status || (why && r.body?.why !== why)) bad(`${what}: expected ${status}${why ? ' ' + why : ''}, got ${r.status} ${JSON.stringify(r.body)}`); };
/* #999: every fan's seed is random, so the first name he draws can equal a filler's, another fan's or a snapshot player's (409 name, or a later
 * snapshot claim answering 'taken'). Pick the first draw whose name is free in the store AND in the snapshot (as the page's name picker does), so the create is 201 on every run. */
import { drawName } from '../league/freeagents.js';
import { readFileSync as readSnap } from 'node:fs';
const SNAP_NAMES = new Set(Object.values(JSON.parse(readSnap(new URL('../league/site/players.json', import.meta.url), 'utf8'))).map(q => q.name));
const sha = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const make = async (env, k) => {
  const seed = db.sql.prepare('SELECT seed FROM agents WHERE id = ?').get(await sha(k)).seed >>> 0;
  const used = new Set(db.sql.prepare('SELECT name FROM players').all().map(r => r.name));
  let draw = 0; while (draw < 20 && (used.has(drawName(seed, draw)) || SNAP_NAMES.has(drawName(seed, draw)))) draw++;
  return call(lib.create, env, { k, body: { ...BAT, nameDraw: draw } });
};
const look = { head: 3, skin: 2, hair: 5 };
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };

const db = makeDb(), env = { DB: db };
const [ka, kb, kc, kd] = [key(), key(), key(), key()];
for (const k of [ka, kb, kc, kd]) await call(lib.register, env, { k });
const fillers = () => db.sql.prepare("SELECT * FROM players WHERE agent_id LIKE 'sys:%' ORDER BY created_at, pid").all();
const before = fillers();
if (before.length < 4) bad('the store has fewer than 4 系統 fillers');
const [f1, f2] = before;

is('claim without a key', await call(lib.claim, env, { body: { id: f1.pid } }), 401, 'key');
is('claim with no body', await call(lib.claim, env, { k: ka }), 400, 'invalid');
is('claim with a non-string id', await call(lib.claim, env, { k: ka, body: { id: 7 } }), 400, 'invalid');
is('claim of an unknown id', await call(lib.claim, env, { k: ka, body: { id: 'nobody' } }), 404, 'unknown');
if (JSON.stringify(fillers()) !== JSON.stringify(before)) bad('a refused claim changed a row');

const ok = await call(lib.claim, env, { k: ka, body: { id: f1.pid } });
is('claim a 系統 二軍 filler', ok, 200); if (ok.body?.claimed !== f1.pid) bad('claimed id is not the filler');
const row = db.sql.prepare('SELECT * FROM players WHERE pid = ?').get(f1.pid), was = JSON.parse(f1.player), now = JSON.parse(row.player);
if (row.agent_id === f1.agent_id || row.agent_id.startsWith('sys:')) bad('the claimed row does not belong to the fan');
if (row.name !== f1.name || row.ovr !== f1.ovr || row.ratings !== f1.ratings) bad('the claim changed name, ovr or ratings');
if ('system' in now) bad('the claimed player keeps system:true');
const { system, ...rest } = was; if (JSON.stringify(rest) !== JSON.stringify(now)) bad('the claim changed a field of the player besides `system`');
const mineRes = await call(lib.mine, env, { method: 'GET', k: ka });
if (mineRes.body?.player?.id !== f1.pid) bad('GET /api/player does not show the claimed player');

is('a second claim by the same fan', await call(lib.claim, env, { k: ka, body: { id: f2.pid } }), 409, 'owned');
is('the same filler by another fan', await call(lib.claim, env, { k: kb, body: { id: f1.pid } }), 409, 'taken');
is('a claim of a fan-held player (not 系統)', await call(lib.claim, env, { k: kb, body: { id: f1.pid } }), 409);
const c = await make(env, kb); is('create', c, 201);
is('a claim after creating a player', await call(lib.claim, env, { k: kb, body: { id: f2.pid } }), 409, 'owned');
is('a claim of a created player', await call(lib.claim, env, { k: kc, body: { id: c.body.player.id } }), 409);
is('release', await call(lib.release, env, { k: kb }), 200);
is('a claim of a released (free) player', await call(lib.claim, env, { k: kc, body: { id: c.body.player.id } }), 409);
const f2now = db.sql.prepare('SELECT agent_id FROM players WHERE pid = ?').get(f2.pid);
if (f2now && f2now.agent_id !== f2.agent_id) bad('a refused claim moved f2');

/* two fans at once: one wins */
const f4 = fillers()[0];   /* create above dropped the oldest bat filler: read the live ones */
const [r1, r2] = await Promise.all([call(lib.claim, env, { k: kc, body: { id: f4.pid } }), call(lib.claim, env, { k: kd, body: { id: f4.pid } })]);
if ([r1, r2].filter(r => r.status === 200).length !== 1) bad(`two fans claiming one filler: ${r1.status} + ${r2.status}, want exactly one 200`);

/* a retired filler is refused */
const old = fillers().at(-1).pid;
db.sql.prepare("UPDATE players SET player = json_set(player, '$.age', 99) WHERE pid = ?").run(old);
const ke = key(); await call(lib.register, env, { k: ke });
is('a retired filler', await call(lib.claim, env, { k: ke, body: { id: old } }), 403, 'retired');

/* #627 part 4: a 自由市場 player of the day-1 snapshot */
import { readFileSync } from 'node:fs';
const SNAP = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8'));
const freeIds = Object.keys(SNAP).filter(i => SNAP[i].tier === 3 && SNAP[i].age < 36).sort();
const mkt = freeIds.find(i => SNAP[i].role === 'B'), mktP = freeIds.find(i => SNAP[i].role === 'P');
const firstId = Object.keys(SNAP).find(i => SNAP[i].tier === 1), secId = Object.keys(SNAP).find(i => SNAP[i].tier === 2);
if (!mkt || !mktP || !firstId || !secId) bad('the snapshot lacks a free batter, a free pitcher, a 一軍 or a 二軍 player');
else {
  const [k1, k2, k3, k4] = [key(), key(), key(), key()];
  for (const k of [k1, k2, k3, k4]) await call(lib.register, env, { k });
  const count = () => db.sql.prepare('SELECT COUNT(*) AS n FROM players').get().n;
  const n0 = count();
  is('a snapshot 一軍 player', await call(lib.claim, env, { k: k1, body: { id: firstId } }), 403, 'first');
  is('a snapshot 二軍 player', await call(lib.claim, env, { k: k1, body: { id: secId } }), 403);
  if (count() !== n0) bad('a refused snapshot claim made a row');
  const r = await call(lib.claim, env, { k: k1, body: { id: mkt } });
  is('claim a snapshot 自由市場 batter', r, 200);
  const w = SNAP[mkt], rowS = db.sql.prepare('SELECT * FROM players WHERE pid = ?').get(mkt);
  if (!rowS) bad('no row for the claimed snapshot player');
  else {
    const pl = JSON.parse(rowS.player), rt = JSON.parse(rowS.ratings);
    if (rowS.name !== w.name || pl.name !== w.name || pl.age !== w.age || pl.num !== w.num) bad('the claimed snapshot player lost his name, age or number');
    if (rowS.kind !== 'bat' || pl.pos !== w.pos || pl.hand !== w.hand) bad('the claimed snapshot batter changed kind, position or hand');
    if (Math.abs(rt.ovr - w.overall) > 1 || rowS.ovr !== rt.ovr) bad(`overall ${rt.ovr} / ${rowS.ovr} is not the site overall ${w.overall}`);
    for (const k of ['con', 'pow', 'eye', 'spd', 'arm', 'pot']) if (Math.abs(rt[k] - w.abilities[k]) > 1) bad(`${k} ${rt[k]} is not the site number ${w.abilities[k]}`);
    if (pl.place !== 'free' || pl.system || rowS.agent_id === 'sys:' + mkt) bad('the claimed snapshot player is not a fan\'s free-market player');
  }
  if (r.body?.player?.id !== mkt) bad('the claim answer does not carry the snapshot player');
  const mine2 = await call(lib.mine, env, { method: 'GET', k: k1 });
  if (mine2.body?.player?.id !== mkt) bad('GET /api/player does not show the claimed snapshot player');
  is('a second snapshot claim by the same fan', await call(lib.claim, env, { k: k1, body: { id: mktP } }), 409, 'owned');
  is('the same snapshot player by another fan', await call(lib.claim, env, { k: k2, body: { id: mkt } }), 409, 'taken');
  const rp = await call(lib.claim, env, { k: k2, body: { id: mktP } });
  is('claim a snapshot 自由市場 pitcher', rp, 200);
  const rowP = db.sql.prepare('SELECT * FROM players WHERE pid = ?').get(mktP), wp = SNAP[mktP];
  if (rowP && (rowP.kind !== 'pit' || JSON.parse(rowP.player).role !== wp.pos || Math.abs(JSON.parse(rowP.ratings).stuff - wp.abilities.stuff) > 1)) bad('the claimed snapshot pitcher changed kind, role or stuff');
  const c4 = await make(env, k3); is('create (snapshot check)', c4, 201);
  const other = freeIds.find(i => i !== mkt && i !== mktP);
  is('a snapshot claim after creating a player', await call(lib.claim, env, { k: k3, body: { id: other } }), 409, 'owned');
  const k5 = key(); await call(lib.register, env, { k: k5 });
  const [s1, s2] = await Promise.all([call(lib.claim, env, { k: k4, body: { id: other } }), call(lib.claim, env, { k: k5, body: { id: other } })]);
  if ([s1, s2].filter(x => x.status === 200).length !== 1) bad(`two fans claiming one snapshot player: ${s1.status} + ${s2.status}, want exactly one 200`);
  /* #627 part 6: `team` seats the claimed 自由市場 player in that team's 二軍 (claimPlayer decides; a 系統 filler of his position is replaced) */
  const { claimPlayer } = await import('../league/claim.js');
  const teams = [...new Set(Object.values(SNAP).map(q => q.team).filter(Boolean))].sort();
  const seatFree = freeIds.filter(i => i !== mkt && i !== mktP && i !== other);
  const [k6, k7] = [key(), key()]; for (const k of [k6, k7]) await call(lib.register, env, { k });
  const sp = seatFree[0], spT = teams[0], want = claimPlayer(SNAP, { fan: 'x', playerId: sp, team: spT, owns: false });
  const n1 = count();
  is('a snapshot claim with an unknown team', await call(lib.claim, env, { k: k6, body: { id: sp, team: 'no-such-team' } }), 400, 'team');
  if (count() !== n1) bad('a refused team claim made a row');
  const rs = await call(lib.claim, env, { k: k6, body: { id: sp, team: spT } });
  if (want.reason) is('a snapshot claim with a team, seat refused by claimPlayer', rs, 409, want.reason);
  else {
    is('a snapshot claim with a team', rs, 200);
    const pl = JSON.parse(db.sql.prepare('SELECT player FROM players WHERE pid = ?').get(sp).player);
    if (pl.place !== 'second' || pl.team !== spT || (pl.replaces || null) !== want.replaced) bad(`seat placement ${pl.place}/${pl.team}/${pl.replaces} differs from claimPlayer ${want.replaced}`);
  }
  if (JSON.stringify(JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8'))) !== JSON.stringify(SNAP)) bad('the snapshot changed');
}

/* #627 part 9: GET /api/fans/export lists the claimed players with a team seat, nothing else, in pages that end */
{
  const get = async (q = '') => { const r = await lib.fansExport({ request: new Request(HOST + '/api/fans/export' + q, { headers: { 'CF-Connecting-IP': '9.9.9.9' } }), env }); return { status: r.status, body: await r.json() }; };
  const all = []; let after = '', guard = 0;
  do { const r = await get(after ? `?after=${after}` : ''); is('fans export page', r, 200); all.push(...r.body.fans); after = r.body.next; } while (after && ++guard < 50);
  const want = db.sql.prepare("SELECT pid, agent_id, player FROM players ORDER BY pid").all().filter(r => !/^(sys|free):/.test(r.agent_id) && JSON.parse(r.player).place === 'second' && JSON.parse(r.player).team);
  if (!want.length) bad('fans export: the check made no seated claim to list');
  if (all.map(f => f.player.id).join() !== want.map(r => r.pid).join()) bad(`fans export lists ${all.map(f => f.player.id)} want ${want.map(r => r.pid)}`);
  for (const f of all) {
    const p = JSON.parse(want.find(r => r.pid === f.player.id).player);
    if (f.team !== p.team || f.player.team !== p.team || f.player.place !== 'second' || (f.player.replaces || null) !== (p.replaces || null)) bad(`fans export row ${f.player.id} differs from his stored player`);
    if (Object.keys(f.player).some(k => !['id', 'place', 'team', 'replaces'].includes(k)) || JSON.stringify(f).includes(want.find(r => r.pid === f.player.id).agent_id)) bad(`fans export row ${f.player.id} leaks a field`);
  }
  const { siteFiles } = await import('../league/tools/site.mjs');
  const out = JSON.parse(siteFiles(undefined, all, SNAP)['players.json']);   /* the export is exactly the fans.json format site.mjs --fans takes */
  for (const f of all) if (!out[f.player.id] || out[f.player.id].team !== f.team || out[f.player.id].tier !== 2) bad(`site.mjs --fans does not seat the exported ${f.player.id} in ${f.team}'s 二軍`);
  is('fans export bad cursor', await get('?after=%27%3B--'), 400, 'after');
}

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('claim_api.check ok');
