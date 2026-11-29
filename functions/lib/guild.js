/* Guilds, #800 part 1: one fan founds a guild and is its 領隊 (management) and, by default, its 總教練 (strategy, part 3).
 * Never official, no chat, $0. Uses the fan account of agents.js (key -> SHA-256 id) and the same D1 store; the engine is not touched
 * (rule 10). An old guild plays on the roster of one league team (`base`); a member replaces the NPC at his position (part 2).
 * #1001 (owner 2026-11-29): a new guild has no base team (`base` = ''); its empty seats are stand-ins at the lock (league/guild_base.js).
 * One guild per fan: guilds.leader and guild_members.agent_id are unique. */
import { guarded, json, fail, readBody, methodNotAllowed, sha256 } from './agents.js';
import { moveStep, limited } from './caps.js';
import { TEAMS } from '../../league/teams.js';
import { storedSet } from './agentset_store.js';
import { isNeutral } from '../../league/agentset.js';
import { SYSTEM_GUILDS, isSystemId, isSystemName, placeFan } from '../../league/system_guild.js';

export const NAME_MAX = 12;                       /* characters (code points) of a guild name */
export const GUILD_SEATS = 10;                  /* members per guild (the rest of the lineup is NPC fill): limited roster seats, owner 2026-11-28 */
export const REF_LEN = 10;
/* the lineup is by slot number, so it stays valid when members come and go: batting slots 0..8 are the nine lineup spots of the base team,
 * rotation slots 0..4 its five starters (the engine's ROTATION_SIZE); a member sits in the slot of the NPC he replaced (part 2 / 5) */
export const BAT_SLOTS = 9;
export const ROTATION_SLOTS = 5;
export const AUTO_LINEUP = { batting: Array.from({ length: BAT_SLOTS }, (_, i) => i), sp: 0 };
/* lineup problem: '' when `order` is each of the nine batting slots exactly once and `sp` a rotation slot */
export const lineupProblem = (order, sp) => {
  if (!Array.isArray(order) || order.length !== BAT_SLOTS) return `order must list ${BAT_SLOTS} batters`;
  if (new Set(order).size !== BAT_SLOTS || order.some(x => !Number.isInteger(x) || x < 0 || x >= BAT_SLOTS)) return `order must use each of the slots 0..${BAT_SLOTS - 1} once`;
  if (!Number.isInteger(sp) || sp < 0 || sp >= ROTATION_SLOTS) return `sp must be a rotation slot 0..${ROTATION_SLOTS - 1}`;
  return '';
};
/* what the game plays at the lock: the saved lineup, else (nothing saved, or a row that no longer parses) the automatic one */
export const lineupAtLock = row => {
  try { const batting = JSON.parse(row && row.batting); if (row && !lineupProblem(batting, row.sp)) return { batting, sp: row.sp, saved: true }; } catch (e) { /* fall through */ }
  return { ...AUTO_LINEUP, saved: false };
};
/* guild colours (#800 part 8): a fixed palette, so a request can never put its own text into a style; null = none chosen */
export const GUILD_COLORS = ['#c0392b', '#e67e22', '#d4ac0d', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#7f8c8d'];
/* a guild's base team as the page shows it: null for a guild without one (#1001) */
export const baseView = id => id ? { id, name: TEAMS.find(t => t.id === id)?.name || id } : null;
/* a guild name: 1..NAME_MAX characters, no control characters, no < > & " ' (it is drawn as text, never as markup) */
export const nameProblem = raw => {
  if (typeof raw !== 'string') return 'name must be text';
  const n = raw.trim(), len = [...n].length;
  if (!len) return 'name is empty';
  if (len > NAME_MAX) return `name must be at most ${NAME_MAX} characters`;
  if (/[\u0000-\u001f\u007f<>&"']/.test(n)) return 'name has characters that are not allowed';
  return '';
};

const viewOf = async (db, g, viewer) => {
  const rows = (await db.prepare(`SELECT m.agent_id, p.name, p.kind, p.ovr, p.player FROM guild_members m
    LEFT JOIN players p ON p.agent_id = m.agent_id WHERE m.guild_id = ?1 ORDER BY m.joined_at, m.agent_id`).bind(g.id).all()).results;
  const lineup = lineupAtLock(await db.prepare('SELECT batting, sp FROM guild_lineups WHERE guild_id = ?1').bind(g.id).first());
  /* a member's ref names him to the 領隊 for a removal without showing his agent id */
  const refs = await Promise.all(rows.map(async r => (await sha256(`${g.id}:${r.agent_id}`)).slice(0, REF_LEN)));
  return { id: g.id, name: g.name, system: isSystemId(g.id), color: GUILD_COLORS.includes(g.color) ? g.color : null, rest: g.rest === 1 || g.rest === true, base: baseView(g.base), created: g.created_at, lineup,
    /* agent ids never leave the server: roles are flags on the member rows */
    members: rows.map((r, i) => {
      let pos = null; try { const p = JSON.parse(r.player || 'null'); pos = p && (p.pos || p.role) || null; } catch (e) { /* no player */ }
      return { ref: refs[i], me: r.agent_id === viewer, leader: r.agent_id === g.leader, coach: r.agent_id === g.coach, player: r.name ? { name: r.name, kind: r.kind, ovr: r.ovr, pos } : null };
    }) };
};
const myGuild = (db, agent) => db.prepare('SELECT g.* FROM guilds g JOIN guild_members m ON m.guild_id = g.id WHERE m.agent_id = ?1').bind(agent.id).first();
/* fans seated per 系統工會: { <guild id>: n } (none seated = absent) */
const systemTaken = async db => {
  const ids = SYSTEM_GUILDS.map(g => g.id), taken = {};
  for (const r of (await db.prepare(`SELECT guild_id, COUNT(*) AS n FROM guild_members WHERE guild_id IN (${ids.map((_, i) => '?' + (i + 1)).join(',')}) GROUP BY guild_id`).bind(...ids).all()).results) taken[r.guild_id] = r.n;
  return taken;
};
/* #916: a fan with a player, no guild and no move of his own yet (no guild_fans row: he never joined or left one) is placed in the 系統工會 with the most
 * open seats (league/system_guild.js placeFan). A fan who left a guild stays guildless by his choice. The seat check is part of the INSERT. */
const placeInSystem = async (db, agent) => {
  if (!(await db.prepare('SELECT 1 AS x FROM players WHERE agent_id = ?1').bind(agent.id).first())) return null;
  if (await db.prepare('SELECT 1 AS x FROM guild_fans WHERE agent_id = ?1').bind(agent.id).first()) return null;
  const taken = await systemTaken(db);
  const to = placeFan(taken, GUILD_SEATS, agent.id);
  if (!to) return null;
  const done = await db.prepare(`INSERT OR IGNORE INTO guild_members (agent_id, guild_id, joined_at) SELECT ?1, ?2, ?3
    WHERE (SELECT COUNT(*) FROM guild_members WHERE guild_id = ?2) < ?4`).bind(agent.id, to, Date.now(), GUILD_SEATS).run();
  return done.meta.changes ? myGuild(db, agent) : null;
};

/* a guild id: a fan guild's 12 hex, or a 系統工會 id (#916: joining one by choice uses the same join path as an invite) */
export const isGuildId = id => typeof id === 'string' && (/^[0-9a-f]{12}$/.test(id) || isSystemId(id));
const systemList = async (db, except) => {
  const taken = await systemTaken(db);
  return SYSTEM_GUILDS.filter(g => g.id !== except).map(g => ({ id: g.id, name: g.name, base: baseView(g.base)?.name || null, seats: GUILD_SEATS, taken: taken[g.id] || 0 }));
};

/* GET /api/guild: this agent's guild, or null */
export const mine = guarded(async ({ request, db, agent }) => {
  const g = (await myGuild(db, agent)) || (await placeInSystem(db, agent));
  /* ?join=<guild id>: what the invite link shows before he taps join (name, base, seats; no member names) */
  const code = new URL(request.url).searchParams.get('join');
  const inv = code && isGuildId(code) ? await db.prepare('SELECT g.id, g.name, g.base, (SELECT COUNT(*) FROM guild_members WHERE guild_id = g.id) AS n FROM guilds g WHERE g.id = ?1').bind(code).first() : null;
  const invite = inv ? { id: inv.id, name: inv.name, base: baseView(inv.base)?.name || null, seats: GUILD_SEATS, taken: inv.n } : null;
  /* #916: the 系統工會 a fan may join by choice (name, base, seats taken), when he has none of his own; a placed fan sees the others to switch to */
  const systemGuilds = g && !isSystemId(g.id) ? [] : await systemList(db, g && g.id);
  return json(200, { ok: true, guild: g ? await viewOf(db, g, agent.id) : null, invite, systemGuilds, seats: GUILD_SEATS, nameMax: NAME_MAX, colors: GUILD_COLORS });
}, { needKey: true });

/* POST /api/guild { name }: found a guild; the founder is 領隊 and 總教練 and the first member. No base team (#1001): every other seat starts empty,
 * a `base` in the body is ignored, and the row stores '' (the column is NOT NULL for the old guilds). */
export const NO_BASE = '';
export const create = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body) return fail(400, 'invalid', { reasons: ['no choice given'] });
  const reasons = [], bad = nameProblem(body.name);
  if (bad) reasons.push(bad);
  if (reasons.length) return fail(400, 'invalid', { reasons });
  if (isSystemName(body.name)) return fail(409, 'name');
  /* a fan placed in a 系統工會 may found his own: his seat there is given up in the same batch (#916) */
  const cur = await myGuild(db, agent);
  if (cur && !isSystemId(cur.id)) return fail(409, 'already');
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12), name = body.name.trim(), now = Date.now();
  try {
    await db.batch([
      ...(cur ? [db.prepare('DELETE FROM guild_members WHERE agent_id = ?1 AND guild_id = ?2').bind(agent.id, cur.id)] : []),
      db.prepare('INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES (?1, ?2, ?3, ?4, ?4, ?5)').bind(id, name, NO_BASE, agent.id, now),
      db.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, ?2, ?3)').bind(agent.id, id, now),
    ]);
  } catch (e) {
    /* a unique key said no: this fan already founded one (a second tap), or the name is taken */
    const now2 = await myGuild(db, agent);
    return fail(409, now2 && !isSystemId(now2.id) ? 'already' : 'name');
  }
  return json(201, { ok: true, guild: await viewOf(db, { id, name, base: NO_BASE, leader: agent.id, coach: agent.id, created_at: now }, agent.id) });
}, { needKey: true });

/* one counted move of this fan (join / leave / remove / hand-over): the first one makes his counter row, then the capped UPDATE. false = over the cap */
const countMove = async (db, agent) => {
  await db.prepare('INSERT OR IGNORE INTO guild_fans (agent_id) VALUES (?1)').bind(agent.id).run();
  return (await moveStep(db, 'guild_fans', 'agent_id', agent.id).run()).meta.changes > 0;
};

/* POST /api/guild/join { guild }: join by the invite link (the guild id) or pick a 系統工會 (`sys-<team>`, #916); one guild per fan, any time, no cooldown (daily move cap only) */
export const join = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || !isGuildId(body.guild)) return fail(400, 'invalid', { reasons: ['no invite given'] });
  const cur = await myGuild(db, agent);
  if (cur && cur.id === body.guild) return fail(409, 'already');
  /* #1001: one guild per fan, a join from another guild = leave the old one; a 領隊 stays with his guild (he removes the others first) */
  if (cur && !isSystemId(cur.id) && cur.leader === agent.id) return fail(409, 'leader');
  const g = await db.prepare('SELECT * FROM guilds WHERE id = ?1').bind(body.guild).first();
  if (!g) return fail(404, 'none');
  if (!(await countMove(db, agent))) return limited();
  /* the seat check is part of the INSERT, so two fans taking the last seat cannot both get it */
  /* a fan already in a guild (系統工會 #916, or a fan guild #1001) moves his row: the seat check is part of the UPDATE, so a full guild leaves him where he was */
  const done = cur ? await db.prepare(`UPDATE guild_members SET guild_id = ?2, joined_at = ?3 WHERE agent_id = ?1 AND guild_id = ?5
    AND (SELECT COUNT(*) FROM guild_members WHERE guild_id = ?2) < ?4`).bind(agent.id, g.id, Date.now(), GUILD_SEATS, cur.id).run().catch(() => null)
    : await db.prepare(`INSERT INTO guild_members (agent_id, guild_id, joined_at) SELECT ?1, ?2, ?3
    WHERE (SELECT COUNT(*) FROM guild_members WHERE guild_id = ?2) < ?4`).bind(agent.id, g.id, Date.now(), GUILD_SEATS).run().catch(() => null);
  if (!done) return fail(409, 'already');
  if (!done.meta.changes) return fail(409, 'full');
  if (cur) await db.prepare('UPDATE guilds SET coach = leader WHERE id = ?1 AND coach = ?2').bind(cur.id, agent.id).run();
  return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* POST /api/guild/leave: a member leaves; the 領隊 cannot (he removes the others, or the guild stays); a leaving 總教練's seat goes back to the 領隊 */
export const leave = guarded(async ({ db, agent }) => {
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader === agent.id) return fail(409, 'leader');
  if (!(await countMove(db, agent))) return limited();
  await db.batch([
    db.prepare('UPDATE guilds SET coach = leader WHERE id = ?1 AND coach = ?2').bind(g.id, agent.id),
    db.prepare('DELETE FROM guild_members WHERE agent_id = ?1 AND guild_id = ?2').bind(agent.id, g.id),
  ]);
  return json(200, { ok: true, guild: null });
}, { needKey: true });

/* POST /api/guild/remove { ref }: the 領隊 removes a member (the ref from the guild view); not himself */
export const remove = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || typeof body.ref !== 'string') return fail(400, 'invalid', { reasons: ['no member given'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  const rows = (await db.prepare('SELECT agent_id FROM guild_members WHERE guild_id = ?1').bind(g.id).all()).results;
  let target = null;
  for (const r of rows) if ((await sha256(`${g.id}:${r.agent_id}`)).slice(0, REF_LEN) === body.ref) target = r.agent_id;
  if (!target || target === agent.id) return fail(404, 'member');
  if (!(await countMove(db, agent))) return limited();
  await db.batch([
    db.prepare('UPDATE guilds SET coach = leader WHERE id = ?1 AND coach = ?2').bind(g.id, target),
    db.prepare('DELETE FROM guild_members WHERE agent_id = ?1 AND guild_id = ?2').bind(target, g.id),
  ]);
  return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* POST /api/guild/sign { id }: the 領隊 signs a player of the 自由市場 (#1001 item 5): a players row whose agent_id is 'free:<pid>' (released, or a leaver that was stored).
 * No draw, no price: first come first served. The member row is keyed by that agent_id ('free:<pid>', the same way a 系統 filler is 'sys:<pid>'), so the table's key lets
 * exactly one guild have him (409 taken) and the seat check is part of the INSERT (409 full). Counted as a guild move (#808). The player leaves the free list while he is held;
 * `remove` (or his guild going away) puts him back. */
export const SIGN_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const sign = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || typeof body.id !== 'string' || !SIGN_ID.test(body.id)) return fail(400, 'invalid', { reasons: ['id must be a player id'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  const who = 'free:' + body.id;
  if (!(await db.prepare('SELECT 1 AS x FROM players WHERE agent_id = ?1').bind(who).first())) return fail(404, 'player');
  if (!(await countMove(db, agent))) return limited();
  const done = await db.prepare(`INSERT INTO guild_members (agent_id, guild_id, joined_at) SELECT ?1, ?2, ?3
    WHERE (SELECT COUNT(*) FROM guild_members WHERE guild_id = ?2) < ?4`).bind(who, g.id, Date.now(), GUILD_SEATS).run().catch(() => null);
  if (!done) return fail(409, 'taken');   /* the key: another guild (or this one) already holds him */
  if (!done.meta.changes) return fail(409, 'full');
  return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* POST /api/guild/lineup { order, sp }: the 總教練 saves the batting order and the starting pitcher (replaces the last save; counted as a daily save, SAVES_PER_DAY, #808; the same lineup again writes nothing) */
export const lineup = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body) return fail(400, 'invalid', { reasons: ['no lineup given'] });
  const bad = lineupProblem(body.order, body.sp);
  if (bad) return fail(400, 'invalid', { reasons: [bad] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.coach !== agent.id) return fail(403, 'coach');
  const batting = JSON.stringify(body.order), old = await db.prepare('SELECT batting, sp FROM guild_lineups WHERE guild_id = ?1').bind(g.id).first();
  if (old && old.batting === batting && old.sp === body.sp) return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });   /* unchanged: writes nothing (#808) */
  await db.prepare('INSERT OR IGNORE INTO guild_saves (agent_id) VALUES (?1)').bind(agent.id).run();
  if (!((await moveStep(db, 'guild_saves', 'agent_id', agent.id, 'save').run()).meta.changes > 0)) return limited();
  await db.prepare(`INSERT INTO guild_lineups (guild_id, batting, sp, saved_at) VALUES (?1, ?2, ?3, ?4)
    ON CONFLICT(guild_id) DO UPDATE SET batting = excluded.batting, sp = excluded.sp, saved_at = excluded.saved_at`).bind(g.id, batting, body.sp, Date.now()).run();
  return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* POST /api/guild/style { name?, color? }: the 領隊 renames the guild and / or picks its colour (one of GUILD_COLORS, or null for none). Counted as a daily save (#808);
 * a request that changes nothing writes nothing. A taken name answers 409 name. */
export const style = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || (body.name === undefined && body.color === undefined)) return fail(400, 'invalid', { reasons: ['nothing to change'] });
  const reasons = [];
  if (body.name !== undefined && nameProblem(body.name)) reasons.push(nameProblem(body.name));
  if (!reasons.length && isSystemName(body.name)) return fail(409, 'name');
  if (body.color !== undefined && body.color !== null && !GUILD_COLORS.includes(body.color)) reasons.push('colour must be one of the palette');
  if (reasons.length) return fail(400, 'invalid', { reasons });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  const name = body.name === undefined ? g.name : body.name.trim(), color = body.color === undefined ? (g.color ?? null) : body.color;
  if (name === g.name && color === (g.color ?? null)) return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });   /* unchanged: writes nothing */
  await db.prepare('INSERT OR IGNORE INTO guild_saves (agent_id) VALUES (?1)').bind(agent.id).run();
  if (!((await moveStep(db, 'guild_saves', 'agent_id', agent.id, 'save').run()).meta.changes > 0)) return limited();
  try { await db.prepare('UPDATE guilds SET name = ?2, color = ?3 WHERE id = ?1').bind(g.id, name, color).run(); } catch (e) { return fail(409, 'name'); }
  return json(200, { ok: true, guild: await viewOf(db, { ...g, name, color }, agent.id) });
}, { needKey: true });

/* POST /api/guild/rest { rest: true | false } (#978 part 2): the 領隊 sets or clears 休賽 (the guild sits out the nightly games, the nightly run reads `rest` from the export).
 * One explicit save, counted as a daily save (#808); setting the value it already has writes nothing. */
export const rest = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || typeof body.rest !== 'boolean') return fail(400, 'invalid', { reasons: ['rest must be true or false'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  if (isSystemId(g.id)) return fail(403, 'system');
  const now = body.rest ? 1 : 0;
  if ((g.rest ? 1 : 0) === now) return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });   /* unchanged: writes nothing */
  await db.prepare('INSERT OR IGNORE INTO guild_saves (agent_id) VALUES (?1)').bind(agent.id).run();
  if (!((await moveStep(db, 'guild_saves', 'agent_id', agent.id, 'save').run()).meta.changes > 0)) return limited();
  await db.prepare('UPDATE guilds SET rest = ?2 WHERE id = ?1').bind(g.id, now).run();
  return json(200, { ok: true, guild: await viewOf(db, { ...g, rest: now }, agent.id) });
}, { needKey: true });

/* POST /api/guild/coach { ref }: the 領隊 hands the 總教練 seat to a member (the ref from the guild view; his own ref takes it back) */
export const coach = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || typeof body.ref !== 'string') return fail(400, 'invalid', { reasons: ['no member given'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  const rows = (await db.prepare('SELECT agent_id FROM guild_members WHERE guild_id = ?1').bind(g.id).all()).results;
  let target = null;
  for (const r of rows) if ((await sha256(`${g.id}:${r.agent_id}`)).slice(0, REF_LEN) === body.ref) target = r.agent_id;
  if (!target) return fail(404, 'member');
  if (target !== g.coach) {
    if (!(await countMove(db, agent))) return limited();
    await db.prepare('UPDATE guilds SET coach = ?2 WHERE id = ?1').bind(g.id, target).run();
  }
  return json(200, { ok: true, guild: await viewOf(db, { ...g, coach: target }, agent.id) });
}, { needKey: true });

/* GET /api/guilds/export[?after=<guild id>]: every guild with its members and saved settings for the nightly Node run (#809 part 2), one page at a time.
 * Public data only (the shape league/guild_night.js reads): no agent id, no member ref. Keyset paging by guild id, EXPORT_PAGE guilds a page; `next` is the
 * last id of a full page (pass it as ?after=), null on the last one. Two reads per page, no write. `settings` stays null until the settings store exists (#795). `sp` = the guild's saved starter slot (#918 part 10). */
export const EXPORT_PAGE = 50;
export const EXPORT_DAY_MS = 86400000;
/* #978: `idleDays` = whole days since any fan member made a keyed call (agent_seen); a fan with no row counts from the day he joined. Absent for a 系統工會 (never dormant)
 * and for a guild with no fan member, so guild_schedule.isDormant (needs a finite number) skips neither. */
export const idleOf = (g, mem, today) => {
  if (isSystemId(g.id)) return {};
  const days = mem.filter(r => r.guild_id === g.id && !/^(sys|free):/.test(r.agent_id)).map(r => (Number.isFinite(r.seen) ? r.seen : Math.floor(r.joined_at / EXPORT_DAY_MS)));
  return days.length ? { idleDays: Math.max(0, today - Math.max(...days)) } : {};
};
export const exportPage = guarded(async ({ request, db }) => {
  const after = new URL(request.url).searchParams.get('after') || '';
  if (after && !/^([0-9a-f]{12}|sys-[a-z]+)$/.test(after)) return fail(400, 'invalid', { reasons: ['after is a guild id'] });
  const gs = (await db.prepare('SELECT g.id, g.name, g.base, g.leader, g.coach, g.rest, l.batting, l.sp FROM guilds g LEFT JOIN guild_lineups l ON l.guild_id = g.id WHERE g.id > ?1 ORDER BY g.id LIMIT ?2').bind(after, EXPORT_PAGE).all()).results;
  const mem = gs.length ? (await db.prepare(`SELECT m.guild_id, m.agent_id, m.joined_at, p.pid, p.name, p.kind, p.ovr, p.player, s.agentset, a.day AS seen FROM guild_members m LEFT JOIN players p ON p.agent_id = m.agent_id
    LEFT JOIN guild_saves s ON s.agent_id = m.agent_id LEFT JOIN agent_seen a ON a.agent_id = m.agent_id WHERE m.guild_id IN (${gs.map((_, i) => '?' + (i + 1)).join(',')}) ORDER BY m.guild_id, m.joined_at, m.agent_id`).bind(...gs.map(g => g.id)).all()).results : [];
  const today = Math.floor(Date.now() / EXPORT_DAY_MS);
  const guilds = gs.map(g => ({ id: g.id, name: g.name, base: g.base, settings: null, ...(g.rest ? { rest: true } : {}), ...idleOf(g, mem, today), sp: lineupAtLock(g).sp, ...(lineupAtLock(g).saved ? { bo: lineupAtLock(g).batting } : {}),   /* #918 part 10: the saved starter (rotation slot), 0 when nothing is saved */
    members: mem.filter(r => r.guild_id === g.id).map(r => {
      let pos = null; try { const p = JSON.parse(r.player || 'null'); pos = p && (p.pos || p.role) || null; } catch (e) { /* no player */ }
      /* #795 part 4b: his stored 經紀人 set (canonical, functions/lib/agentset_store.js) rides along as `tactics`, only when it is not all-neutral,
       * so the nightly lock freezes it into his games (league/guild_night.js freeze) and a fan without a set exports exactly as before */
      const set = r.name ? storedSet(r.agentset, r.pid, r.kind) : null, tactics = set && !isNeutral(set) ? { tactics: set } : {};
      /* #978: `npc` marks a seat held by a code-generated player (agent 'sys:<pid>' / player.system), `joined` = the UTC day (days since 1970) he took the seat */
      const npc = /^(sys|free):/.test(r.agent_id) || /"system":\s*true/.test(r.player || '') ? { npc: true } : {};
      return { leader: r.agent_id === g.leader, coach: r.agent_id === g.coach, player: r.name ? { name: r.name, kind: r.kind, ovr: r.ovr, pos, ...npc, joined: Math.floor(r.joined_at / EXPORT_DAY_MS), ...tactics } : null };
    }) }));
  return json(200, { ok: true, guilds, next: gs.length === EXPORT_PAGE ? gs[gs.length - 1].id : null });
});

export { methodNotAllowed };
