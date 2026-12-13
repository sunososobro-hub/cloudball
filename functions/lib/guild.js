/* Guilds, #800 part 1: one fan founds a guild and is its 領隊 (management); its 總教練 (strategy, part 3) is an NPC until a member takes the seat (#1303 part 3).
 * Never official, no chat, $0. Uses the fan account of agents.js (key -> SHA-256 id) and the same D1 store; the engine is not touched
 * (rule 10). An old guild plays on the roster of one league team (`base`); a member replaces the NPC at his position (part 2).
 * #1001 (owner 2026-11-29): a new guild has no base team (`base` = ''); its empty seats are stand-ins at the lock (league/guild_base.js).
 * One guild per fan: guilds.leader and guild_members.agent_id are unique. */
import { guarded, json, fail, readBody, methodNotAllowed, sha256, refillFillers, sysRange, hasPlayer, ROLE, cleanPick, followOvr, followGuild, followRows } from './agents.js';
import { moveStep, limited, dayOf } from './caps.js';
import { wantedBy, recommendFor, RECOMMEND_AFTER_DAYS } from '../../league/guild_wanted.js';
import { popOf } from '../../league/guild_pop.js';
import { POP_DAYS } from '../../league/predict.js';
import { utc8Day, leadLock, lockRound, LEAD_PID } from '../../league/effort.js';
import { kickoffOf, KICKOFF_UTC_HOUR, MAX_WAIT_SEC } from '../../league/guild_nightly.js';
import { TEAMS } from '../../league/teams.js';
import { NAME_MAX as PLAYER_NAME_MAX, nameProblem as playerNameProblem } from '../../league/freeagents.js';
import { storedSet } from './agentset_store.js';
import { isNeutral } from '../../league/agentset.js';
import { freeGuildId, freeExport } from '../../league/friendly_free.js';
import { SYSTEM_GUILDS, isSystemId, isSystemName, placeFan, NPC_COACH, NPC_REF, isNpcRole, npcLeaderOf } from '../../league/system_guild.js';
import { GUILD_SEATS, FIELDER_SEATS, PITCHER_SEATS, PITCHER_GROUPS } from '../../league/guild_seats.js';

export const NAME_MAX = PLAYER_NAME_MAX;          /* characters (code points) of a guild name */
/* members per guild (empty seats are stand-ins): 26 since #1046 (owner 2026-11-29), 13 fielders + 13 pitchers, league/guild_seats.js */
export { GUILD_SEATS, FIELDER_SEATS, PITCHER_SEATS, PITCHER_GROUPS };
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
/* #1303 part 3: a guild whose 總教練 seat is the NPC's plays the automatic lineup (a save left by a 總教練 who has gone does not play) */
const lineupOfGuild = g => lineupAtLock(isNpcRole(g && g.coach) ? null : g);
export { NPC_REF };
/* guild colours (#800 part 8): a fixed palette, so a request can never put its own text into a style; null = none chosen */
export const GUILD_COLORS = ['#c0392b', '#e67e22', '#d4ac0d', '#27ae60', '#16a085', '#2980b9', '#8e44ad', '#7f8c8d'];
/* a guild's base team as the page shows it: null for a guild without one (#1001) */
export const baseView = id => id ? { id, name: TEAMS.find(t => t.id === id)?.name || id } : null;
/* a guild name: the same rule as a player name (#1063), kept in league/freeagents.js; a guild may reuse a league player's name */
export const nameProblem = raw => { const w = playerNameProblem(raw); return w === 'name is already used by a league player' ? '' : w; };

/* #1377 B4: the member log of a guild. Two statements per event: the row (the name is the player's name at that moment) and a prune to the newest LOG_KEEP rows */
export const LOG_KEEP = 40, LOG_SHOW = 20, LOG_KINDS = ['join', 'leave', 'sign', 'remove', 'gone'];
const logSteps = (db, gid, kind, aid, now) => [
  db.prepare('INSERT INTO guild_log (guild_id, at, kind, name) SELECT ?1, ?2, ?3, (SELECT name FROM players WHERE agent_id = ?4)').bind(gid, now, kind, aid),
  db.prepare('DELETE FROM guild_log WHERE guild_id = ?1 AND id <= (SELECT id FROM guild_log WHERE guild_id = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)').bind(gid, LOG_KEEP),
];
const viewOf = async (db, g, viewer) => {
  const all = (await db.prepare(`SELECT m.agent_id, p.agent_id AS pa, p.name, p.kind, p.ovr, p.player FROM guild_members m
    LEFT JOIN players p ON p.agent_id = m.agent_id WHERE m.guild_id = ?1 ORDER BY m.joined_at, m.agent_id`).bind(g.id).all()).results;
  /* #1377 B1: a signed 系統 / 自由市場 seat whose player was claimed by a fan has no player row left: the seat just goes (row deleted, not shown, not counted) */
  const left = all.filter(r => !r.pa && isHeldSeat(r.agent_id));
  const rows = left.length ? all.filter(r => !left.includes(r)) : all;
  if (left.length) await db.batch(left.flatMap(r => [db.prepare('DELETE FROM guild_members WHERE guild_id = ?1 AND agent_id = ?2').bind(g.id, r.agent_id), ...logSteps(db, g.id, 'gone', r.agent_id, Date.now())]));
  const log = (await db.prepare('SELECT at, kind, name FROM guild_log WHERE guild_id = ?1 ORDER BY id DESC LIMIT ?2').bind(g.id, LOG_SHOW).all()).results.map(r => ({ at: r.at, kind: r.kind, name: r.name || null }));
  const lineup = isNpcRole(g.coach) ? lineupAtLock(null) : lineupAtLock(await db.prepare('SELECT batting, sp FROM guild_lineups WHERE guild_id = ?1').bind(g.id).first());
  /* a member's ref names him to the 領隊 for a removal without showing his agent id */
  const refs = await Promise.all(rows.map(async r => (await sha256(`${g.id}:${r.agent_id}`)).slice(0, REF_LEN)));
  return { id: g.id, name: g.name, system: isSystemId(g.id), seats: GUILD_SEATS, taken: rows.filter(r => isSeat(g, r)).length, color: GUILD_COLORS.includes(g.color) ? g.color : null, rest: isResting(g.rest), base: baseView(g.base), created: g.created_at, log, lineup, ...(isNpcRole(g.coach) ? { npcCoach: true } : {}),
    ...(!isSystemId(g.id) && isNpcRole(g.leader) ? { npcLeader: true } : {}),
    /* agent ids never leave the server: roles are flags on the member rows */
    members: rows.map((r, i) => {
      let pos = null; try { const p = JSON.parse(r.player || 'null'); pos = p && (p.pos || p.role) || null; } catch (e) { /* no player */ }
      /* #1040: `npc` = a signed 系統 filler (agent 'sys:<pid>', the same mark exportPage reads); his player is null once the filler row is gone */
      return { ref: refs[i], me: r.agent_id === viewer, leader: r.agent_id === g.leader, coach: r.agent_id === g.coach, ...(isHeldSeat(r.agent_id) ? { npc: true } : {}), player: r.name ? { name: r.name, kind: r.kind, ovr: r.ovr, pos } : null };
    }) };
};
/* #1040: a 系統 filler's agent id is FILLER_PREFIX + pid (functions/lib/agents.js seedSystem); nobody holds it, so the 領隊 signs him (sign / autofill) */
export const FILLER_PREFIX = 'sys:';
const isFiller = id => typeof id === 'string' && id.startsWith(FILLER_PREFIX);
/* #1001 item 5: a 自由市場 player's agent id is FREE_PREFIX + pid (functions/lib/agents.js FREE); a guild holding him is a code-held seat like a filler */
export const FREE_PREFIX = 'free:';
const isHeldSeat = id => isFiller(id) || (typeof id === 'string' && id.startsWith(FREE_PREFIX));
/* #1303 part 4: a seat holds a player. A 領隊 has no player (one account = one role), so his member row (kept: myGuild reads it) is not a seat and a guild
 * holds GUILD_SEATS players next to him; a legacy dual 領隊 who has a player still sits in one. `gid` = the SQL text naming the guild id. */
const seatCount = gid => `(SELECT COUNT(*) FROM guild_members s WHERE s.guild_id = ${gid} AND NOT EXISTS (SELECT 1 FROM guilds l WHERE l.id = s.guild_id
  AND l.leader = s.agent_id AND NOT EXISTS (SELECT 1 FROM players p WHERE p.agent_id = s.agent_id)))`;
const isSeat = (g, r) => !(r.agent_id === g.leader && !r.pa);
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
    WHERE ${seatCount('?2')} < ?4`).bind(agent.id, to, Date.now(), GUILD_SEATS).run();
  return done.meta.changes ? myGuild(db, agent) : null;
};

/* #1308 part 2a (owner 2026-12-03): no entry gate. A guild of any size plays one 公會賽 a night; empty seats are generated stand-ins (league/guild_standin.js).
 * 休賽 is tonight only: guilds.rest holds the UTC+8 day number (league/effort.js utc8Day) of the night the guild sits out, 0 = plays. A press before
 * the earliest lock export of today (the named kickoff minus MAX_WAIT_SEC, league/guild_nightly.js kickoffOf) rests tonight, a later one rests tomorrow.
 * Old values (1 = the persistent switch of #978) are an old day, so they read as expired: no migration. */
export const restNightAt = ms => {
  const day = utc8Day(ms), cut = (day * 86400 + KICKOFF_UTC_HOUR * 3600 - MAX_WAIT_SEC) * 1000;
  return ms < cut ? day : day + 1;
};
/* the night an export taken at `ms` is for: the UTC+8 day of the kickoff the nightly run picks for that moment */
export const exportNightAt = ms => Math.floor(Date.parse(kickoffOf(Math.floor(ms / 1000)).date) / EXPORT_DAY_MS);
/* the view's `rest`: a rest is set for the next night a press would rest (or later) */
export const isResting = (stored, ms = Date.now()) => Number.isInteger(Number(stored)) && Number(stored) >= restNightAt(ms);

/* a guild id: a fan guild's 12 hex, or a 系統工會 id (#916: joining one by choice uses the same join path as an invite) */
export const isGuildId = id => typeof id === 'string' && (/^[0-9a-f]{12}$/.test(id) || isSystemId(id));
const systemList = async (db, except) => {
  const taken = await systemTaken(db);
  return SYSTEM_GUILDS.filter(g => g.id !== except).map(g => ({ id: g.id, name: g.name, base: baseView(g.base)?.name || null, seats: GUILD_SEATS, taken: taken[g.id] || 0 }));
};

/* #1062 part 2: a fan with a player and no guild is on the 自由市場 (a waiting room). `market` = the guilds with a seat for his position
 * (league/guild_wanted.js wantedBy: 先發 / 板凳) and, after RECOMMEND_AFTER_DAYS whole days since his last guild move (guild_fans.moved_day, the
 * day he left), the 推薦球團 (recommendFor: real fan guilds only, not full). Display only: a join is his own tap on POST /api/guild/join. */
const playerPos = raw => { try { const p = JSON.parse(raw || 'null'); return (p && (p.pos || p.role)) || null; } catch (e) { return null; } };
/* #1233 part 2: the nightly hits shards (league/site/preds/hits-<date>.json, written by league/tools/pred_hits.mjs) of the POP_DAYS UTC+8 days ending yesterday,
 * read from the site's own files. A missing / bad file is skipped (人氣 only decays or reads 0, never an error). Display and sort only (rule 10). */
export const PREDS_DIR = 'league/site/preds';
const isoOfDay = d => new Date(d * 86400000).toISOString().slice(0, 10);
export const popShards = async (getJson, now = Date.now()) => {
  const end = utc8Day(now) - 1;
  const got = await Promise.all(Array.from({ length: POP_DAYS }, async (_, i) => {
    const date = isoOfDay(end - i);
    try { const s = await getJson(`${PREDS_DIR}/hits-${date}.json`); return s && typeof s === 'object' && s.guilds ? { date, guilds: s.guilds } : null; } catch (e) { return null; }
  }));
  return got.filter(Boolean);
};
const siteGetter = request => async url => { const x = await fetch(new URL('/' + url, request.url)); return x.ok ? x.json() : null; };
const marketOf = async (db, agent, now = Date.now(), getJson = null) => {
  const me = await db.prepare('SELECT kind, player FROM players WHERE agent_id = ?1').bind(agent.id).first();
  if (!me) return null;
  const fan = await db.prepare('SELECT moved_day FROM guild_fans WHERE agent_id = ?1').bind(agent.id).first();
  const days = fan && fan.moved_day > 0 ? Math.max(0, dayOf(now) - fan.moved_day) : 0;
  const notFull = `${seatCount('g.id')} < ?1`;
  const open = (await db.prepare(`SELECT g.id, g.name, g.base FROM guilds g WHERE ${notFull}`).bind(GUILD_SEATS).all()).results;
  const held = (await db.prepare(`SELECT m.guild_id, p.kind, p.player FROM guild_members m JOIN guilds g ON g.id = m.guild_id
    LEFT JOIN players p ON p.agent_id = m.agent_id WHERE ${notFull}`).bind(GUILD_SEATS).all()).results;
  const shards = getJson ? await popShards(getJson, now) : [], day8 = isoOfDay(utc8Day(now) - 1);
  const byId = new Map(open.map(g => [g.id, { id: g.id, name: g.name, base: baseView(g.base)?.name || null, system: isSystemId(g.id), pop: isSystemId(g.id) ? 0 : popOf(shards, g.id, day8), members: [] }]));
  for (const r of held) byId.get(r.guild_id)?.members.push({ kind: r.kind, pos: playerPos(r.player) });
  const guilds = [...byId.values()], mine = { kind: me.kind, pos: playerPos(me.player) };
  const view = list => list.map(({ guild, seat }) => ({ id: guild.id, name: guild.name, base: guild.base, system: guild.system, seat }));
  return { days, after: RECOMMEND_AFTER_DAYS, wanted: view(wantedBy(guilds, mine)), recommend: view(recommendFor(guilds, mine, days)) };
};

/* GET /api/guild: this agent's guild, or null */
export const mine = guarded(async ({ request, db, agent }) => {
  const g = (await myGuild(db, agent)) || (await placeInSystem(db, agent));
  /* ?join=<guild id>: what the invite link shows before he taps join (name, base, seats; no member names) */
  const code = new URL(request.url).searchParams.get('join');
  const inv = code && isGuildId(code) ? await db.prepare(`SELECT g.id, g.name, g.base, ${seatCount('g.id')} AS n FROM guilds g WHERE g.id = ?1`).bind(code).first() : null;
  const invite = inv ? { id: inv.id, name: inv.name, base: baseView(inv.base)?.name || null, seats: GUILD_SEATS, taken: inv.n } : null;
  /* #916: the 系統工會 a fan may join by choice (name, base, seats taken), when he has none of his own; a placed fan sees the others to switch to */
  const systemGuilds = g && !isSystemId(g.id) ? [] : await systemList(db, g && g.id);
  const getJson = siteGetter(request);
  /* #1635: his own stored overall follows his card first, so the member list, the batting order, the 友誼賽 link and `free` below show the card's number */
  /* #1635 part 2: a guild member's page brings every teammate's row to his card too (followGuild), so the member list and the batting order show one number each */
  if (g) await followGuild(db, g.id, getJson); else await followOvr(db, agent.id, null, getJson);
  /* #1233: a fan guild's own page shows 球團人氣 N (a 系統工會 has none) */
  const view = g ? await viewOf(db, g, agent.id) : null;
  if (view && !view.system) view.pop = popOf(await popShards(getJson), g.id, isoOfDay(utc8Day(Date.now()) - 1));
  const hp = await hasPlayer(db, agent.id);
  /* #1303 part 5b: a playerless 領隊 of a fan guild gets today's 預測 lock count (POST /api/guild/pred), so his 友誼賽 box draws game n + 1 of the slate */
  const leadGames = view && !view.system && g.leader === agent.id && !hp ? await leadGamesToday(db, agent.id, Date.now()) : null;
  /* #1307 part 3b: a guildless fan with a player gets his one-member 球團 entry for the 友誼賽 box (the same freeOf bytes the export carries, so the
   * browser game and the nightly rebuild read the same overall) */
  const free = !g && hp ? freeOf([await db.prepare('SELECT pid, name, kind, ovr, player FROM players WHERE agent_id = ?1').bind(agent.id).first()].filter(Boolean))[0] || null : null;
  return json(200, { ok: true, guild: view, hasPlayer: hp, leadGames, market: g ? null : await marketOf(db, agent, Date.now(), getJson), ...(free ? { free } : {}), invite, systemGuilds, seats: GUILD_SEATS, nameMax: NAME_MAX, colors: GUILD_COLORS });
}, { needKey: true });

/* POST /api/guild { name, recruit? }: found a guild; the founder is 領隊 and 總教練 and the first member. No base team (#1001): a `base` in the body is ignored,
 * and the row stores '' (the column is NOT NULL for the old guilds). #1046: recruit RECRUIT_AUTO fills every other seat with free 系統 fillers in the same
 * batch (the autofill picks, no counted move); RECRUIT_MANUAL (also when `recruit` is absent, as old clients send) leaves them empty. The form defaults to auto. */
export const NO_BASE = '';
export const RECRUIT_AUTO = 'auto';
export const RECRUIT_MANUAL = 'manual';
export const RECRUIT_MODES = [RECRUIT_AUTO, RECRUIT_MANUAL];
/* #1225: site-wide cap on 自動招募 foundings per UTC day (D1's daily limits reset at 00:00 UTC). One such founding writes about 430 rows
 * (audit #1214), and D1 Free allows 100,000 rows written a day: 50 foundings stay near a fifth of that, so 300 throwaway keys cannot use the
 * day's writes. Past it the answer is 429 `autolimit` and the form says to come back tomorrow or recruit by hand (a manual founding is a few rows). */
export const AUTO_FOUNDINGS_PER_DAY = 50;
export const AUTO_LIMIT = 'autolimit';
/* one atomic step on the meta row 'auto_found' = '<day>:<count>': a new day restarts at 1, else +1 while under the cap. changes 0 = cap reached */
const autoFoundStep = (db, now) => db.prepare(`INSERT INTO meta (k, v) VALUES ('auto_found', ?1 || ':1') ON CONFLICT(k) DO UPDATE
  SET v = CASE WHEN v LIKE ?1 || ':%' THEN ?1 || ':' || (CAST(substr(v, length(?1) + 2) AS INTEGER) + 1) ELSE ?1 || ':1' END
  WHERE NOT (v LIKE ?1 || ':%' AND CAST(substr(v, length(?1) + 2) AS INTEGER) >= ?2)`).bind(String(dayOf(now)), AUTO_FOUNDINGS_PER_DAY);
export const create = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body) return fail(400, 'invalid', { reasons: ['no choice given'] });
  const reasons = [], bad = nameProblem(body.name);
  if (bad) reasons.push(bad);
  const recruit = body.recruit === undefined ? RECRUIT_MANUAL : body.recruit;
  if (!RECRUIT_MODES.includes(recruit)) reasons.push(`recruit must be one of ${RECRUIT_MODES.join(', ')}`);
  if (reasons.length) return fail(400, 'invalid', { reasons });
  if (isSystemName(body.name)) return fail(409, 'name');
  /* a fan placed in a 系統工會 may found his own: his seat there is given up in the same batch (#916) */
  const cur = await myGuild(db, agent);
  if (cur && !isSystemId(cur.id)) return fail(409, 'already');
  if (await hasPlayer(db, agent.id)) return fail(409, ROLE);   /* #1303: one account = one role; a 球員 does not found a guild */
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 12), name = body.name.trim(), now = Date.now();
  if (recruit === RECRUIT_AUTO && !(await autoFoundStep(db, now).run()).meta.changes) return fail(429, AUTO_LIMIT);
  const picks = recruit === RECRUIT_AUTO ? autofillPicks(await freeFillers(db), await playersOf(db, 'SELECT kind, player FROM players WHERE agent_id = ?1', agent.id), GUILD_SEATS) : [];   /* #1303 part 4: the founder takes no seat */
  try {
    await db.batch([
      ...(cur ? [db.prepare('DELETE FROM guild_members WHERE agent_id = ?1 AND guild_id = ?2').bind(agent.id, cur.id)] : []),
      /* #1303: the role test sits inside the INSERT: a player of this agent (made at the same moment) leaves leader NULL, the NOT NULL key fails and the batch writes nothing */
      db.prepare('INSERT INTO guilds (id, name, base, leader, coach, created_at) VALUES (?1, ?2, ?3, CASE WHEN EXISTS (SELECT 1 FROM players WHERE agent_id = ?4) THEN NULL ELSE ?4 END, ?6, ?5)').bind(id, name, NO_BASE, agent.id, now, NPC_COACH),
      db.prepare('INSERT INTO guild_members (agent_id, guild_id, joined_at) VALUES (?1, ?2, ?3)').bind(agent.id, id, now),
      ...logSteps(db, id, 'join', agent.id, now),
      ...picks.map(r => seatStep(db, id, r.agent_id, now)),
    ]);
  } catch (e) {
    /* a unique key said no: this fan already founded one (a second tap), or the name is taken */
    const now2 = await myGuild(db, agent);
    return fail(409, now2 && !isSystemId(now2.id) ? 'already' : (await hasPlayer(db, agent.id)) ? ROLE : 'name');
  }
  return json(201, { ok: true, seats: GUILD_SEATS, guild: await viewOf(db, { id, name, base: NO_BASE, leader: agent.id, coach: NPC_COACH, created_at: now }, agent.id) });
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
    AND ${seatCount('?2')} < ?4`).bind(agent.id, g.id, Date.now(), GUILD_SEATS, cur.id).run().catch(() => null)
    : await db.prepare(`INSERT INTO guild_members (agent_id, guild_id, joined_at) SELECT ?1, ?2, ?3
    WHERE ${seatCount('?2')} < ?4`).bind(agent.id, g.id, Date.now(), GUILD_SEATS).run().catch(() => null);
  if (!done) return fail(409, 'already');
  if (!done.meta.changes) return fail(409, 'full');
  if (cur) await db.prepare('UPDATE guilds SET coach = ?3 WHERE id = ?1 AND coach = ?2').bind(cur.id, agent.id, NPC_COACH).run();
  const at = Date.now();
  await db.batch([...(cur && !isSystemId(cur.id) ? logSteps(db, cur.id, 'leave', agent.id, at) : []), ...(isSystemId(g.id) ? [] : logSteps(db, g.id, 'join', agent.id, at))]);
  return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* #1055: the last fan out (a signed 系統 filler / 自由市場 player is a code-held seat, not a fan) dissolves the guild in the same batch.
 * #1303 part 4: a 領隊 leaving while fans are in no longer hands over (every fan owns a player, so 領隊 would be his second role): the 領隊 seat becomes
 * an NPC (npcLeaderOf, unique per guild) and the members keep their seats. */
/* the statements that dissolve a guild: lineup / settings row, every member row (held seats go back to the pool) and the guild row, so its name is free again */
const dissolveSteps = (db, gid) => [
  db.prepare('DELETE FROM guild_lineups WHERE guild_id = ?1').bind(gid),
  db.prepare('DELETE FROM guild_log WHERE guild_id = ?1').bind(gid),
  db.prepare('DELETE FROM guild_members WHERE guild_id = ?1').bind(gid),
  db.prepare('DELETE FROM guilds WHERE id = ?1').bind(gid),
];
/* the member rows of a guild other than `except`, split: { fans: [agent ids], held: n } */
const othersOf = async (db, gid, except) => {
  const ids = (await db.prepare('SELECT agent_id FROM guild_members WHERE guild_id = ?1 AND agent_id <> ?2').bind(gid, except).all()).results.map(r => r.agent_id);
  return { fans: ids.filter(id => !isHeldSeat(id)), held: ids.filter(isHeldSeat).length };
};

/* POST /api/guild/leave: a member leaves; a leaving 總教練's seat goes back to the NPC (#1303 part 3). The last fan out dissolves the guild (#1055), also
 * one led by the NPC 領隊; a 領隊 leaving while fans are in leaves the NPC 領隊 (#1303 part 4) */
export const leave = guarded(async ({ db, agent }) => {
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  const fan = !isSystemId(g.id) && (g.leader === agent.id || isNpcRole(g.leader));
  if (fan && !(await othersOf(db, g.id, agent.id)).fans.length) {
    if (!(await countMove(db, agent))) return limited();
    await db.batch(dissolveSteps(db, g.id));
    return json(200, { ok: true, guild: null, dissolved: true });
  }
  if (!(await countMove(db, agent))) return limited();
  await db.batch([
    db.prepare('UPDATE guilds SET coach = ?3 WHERE id = ?1 AND coach = ?2').bind(g.id, agent.id, NPC_COACH),
    db.prepare('UPDATE guilds SET leader = ?3 WHERE id = ?1 AND leader = ?2').bind(g.id, agent.id, npcLeaderOf(g.id)),
    ...(isSystemId(g.id) ? [] : logSteps(db, g.id, 'leave', agent.id, Date.now())),
    db.prepare('DELETE FROM guild_members WHERE agent_id = ?1 AND guild_id = ?2').bind(agent.id, g.id),
  ]);
  return json(200, { ok: true, guild: null, ...(g.leader === agent.id ? { npcLeader: true } : {}) });
}, { needKey: true });

/* POST /api/guild/leader: #1303 part 4 (one account = one role) ends 交棒領隊: every fan member owns a player, so 領隊 would be his second role.
 * The route stays for old pages and always answers 409 role; a 領隊 who goes leaves (the NPC 領隊 takes the seat). */
export const leader = guarded(async () => fail(409, ROLE), { needKey: true });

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
  /* #1307 part 2: a removed fan gets his guild_fans row (no move counted), so the next GET does not seat him in a 系統工會 again: he is 自由市場 */
  await db.batch([
    db.prepare('UPDATE guilds SET coach = ?3 WHERE id = ?1 AND coach = ?2').bind(g.id, target, NPC_COACH),
    ...logSteps(db, g.id, 'remove', target, Date.now()),
    db.prepare('DELETE FROM guild_members WHERE agent_id = ?1 AND guild_id = ?2').bind(target, g.id),
    ...(isHeldSeat(target) ? [] : [db.prepare('INSERT OR IGNORE INTO guild_fans (agent_id) VALUES (?1)').bind(target)]),
  ]);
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

/* POST /api/guild/rest { rest: true | false } (#978 part 2, #1308 part 2a): the 領隊 sets or clears 今晚休賽 (the guild sits out the next nightly game only,
 * restNightAt; the nightly run reads `rest` from the export). One explicit save, counted as a daily save (#808); setting the value it already has writes nothing. */
export const rest = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || typeof body.rest !== 'boolean') return fail(400, 'invalid', { reasons: ['rest must be true or false'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  if (isSystemId(g.id)) return fail(403, 'system');
  const ms = Date.now(), now = body.rest ? restNightAt(ms) : 0;
  if (isResting(g.rest, ms) === body.rest) return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });   /* unchanged: writes nothing */
  await db.prepare('INSERT OR IGNORE INTO guild_saves (agent_id) VALUES (?1)').bind(agent.id).run();
  if (!((await moveStep(db, 'guild_saves', 'agent_id', agent.id, 'save').run()).meta.changes > 0)) return limited();
  await db.prepare('UPDATE guilds SET rest = ?2 WHERE id = ?1').bind(g.id, now).run();
  return json(200, { ok: true, guild: await viewOf(db, { ...g, rest: now }, agent.id) });
}, { needKey: true });

/* #1303 part 5b: how many 預測 locks a playerless 領隊 holds for today's UTC+8 day (guild_saves.preds, leadLock); 0 when none or unreadable */
export const leadGamesToday = async (db, agentId, now) => {
  const row = await db.prepare('SELECT preds FROM guild_saves WHERE agent_id = ?1').bind(agentId).first().catch(() => null);
  let p = null; try { p = row && row.preds ? JSON.parse(row.preds) : null; } catch (e) { p = null; }
  const today = p && p[utc8Day(now)];
  return Array.isArray(today) ? today.length : 0;
};

/* POST /api/guild/pred { pick } (#1303 part 5): a 領隊 without a player locks a team pick (勝 / 敗 / 總分, league/effort.js LEAD_PICK) of his
 * guild's 友誼賽 into his guild_saves.preds (leadLock: at most EFFORT_GAMES_FULL a UTC+8 day, no growth credit: he has no player). One write,
 * guarded by the text it read (a concurrent call finds it moved: 409 busy). The answer { n, round } seeds the game as POST /api/player/game does.
 * A 領隊 who still has a player (legacy dual role) locks through /api/player/game (409 role); a member is not 領隊 (403); a 系統工會 has no 領隊 (403). */
export const pred = guarded(async ({ request, db, agent, now = Date.now() }) => {
  const body = await readBody(request), pick = cleanPick(body && body.pick);
  if (!pick) return fail(400, 'invalid', { reasons: ['pick must be { id, p } with a team pick'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  if (isSystemId(g.id)) return fail(403, 'system');
  if (await hasPlayer(db, agent.id)) return fail(409, ROLE);
  await db.prepare('INSERT OR IGNORE INTO guild_saves (agent_id) VALUES (?1)').bind(agent.id).run();
  const row = await db.prepare('SELECT preds FROM guild_saves WHERE agent_id = ?1').bind(agent.id).first();
  let before = null; try { before = row && row.preds ? JSON.parse(row.preds) : null; } catch (e) { before = null; }
  const c = leadLock(before, { day8: utc8Day(now), pick, lockedAt: now });
  if (!c.changed) return json(200, { ok: true, locked: false });
  const done = await db.prepare('UPDATE guild_saves SET preds = ?2 WHERE agent_id = ?1 AND preds IS ?3').bind(agent.id, JSON.stringify(c.preds), row ? row.preds : null).run();
  if (!done.meta.changes) return fail(409, 'busy');
  return json(200, { ok: true, locked: true, n: c.lock.n, round: lockRound(c.lock.lockedAt) });
}, { needKey: true });

/* POST /api/guild/coach { ref }: the 領隊 hands the 總教練 seat to a member (the ref from the guild view), or back to the NPC (ref NPC_REF).
 * #1303 part 3: the 領隊 himself is never 總教練 (409 role). */
export const coach = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body || typeof body.ref !== 'string') return fail(400, 'invalid', { reasons: ['no member given'] });
  const g = await myGuild(db, agent);
  if (!g) return fail(404, 'none');
  if (g.leader !== agent.id) return fail(403, 'leader');
  let target = body.ref === NPC_REF ? NPC_COACH : null;
  if (!target) {
    const rows = (await db.prepare('SELECT agent_id FROM guild_members WHERE guild_id = ?1').bind(g.id).all()).results;
    for (const r of rows) if ((await sha256(`${g.id}:${r.agent_id}`)).slice(0, REF_LEN) === body.ref) target = r.agent_id;
  }
  if (target === agent.id) return fail(409, ROLE);
  if (!target || isHeldSeat(target)) return fail(404, 'member');   /* #1040: a 系統 filler (or a signed 自由市場 player) never takes the 總教練 seat */
  if (target !== g.coach) {
    if (!(await countMove(db, agent))) return limited();
    await db.prepare('UPDATE guilds SET coach = ?2 WHERE id = ?1').bind(g.id, target).run();
  }
  return json(200, { ok: true, guild: await viewOf(db, { ...g, coach: target }, agent.id) });
}, { needKey: true });

/* #1040: the 領隊 fills his own guild's seats with 系統 fillers (agent 'sys:<pid>') nobody can invite. A filler sits in one guild at most
 * (guild_members.agent_id is the key) and the seat check is part of each INSERT, like `join`. sign = one filler, one counted move; autofill = every open
 * seat in one batch, one counted move. #1046 (26-man roster): first one filler per fielding position nobody covers, then pitchers per role group
 * (PITCHER_GROUPS: SP, relief, CL, members' own counted), then best overall while his kind has room (FIELDER_SEATS batters, PITCHER_SEATS pitchers). */
export const PID_MAX = 64;                         /* characters of a player id in a request */
export const FIELD_POSITIONS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const seatStep = (db, gid, aid, now) => db.prepare(`INSERT OR IGNORE INTO guild_members (agent_id, guild_id, joined_at) SELECT ?1, ?2, ?3
  WHERE ${seatCount('?2')} < ?4`).bind(aid, gid, now, GUILD_SEATS);
const posOf = row => { try { const p = JSON.parse(row.player || 'null'); return (p && (p.pos || p.role)) || ''; } catch (e) { return ''; } };
/* pure: which free fillers ({ agent_id, kind, ovr, player }) fill `open` seats of a guild whose members' players are `have` ({ kind, player }) */
export const autofillPicks = (free, have, open) => {
  const pool = [...free].sort((a, b) => b.ovr - a.ovr || String(a.agent_id).localeCompare(String(b.agent_id))), out = [];
  const take = test => { const i = pool.findIndex(test); if (i < 0 || out.length >= open) return false; out.push(pool.splice(i, 1)[0]); return true; };
  const covered = new Set(have.filter(m => m.kind === 'bat').map(posOf)), room = { bat: FIELDER_SEATS, pit: PITCHER_SEATS };
  for (const m of have) if (room[m.kind] !== undefined) room[m.kind]--;
  const takeKind = test => take(r => room[r.kind] > 0 && test(r)) && room[out[out.length - 1].kind]--;
  for (const pos of FIELD_POSITIONS) if (!covered.has(pos)) takeKind(r => r.kind === 'bat' && posOf(r) === pos);
  for (const { roles, seats } of PITCHER_GROUPS) {
    const inGroup = r => r.kind === 'pit' && roles.includes(posOf(r));
    for (let n = have.filter(inGroup).length; n < seats && takeKind(inGroup); n++);
  }
  while (takeKind(() => true));
  return out;
};
const leaderGuild = async (db, agent) => {
  const g = await myGuild(db, agent);
  if (!g) return { no: fail(404, 'none') };
  return g.leader !== agent.id || isSystemId(g.id) ? { no: fail(403, 'leader') } : { g };
};
/* the players ({ kind, player }) a guild already has, and every 系統 filler in no guild: what autofillPicks reads (autofill and an auto create) */
const playersOf = async (db, sql, arg) => (await db.prepare(sql).bind(arg).all()).results;
const freeFillers = async db => {
  const free = (await db.prepare(`SELECT p.agent_id, p.kind, p.ovr, p.player FROM players p WHERE ${sysRange('p.agent_id')}
    AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.agent_id = p.agent_id)`).all()).results;   /* #1225: a key range, not LIKE */
  return [...free, ...await refillFillers(db, free)];   /* #1048: the pool tops itself up, so every guild (autofill, 自動招募 create) can reach a full roster */
};
const seatsTaken = async (db, gid) => (await db.prepare(`SELECT ${seatCount('?1')} AS n`).bind(gid).first()).n;

/* POST /api/guild/sign { pid }: the 領隊 signs one player nobody holds: a free 系統 filler (agent 'sys:<pid>', #1040) or a 自由市場 player
 * (agent 'free:<pid>': released, or a stored leaver; #1001 item 5). No draw, no price: first come first served. The member row is keyed by that agent id,
 * so exactly one guild has him (409 taken) and the seat check is part of the INSERT (409 full); 409 notsys = neither kind. One counted move (#808).
 * A signed 自由市場 player leaves GET /api/freeagents while he is held; `remove` (or his guild going away) puts him back. */
export const sign = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request), pid = body && typeof body.pid === 'string' && body.pid && body.pid.length <= PID_MAX ? body.pid : null;
  if (!pid) return fail(400, 'invalid', { reasons: ['pid must be a player id'] });
  const { g, no } = await leaderGuild(db, agent);
  if (no) return no;
  const row = await db.prepare('SELECT agent_id FROM players WHERE agent_id IN (?1, ?2)').bind(FILLER_PREFIX + pid, FREE_PREFIX + pid).first();
  if (!row) return fail(409, 'notsys');
  const aid = row.agent_id;
  if (await db.prepare('SELECT 1 AS x FROM guild_members WHERE agent_id = ?1').bind(aid).first()) return fail(409, 'taken');
  if ((await seatsTaken(db, g.id)) >= GUILD_SEATS) return fail(409, 'full');
  if (!(await countMove(db, agent))) return limited();
  if (!(await seatStep(db, g.id, aid, Date.now()).run()).meta.changes) return fail(409, (await db.prepare('SELECT 1 AS x FROM guild_members WHERE agent_id = ?1').bind(aid).first()) ? 'taken' : 'full');
  await db.batch(logSteps(db, g.id, 'sign', aid, Date.now()));
  return json(200, { ok: true, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* POST /api/guild/autofill: the 領隊 fills every open seat (up to GUILD_SEATS) with free 系統 fillers; a full guild writes nothing. `signed` = seats filled */
export const autofill = guarded(async ({ db, agent }) => {
  const { g, no } = await leaderGuild(db, agent);
  if (no) return no;
  const open = GUILD_SEATS - (await seatsTaken(db, g.id));
  if (open <= 0) return json(200, { ok: true, signed: 0, guild: await viewOf(db, g, agent.id) });
  const have = await playersOf(db, 'SELECT p.kind, p.player FROM guild_members m JOIN players p ON p.agent_id = m.agent_id WHERE m.guild_id = ?1', g.id);
  const picks = autofillPicks(await freeFillers(db), have, open);
  if (!picks.length) return json(200, { ok: true, signed: 0, guild: await viewOf(db, g, agent.id) });
  if (!(await countMove(db, agent))) return limited();
  const now = Date.now(), done = await db.batch(picks.map(r => seatStep(db, g.id, r.agent_id, now)));
  const signed = done.reduce((n, d) => n + (d.meta.changes || 0), 0);
  await db.batch(picks.filter((r, i) => done[i].meta.changes).flatMap(r => logSteps(db, g.id, 'sign', r.agent_id, now)));
  return json(200, { ok: true, signed, guild: await viewOf(db, g, agent.id) });
}, { needKey: true });

/* GET /api/guilds/export[?after=<guild id>]: every guild with its members and saved settings for the nightly Node run (#809 part 2), one page at a time.
 * Public data only (the shape league/guild_night.js reads): no agent id, no member ref. Keyset paging by guild id, EXPORT_PAGE guilds a page; `next` is the
 * last id of a full page (pass it as ?after=), null on the last one. `settings` stays null until the settings store exists (#795). `sp` = the guild's saved starter slot (#918 part 10).
 * #1635 part 4: before a guild's rows are read, followGuild brings every member's stored overall to his card, so a guild nobody opened that day plays
 * at the number on the cards. The site reads for that (standings.json + one line shard per member) are shared by the whole page (one memo) and capped at
 * EXPORT_READS: a guild starts only while 1 + GUILD_SEATS more reads still fit, otherwise the page ends early and `next` is its last guild. Writes only
 * the small guarded column follows (never the player JSON); a failed follow leaves the stored numbers and the export still answers. */
export const EXPORT_PAGE = 50;
/* Cloudflare Workers free plan: 50 subrequests per request (developers.cloudflare.com/workers/platform/limits); 10 kept for anything else on the page */
export const EXPORT_READS = 40;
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
  const all = (await db.prepare('SELECT g.id, g.name, g.base, g.leader, g.coach, g.rest, l.batting, l.sp FROM guilds g LEFT JOIN guild_lineups l ON l.guild_id = g.id WHERE g.id > ?1 ORDER BY g.id LIMIT ?2').bind(after, EXPORT_PAGE).all()).results;
  const gs = await followPage(db, all, siteGetter(request));
  const mem = gs.length ? (await db.prepare(`SELECT m.guild_id, m.agent_id, m.joined_at, p.pid, p.name, p.kind, p.ovr, p.player, s.agentset, s.preds, a.day AS seen FROM guild_members m LEFT JOIN players p ON p.agent_id = m.agent_id
    LEFT JOIN guild_saves s ON s.agent_id = m.agent_id LEFT JOIN agent_seen a ON a.agent_id = m.agent_id WHERE m.guild_id IN (${gs.map((_, i) => '?' + (i + 1)).join(',')}) ORDER BY m.guild_id, m.joined_at, m.agent_id`).bind(...gs.map(g => g.id)).all()).results : [];
  const ms = Date.now(), today = Math.floor(ms / EXPORT_DAY_MS), night = exportNightAt(ms);
  const guilds = gs.map(g => ({ id: g.id, name: g.name, base: g.base, settings: null, ...(Number(g.rest) === night ? { rest: true } : {}),   /* #1308: only the night it was set for */ ...idleOf(g, mem, today), sp: lineupOfGuild(g).sp, ...(lineupOfGuild(g).saved ? { bo: lineupOfGuild(g).batting } : {}),   /* #918 part 10: the saved starter (rotation slot), 0 when nothing is saved */
    members: mem.filter(r => r.guild_id === g.id).map(r => {
      let pos = null; try { const p = JSON.parse(r.player || 'null'); pos = p && (p.pos || p.role) || null; } catch (e) { /* no player */ }
      /* #795 part 4b: his stored 經紀人 set (canonical, functions/lib/agentset_store.js) rides along as `tactics`, only when it is not all-neutral,
       * so the nightly lock freezes it into his games (league/guild_night.js freeze) and a fan without a set exports exactly as before */
      const set = r.name ? storedSet(r.agentset, r.pid, r.kind) : null, tactics = set && !isNeutral(set) ? { tactics: set } : {};
      /* #978: `npc` marks a seat held by a code-generated player (agent 'sys:<pid>' / player.system), `joined` = the UTC day (days since 1970) he took the seat */
      const npc = /^(sys|free):/.test(r.agent_id) || /"system":\s*true/.test(r.player || '') ? { npc: true } : {};
      return { leader: r.agent_id === g.leader, coach: r.agent_id === g.coach, player: r.name ? { name: r.name, kind: r.kind, ovr: r.ovr, pos, ...npc, joined: Math.floor(r.joined_at / EXPORT_DAY_MS), ...tactics } : null };
    }) }));
  const free = after ? [] : await followRows(db, await freeRows(db));   /* #1307 part 3a: guildless players ride on the first page only, once per export; #1635 part 5: at his card's overall */
  return json(200, { ok: true, guilds, preds: predsOf([...mem, ...free]), ...(after ? {} : { free: freeOf(free) }), next: gs.length < all.length || all.length === EXPORT_PAGE ? gs[gs.length - 1].id : null });
});
/* #1635 part 4: followGuild for the guilds of one export page, in id order, under one memo of site reads (EXPORT_READS). Returns the guilds the page keeps:
 * the first one always (a page never stalls), then each next one while 1 + GUILD_SEATS more reads fit. */
export const followPage = async (db, gs, getJson, now = Date.now()) => {
  const memo = new Map(), get = u => memo.has(u) ? memo.get(u) : (memo.set(u, Promise.resolve().then(() => getJson(u))), memo.get(u));
  const kept = [];
  for (const g of gs) {
    if (kept.length && memo.size + 1 + GUILD_SEATS > EXPORT_READS) break;
    kept.push(g);
    try { await followGuild(db, g.id, get, now); } catch (e) { /* the stored numbers stay; the nightly run still gets its export */ }
  }
  return kept;
};
/* #1307 part 3a: a guildless player (自由市場: a fan's own player, agent not 'sys:' / 'free:', no guild_members row) who has 預測 locks plays his 友誼賽 as
 * the one-member 球團 'free-<pid>' (league/friendly_free.js). The nightly recompute (league/tools/pred_hits.mjs guildsOf) finds that 球團 in the page-level
 * `free` list and his locks in `preds` with guild 'free-<pid>'. Only players with locks: nobody else's game is rebuilt. Rows carry guild_id = 'free-<pid>'. */
const freeRows = async db => ((await db.prepare(`SELECT p.pid, p.name, p.kind, p.ovr, p.player, p.ratings, p.created_at FROM players p WHERE p.agent_id NOT LIKE 'sys:%' AND p.agent_id NOT LIKE 'free:%'
    AND p.player LIKE '%"preds"%' AND NOT EXISTS (SELECT 1 FROM guild_members m WHERE m.agent_id = p.agent_id) ORDER BY p.pid`).all()).results || [])
  .map(r => ({ ...r, guild_id: freeGuildId(r.pid) })).filter(r => r.guild_id);
export const freeOf = rows => rows.map(r => {
  let pos = null; try { const p = JSON.parse(r.player || 'null'); pos = p && (p.pos || p.role) || null; } catch (e) { /* no player */ }
  return freeExport(r.pid, { name: r.name, kind: r.kind, ovr: r.ovr, pos });
}).filter(Boolean);
/* #1208 part 3: the 預測 locks of this page's members (player.preds, league/effort.js creditGame, kept PRED_KEEP_DAYS) for the nightly replay
 * (league/pred_hits.js locksOf). A page-level list, so the guild objects the nightly lock freezes stay as they were. One row per lock:
 * { pid, guild, d (UTC+8 day), n, pick, lockedAt, roles }, sorted by pid, d, n. A member without locks adds nothing.
 * #1303 part 5: a playerless 領隊's locks (guild_saves.preds, POST /api/guild/pred) come as pid LEAD_PID(guild) with roles ['leader']. */
export { LEAD_PID };
export const predsOf = mem => {
  const out = [];
  for (const r of mem) {
    if (!r.pid && r.preds) {
      let p = null; try { p = JSON.parse(r.preds); } catch (e) { p = null; }
      for (const [d, list] of Object.entries(p || {})) for (const x of Array.isArray(list) ? list : []) {
        if (x && Number.isInteger(x.n) && x.pick) out.push({ pid: LEAD_PID(r.guild_id), guild: r.guild_id, d: Number(d), n: x.n, pick: x.pick, lockedAt: x.lockedAt, roles: ['leader'] });
      }
      continue;
    }
    if (!r.pid || !r.player || !r.player.includes('"preds"')) continue;
    let p = null; try { p = JSON.parse(r.player); } catch (e) { continue; }
    for (const [d, list] of Object.entries((p && p.preds) || {})) for (const x of Array.isArray(list) ? list : []) {
      if (x && Number.isInteger(x.n) && x.pick) out.push({ pid: r.pid, guild: r.guild_id, d: Number(d), n: x.n, pick: x.pick, lockedAt: x.lockedAt, roles: x.roles || [] });
    }
  }
  return out.sort((a, b) => (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : a.d - b.d || a.n - b.n));
};

export { methodNotAllowed };
