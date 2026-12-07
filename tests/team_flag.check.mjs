/* Team days on the server (#1307 part 2): POST /api/player/game writes player.teamDays / teamSince (league/effort.js creditGame onTeam),
 * league/growth.js teamOn reads them; POST /api/guild/remove leaves the removed fan guildless. Real handlers against in-memory SQLite. Fails when
 *   - creditGame without onTeam writes teamDays / teamSince (old callers, old rows: same bytes), or with it does not mark the day, keeps a
 *     cell older than the checkpoint, moves teamSince after the first write, or touches player.team (the 二軍 team id);
 *   - a game of a fan in a guild (系統工會 or his own) does not mark the growth day as a team day, or a fan who never made a guild move
 *     (GET /api/guild would seat him in a 系統工會) is treated as 自由市場;
 *   - a fan removed by the 領隊 is seated in a 系統工會 again by the next GET, or his next game marks a team day;
 *   - one player cannot hold 二軍 and a guild seat at once (owner 2026-12-03 10:38): a 二軍 player cannot join a guild, a guild member cannot
 *     move to 二軍 of a team or to 自由市場 and back, or a place move drops his guild seat or the 二軍 team id.
 *   - (part 4c) a game in a guild with a real 領隊 does not write leadDay, or a 系統工會 / removed / off-team day keeps one.
 * Usage: node tests/team_flag.check.mjs */
import { createRequire } from 'node:module';
import * as agents from '../functions/lib/agents.js';
import * as guild from '../functions/lib/guild.js';
import { creditGame } from '../league/effort.js';
import { teamOn } from '../league/growth.js';
import { drawName } from '../league/freeagents.js';
import { TEAMS } from '../league/teams.js';
import { isSystemId } from '../league/system_guild.js';

const require = createRequire(import.meta.url);
const { DatabaseSync } = (process.removeAllListeners('warning'), require('node:sqlite'));
const problems = [], bad = m => problems.push(m);
const sql = new DatabaseSync(':memory:');
const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
  run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
const env = { DB: { sql, prepare: t => stmt(t), batch: async list => { const out = []; for (const s of list) out.push(await s.run()); return out; } } };
const HOST = 'https://dev.cloudball-3uy.pages.dev', DAY = 86400000;
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
let ipN = 0;
const call = async (handler, { method = 'POST', k, body, now } = {}) => {
  const headers = { 'CF-Connecting-IP': `10.7.${Math.floor(ipN / 250)}.${ipN++ % 250}` }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await handler({ request: new Request(HOST + '/api/x', { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, now });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const is = (what, r, status) => { if (r.status !== status) bad(`${what}: expected ${status}, got ${r.status} ${JSON.stringify(r.body)}`); };
const sha = async k => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, '0')).join('');
const BAT = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };
const T0 = Date.UTC(2026, 5, 10, 2, 0, 0), GD = 30;
const fan = async () => {
  const k = key(); is('register', await call(agents.register, { k }), 201);
  const id = await sha(k), seed = sql.prepare('SELECT seed FROM agents WHERE id = ?').get(id).seed >>> 0;
  const used = new Set(sql.prepare('SELECT name FROM players').all().map(r => r.name));
  let d = 0; while (d < 20 && used.has(drawName(seed, d))) d++;
  is('create', await call(agents.create, { k, body: { ...BAT, nameDraw: d } }), 201);
  sql.prepare('UPDATE players SET created_at = ? WHERE agent_id = ?').run(T0 - GD * DAY, id);
  return k;
};
const playerOf = async k => JSON.parse(sql.prepare('SELECT player FROM players WHERE agent_id = ?').get(await sha(k)).player);
const mine = async k => (await call(guild.mine, { method: 'GET', k })).body?.guild ?? null;
const play = async (k, day = 0) => { const r = await call(agents.game, { k, now: T0 + day * DAY }); is('game', r, 200); return playerOf(k); };

/* pure creditGame */
{ const p = { train: { a: 1 }, team: 'tpe', ckpt: { day: 20, abil: {} } };
  const plain = creditGame(p, { growthDay: 25, day8: 1 }).player;
  if ('teamDays' in plain || 'teamSince' in plain) bad('creditGame without onTeam wrote team days');
  const on = creditGame(p, { growthDay: 25, day8: 1, onTeam: true }).player;
  if (on.teamDays?.[25] !== 1 || on.teamSince !== 25 || on.team !== 'tpe') bad(`onTeam true: ${JSON.stringify(on)}`);
  const off = creditGame({ ...on, games: null }, { growthDay: 26, day8: 2, onTeam: false }).player;
  if (off.teamSince !== 25 || off.teamDays[26] !== undefined || off.teamDays[25] !== 1) bad(`onTeam false moved teamSince or marked the day: ${JSON.stringify(off)}`);
  if (teamOn(off, 24) !== true || teamOn(off, 25) !== true || teamOn(off, 26) !== false) bad('teamOn does not read what creditGame wrote');
  const free = creditGame({ train: { a: 1 } }, { growthDay: 9, day8: 1, onTeam: false }).player;
  if (free.teamSince !== 9 || JSON.stringify(free.teamDays) !== '{}' || teamOn(free, 9) !== false || teamOn(free, 8) !== true) bad(`a free agent's first game: ${JSON.stringify(free)}`);
  const old = creditGame({ train: { a: 1 }, teamDays: { 3: 1, 40: 1 }, teamSince: 3, ckpt: { day: 30, abil: {} } }, { growthDay: 41, day8: 1, onTeam: true }).player;
  if (Object.keys(old.teamDays).join() !== '40,41' || old.teamSince !== 3) bad(`cells older than the checkpoint stay: ${JSON.stringify(old.teamDays)}`); }
/* part 4c: realLeader -> leadDay (領隊加成 light) */
{ const p = { train: { a: 1 } };
  if ('leadDay' in creditGame(p, { growthDay: 5, day8: 1, onTeam: true }).player) bad('creditGame without realLeader wrote leadDay');
  const on = creditGame(p, { growthDay: 5, day8: 1, onTeam: true, realLeader: true }).player;
  if (on.leadDay !== 5) bad(`realLeader on a team day: ${JSON.stringify(on)}`);
  if ('leadDay' in creditGame({ ...on, games: null }, { growthDay: 6, day8: 2, onTeam: true, realLeader: false }).player) bad('a 系統工會 day kept leadDay');
  if ('leadDay' in creditGame({ ...on, games: null }, { growthDay: 6, day8: 2, onTeam: false, realLeader: true }).player) bad('an off-team day kept leadDay'); }

/* a fan who never made a guild move counts as on a team (GET /api/guild seats him in a 系統工會) */
const ka = await fan();
{ const p = await play(ka); if (p.teamDays?.[GD] !== 1 || p.teamSince !== GD) bad(`a never-moved fan's day is not a team day: ${JSON.stringify(p.teamDays)}`); }
{ const g = await mine(ka); if (!g || !isSystemId(g.id)) bad('the fan was not seated in a 系統工會'); }
{ const p = await play(ka, 1); if (p.teamDays?.[GD + 1] !== 1) bad('a 系統工會 seat is not a team day'); if ('leadDay' in p) bad('a 系統工會 (NPC 領隊) day paid 領隊加成'); }

/* a playerless 領隊 founds a guild (#1303: one account = one role), a 二軍 player joins it: both dimensions at once (owner 2026-12-03 10:38) */
const team = TEAMS[0].id;
const kl = key(); is('register', await call(agents.register, { k: kl }), 201);
is('the 領隊 founds a guild', await call(guild.create, { k: kl, body: { name: '雙棲團' } }), 201);
const gid = sql.prepare("SELECT id FROM guilds WHERE name = '雙棲團'").get().id;
const kb = await fan();
if ((await playerOf(kb)).place !== 'second') bad('a new player does not start in 二軍');
is('a 二軍 player joins a guild', await call(guild.join, { k: kb, body: { guild: gid } }), 200);
{ const p = await playerOf(kb); if (p.place !== 'second') bad('joining a guild moved him out of 二軍'); }
is('a guild member moves to 自由市場', await call(agents.place, { k: kb, body: { place: 'free' } }), 200);
is('a guild member moves to 二軍 of a team', await call(agents.place, { k: kb, body: { place: 'second', team } }), 200);
{ const p = await playerOf(kb), g = await mine(kb);
  if (p.place !== 'second' || p.team !== team) bad(`place move lost: ${p.place} ${p.team}`);
  if (g?.id !== gid) bad('a place move dropped his guild seat'); }
{ const p = await play(kb); if (p.teamDays?.[GD] !== 1 || p.team !== team) bad(`a 二軍 + guild player's game: ${JSON.stringify({ teamDays: p.teamDays, team: p.team })}`);
  if (teamOn(p, GD) !== true) bad('teamOn: a 二軍 + guild day is off-team');
  if (p.leadDay !== GD) bad(`a game in a guild with a real 領隊 did not mark leadDay: ${p.leadDay}`); }

/* removed by the 領隊: guildless, not re-seated, his next game is an off-team day */
{ const ref = (await mine(kl)).members.find(m => !m.me && !m.npc)?.ref;
  sql.prepare('DELETE FROM guild_fans WHERE agent_id = ?').run(await sha(kb));   /* a member with no move row (seated before guild_fans counted moves) */
  is('the 領隊 removes b', await call(guild.remove, { k: kl, body: { ref } }), 200);
  if (await mine(kb)) bad('a removed fan was seated in a guild again by GET /api/guild');
  if (await mine(kb)) bad('a removed fan was seated on the second GET');
  const p = await play(kb, 1);
  if (p.teamDays?.[GD + 1] !== undefined || p.teamSince !== GD || teamOn(p, GD + 1) !== false || teamOn(p, GD) !== true) bad(`a removed fan's day: ${JSON.stringify({ teamDays: p.teamDays, teamSince: p.teamSince })}`);
  if (p.place !== 'second' || p.team !== team) bad('removal from a guild changed his 二軍 place');
  if ('leadDay' in p) bad('a removed fan kept leadDay'); }

/* he rejoins: team days again */
is('b rejoins', await call(guild.join, { k: kb, body: { guild: gid } }), 200);
{ const p = await play(kb, 2); if (p.teamDays?.[GD + 2] !== 1 || p.teamDays?.[GD + 1] !== undefined) bad(`rejoin: ${JSON.stringify(p.teamDays)}`); if (p.leadDay !== GD + 2) bad('rejoin did not mark leadDay'); }

if (problems.length) { console.error('FAIL team_flag\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('team_flag ok: creditGame onTeam, guild / 系統工會 / never-moved = team day, removed = 自由市場, 二軍 + guild coexist');
