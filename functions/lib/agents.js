/* Fan agents and created free agents, first version of #167 (slice 2, #179). Shared by the routes in functions/api/
 * (agent.js, agent/draw.js, player.js, freeagents.js); this file exports no onRequest, so it is not a route itself.
 * Storage: the D1 binding DB (Preview environment only). No binding, or a production host name: every call answers
 * 503 {"ok":false,"why":"closed"} and the page says 「還沒開放」. Tables are created here when missing.
 * Account: the browser makes a random 32-byte key (64 hex characters) and sends it as `Authorization: Bearer <key>`.
 * The server keeps only SHA-256(key). No password, no e-mail, no cookie.
 * Who counts: the owner's word in #179. Game outcomes are never touched here (rule 10): a created player is a row. */
import { validateBodyPoints } from '../../league/bodypad.js';
import { validateCreate, makePlayer, drawName, CREATE, PLACES, DEFAULT_PLACE, isPlace } from '../../league/freeagents.js';
import { releaseInactive, canClaim, FREE_TIER } from '../../league/inactive.js';
import { withExperience, playedByGrowthDay, dateOfStandings } from '../../league/experience.js';
import { growTo, viewOf, checkpointOf, npcAgeAt, CKPT_EVERY } from '../../league/growth.js';
import { POT_START, npcSplit } from '../../league/training.js';
import { creditGame, utc8Day, lockRound, EFFORT_GAMES_FULL } from '../../league/effort.js';
import { PRED_P_MIN, PRED_P_MAX } from '../../league/predict.js';
import { BANDS, PRESETS, PEN } from '../../league/friendly_choice.js';
import { memberKey, shardUrl } from '../../league/guild_lines.js';
import { GUILD_DIR } from '../../league/guild_night.js';
import { PITCHER_GROUPS } from '../../league/guild_seats.js';
import { SYSTEM_GUILDS, NPC_COACH } from '../../league/system_guild.js';
import { refusal as claimRefusal, claimPlayer, REFUSED as CLAIM_REFUSED, TIER as CLAIM_TIER } from '../../league/claim.js';
import { sitePlayer } from '../../league/site_roster.js';
import { ratingsOf } from '../../league/ratings.js';
import SNAPSHOT from '../../league/site/players_snapshot.js';   /* #1021: no import attribute (the Cloudflare bundler cannot parse it); generated from players.json */

export const AGENTS_PER_DAY = 300;        /* new agents per UTC day, in total */
export const AGENTS_PER_ADDRESS_PER_DAY = 3;  /* new agents per UTC day from one address */
/* #1225: the 系統 filler rows (agent_id 'sys:<pid>') as a primary-key range, never `LIKE 'sys:%'` (LIKE cannot use the key index, so it read every
 * players row). ';' is the character after ':', so the range holds exactly the ids that start with 'sys:'. `col` may carry a table alias. */
export const sysRange = (col = 'agent_id') => `${col} >= 'sys:' AND ${col} < 'sys;'`;
export const PAGE_SIZE = 20;
export const MAX_PAGE = 0;                /* #806: the list has no page numbers any more (OFFSET reads every skipped row); `page` must be 0, later pages use `after` */
export const SYSTEM_PER_KIND = 10;        /* 系統 fillers kept per kind until real fans take their places (#437) */
export const FILLER_FLOOR_PER_KIND = 13;  /* #1048: free 系統 fillers kept per kind (13 batters + 13 pitchers = one full 26 roster); below it the pool refills */
export const FILLER_REFILL_CAP = 40;      /* #1048: fillers made by one request at most */
export const FILLER_FIELD = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];  /* positions a refilled pool must still offer (as guild.js FIELD_POSITIONS) */
export const SYSTEM_SEED = 437000;        /* filler i of a kind uses seed SYSTEM_SEED + i (+ 500 for pitchers) */
const BODY_MAX = 1000;                    /* characters of a request body */
const PAGES_HOST = 'cloudball-3uy.pages.dev';

/* The same host rule as ui/site.js (tests/agent.check.mjs keeps the two equal): dev = localhost and every subdomain
 * of the Pages project; anything else, the bare Pages host included, is production. */
export const isDev = hostname => {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === '' || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.slice(-(PAGES_HOST.length + 1)) === '.' + PAGES_HOST;
};

export const json = (status, body, headers) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});
export const fail = (status, why, more) => json(status, { ok: false, why, ...more });
export const methodNotAllowed = allow => () => new Response(null, { status: 405, headers: { Allow: allow } });

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const randomSalt = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const DAY_MS = 86400000;
const today = () => new Date().toISOString().slice(0, 10);
const KEY = /^Bearer ([0-9a-f]{64})$/;

/* #806: one sort column per ability key (-1 = he has none, a batter has no stuff), kept in step with ovr: written on create and on every growth
 * write-back, so an ability sort reads the grown numbers the list shows (the stored `ratings` stay the creation ones) and each sort has its own index. */
const ABILS = ['con', 'pow', 'eye', 'spd', 'arm', 'stuff', 'ctrl', 'pot'];
const ACOL_DDL = ABILS.map(k => `a_${k} INTEGER NOT NULL DEFAULT -1`).join(', ');
const ACOL_SET = ABILS.map((k, i) => `a_${k} = ?${i + 4}`).join(', ');
const abilsOf = ratings => ABILS.map(k => Number.isFinite(ratings && ratings[k]) ? Math.round(ratings[k]) : -1);
const SORT_INDEXES = [
  'CREATE INDEX IF NOT EXISTS players_pid ON players (pid)',   /* #627 part 9: the fans export pages by pid */
  'CREATE INDEX IF NOT EXISTS players_ovr2 ON players (ovr DESC, created_at DESC, pid DESC)',
  'CREATE INDEX IF NOT EXISTS players_new2 ON players (created_at DESC, pid DESC)',
  ...ABILS.map(k => `CREATE INDEX IF NOT EXISTS players_a_${k} ON players (a_${k} DESC, ovr DESC, created_at DESC, pid DESC)`),
];
const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS agents (id TEXT PRIMARY KEY, seed INTEGER NOT NULL, created_at INTEGER NOT NULL)',
  `CREATE TABLE IF NOT EXISTS players (agent_id TEXT PRIMARY KEY, pid TEXT NOT NULL, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL,
     ovr INTEGER NOT NULL, player TEXT NOT NULL, ratings TEXT NOT NULL, created_at INTEGER NOT NULL, ${ACOL_DDL})`,
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  /* #435: a released player keeps his row (name, ratings, history); players.agent_id becomes 'free:<pid>' (never a 64-hex agent id)
   and this table remembers the former agent, who alone may take him back while nobody else has */
  'CREATE TABLE IF NOT EXISTS releases (pid TEXT PRIMARY KEY, former TEXT NOT NULL, released_at INTEGER NOT NULL)',
  /* #628 part 2: the last UTC day (whole days since 1970) each agent made a keyed call; day only, no time, no address. The daily sweep reads it. */
  'CREATE TABLE IF NOT EXISTS agent_seen (agent_id TEXT PRIMARY KEY, day INTEGER NOT NULL)',
  /* abuse counters: the day only, never next to an agent; both tables lose every row of an older day on the next sign-up */
  'CREATE TABLE IF NOT EXISTS reg_salt (day TEXT PRIMARY KEY, salt TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS reg_seen (day TEXT NOT NULL, h TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS reg_seen_day ON reg_seen (day, h)',
  /* #800 part 1: a guild (functions/lib/guild.js). leader / coach are agent ids; one guild per fan = guild_members.agent_id is the key */
  `CREATE TABLE IF NOT EXISTS guilds (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, base TEXT NOT NULL, leader TEXT NOT NULL UNIQUE,
     coach TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS guild_members (agent_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, joined_at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS guild_members_guild ON guild_members (guild_id)',
  /* #800 part 2: the fan's own move counter (caps.js kind 'move'); it outlives the member row, which a leave deletes. One row per fan, made on his first move */
  'CREATE TABLE IF NOT EXISTS guild_fans (agent_id TEXT PRIMARY KEY, moved_day INTEGER NOT NULL DEFAULT 0, moves_today INTEGER NOT NULL DEFAULT 0)',
  /* #808: the fan's own save counter (caps.js kind 'save'), one row per fan, made on his first counted save.
   #795 part 4: `agentset` = his player's 經紀人 set in that same row ({"pid","set"} JSON, functions/lib/agentset_store.js), so a save is one row write */
  'CREATE TABLE IF NOT EXISTS guild_saves (agent_id TEXT PRIMARY KEY, saved_day INTEGER NOT NULL DEFAULT 0, saves_today INTEGER NOT NULL DEFAULT 0, agentset TEXT, preds TEXT)',
  /* #800 part 3: the 總教練's saved lineup, one row per guild (guild.js): order = JSON of the nine batting-slot numbers in batting order, sp = rotation slot */
  'CREATE TABLE IF NOT EXISTS guild_lineups (guild_id TEXT PRIMARY KEY, batting TEXT NOT NULL, sp INTEGER NOT NULL, saved_at INTEGER NOT NULL)',
  /* #1377 B4: who joined / left / was signed / was removed, written by the routes in functions/lib/guild.js (kind join|leave|sign|remove|gone; name = the player's name then, null for a 領隊 without a player) */
  'CREATE TABLE IF NOT EXISTS guild_log (id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT)',
  'CREATE INDEX IF NOT EXISTS guild_log_guild ON guild_log (guild_id, id)',
];
/* #437: a 系統 filler is a players row whose agent_id is 'sys:<pid>' (no agent holds it) and whose player JSON has system:true.
 * Even spread of the budget, positions / roles in turn, so nobody is a star; made once, marked in `meta`. */
export const systemChoice = (kind, i) => {
  const keys = CREATE.keys[kind], per = Math.round(CREATE.budget[kind] / keys.length), look = { head: 0, skin: 0, hair: 0 };
  const points = Object.fromEntries(keys.map(k => [k, per])); points[keys[0]] += CREATE.budget[kind] - per * keys.length;
  return kind === 'bat' ? { kind, pos: CREATE.positions[i % CREATE.positions.length], bats: 'R', build: 'normal', look, points }
    : { kind, role: CREATE.roles[i % CREATE.roles.length], throws: 'R', build: 'normal', look, points };
};
/* #1048 pure: which fillers to make so the free pool ({ kind, player } rows) holds FILLER_FLOOR_PER_KIND of each kind and every fielding position.
 * `next` = { bat, pit }: the next unused index of each kind (the seed index, as systemChoice). At most FILLER_REFILL_CAP; [] when the pool is enough. */
export const refillPlan = (free, next) => {
  const posOf = r => { try { const p = JSON.parse(r.player || 'null'); return (p && (p.pos || p.role)) || ''; } catch (e) { return ''; } };
  const have = { bat: 0, pit: 0 }, covered = new Set(), inGroup = PITCHER_GROUPS.map(() => 0), idx = { ...next }, out = [];
  const groupOf = role => PITCHER_GROUPS.findIndex(g => g.roles.includes(role));
  const add = (kind, role) => { have[kind]++; if (kind === 'bat') covered.add(role); else if (groupOf(role) >= 0) inGroup[groupOf(role)]++; };
  for (const r of free) if (r.kind in have) add(r.kind, posOf(r));
  const pitHole = () => PITCHER_GROUPS.some((g, k) => inGroup[k] < g.seats);   /* a free pool must hold a whole rotation / bullpen / closer, not just 13 arms */
  while (out.length < FILLER_REFILL_CAP) {
    const kind = have.bat < FILLER_FLOOR_PER_KIND || FILLER_FIELD.some(p => !covered.has(p)) ? 'bat' : have.pit < FILLER_FLOOR_PER_KIND || pitHole() ? 'pit' : null;
    if (!kind) break;
    const i = idx[kind]++, ch = systemChoice(kind, i);
    add(kind, kind === 'bat' ? ch.pos : ch.role);
    out.push({ kind, i });
  }
  return out;
};
/* #1048: tops the free pool up with the seeded maker (same seeds as seedSystem, indexes counted on in `meta`); ids / names are deterministic, a second
 * request making the same filler is ignored (INSERT OR IGNORE on the agent id). `free` = the free filler rows the caller read; returns the new rows. */
export const refillFillers = async (db, free) => {
  const keys = ['system_next_bat', 'system_next_pit'];
  const metas = await Promise.all(keys.map(k => db.prepare('SELECT v FROM meta WHERE k = ?1').bind(k).first()));
  const next = { bat: Math.max(SYSTEM_PER_KIND, Number(metas[0]?.v) || 0), pit: Math.max(SYSTEM_PER_KIND, Number(metas[1]?.v) || 0) };
  const plan = refillPlan(free, next);
  if (!plan.length) return [];
  const now = Date.now(), steps = [], rows = [], used = new Set();
  /* players.name is UNIQUE and INSERT OR IGNORE would drop a filler whose drawn name is taken (the roster then seats a ghost): draw the next name instead */
  const freeDraw = async seed => {
    for (let d = 0; d <= CREATE.maxNameDraw; d++) {
      const name = drawName(seed, d);
      if (!used.has(name) && !(await db.prepare('SELECT 1 AS x FROM players WHERE name = ?1').bind(name).first())) return d;
    }
    return 0;
  };
  for (const [n, { kind, i }] of plan.entries()) {
    const seed = SYSTEM_SEED + (kind === 'pit' ? 500 : 0) + i, nameDraw = await freeDraw(seed);
    const { player, ratings } = makePlayer(seed, { ...systemChoice(kind, i), nameDraw });
    used.add(player.name);
    const json = JSON.stringify({ ...player, system: true });
    steps.push(db.prepare(`INSERT OR IGNORE INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at, ${ABILS.map(k => `a_${k}`)}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ${ABILS.map((k, j) => `?${j + 9}`)})`)
      .bind('sys:' + player.id, player.id, player.name, kind, ratings.ovr, json, JSON.stringify(ratings), now - n, ...abilsOf(ratings)));
    rows.push({ agent_id: 'sys:' + player.id, kind, ovr: ratings.ovr, player: json });
  }
  for (const kind of ['bat', 'pit']) {
    const top = Math.max(next[kind], ...plan.filter(x => x.kind === kind).map(x => x.i + 1));
    steps.push(db.prepare('INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = MAX(CAST(v AS INTEGER), CAST(?2 AS INTEGER))').bind('system_next_' + kind, String(top)));
  }
  await db.batch(steps);
  return rows;
};
const seedSystem = async db => {
  if (await db.prepare("SELECT 1 AS x FROM meta WHERE k = 'system_seeded'").first()) return;
  const steps = [], now = Date.now();
  for (const kind of CREATE.kinds) for (let i = 0; i < SYSTEM_PER_KIND; i++) {
    const { player, ratings } = makePlayer(SYSTEM_SEED + (kind === 'pit' ? 500 : 0) + i, { ...systemChoice(kind, i), nameDraw: 0 });
    steps.push(db.prepare(`INSERT OR IGNORE INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at, ${ABILS.map(k => `a_${k}`)}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ${ABILS.map((k, i) => `?${i + 9}`)})`)
      .bind('sys:' + player.id, player.id, player.name, kind, ratings.ovr, JSON.stringify({ ...player, system: true }), JSON.stringify(ratings), now - i, ...abilsOf(ratings)));
  }
  steps.push(db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('system_seeded', '1')"));
  await db.batch(steps);
};
/* #916 (#800 part 5): one 系統工會 row per league team (league/system_guild.js), leader / coach 'npc:<team>'. INSERT OR IGNORE keeps an existing row;
 * if a fan guild already holds the team's name, the second statement gives the 系統工會 the name with a （系統） mark instead */
const seedSystemGuilds = db => db.batch(SYSTEM_GUILDS.flatMap(g => [g.name, `${g.name}（系統）`].map(name =>
  db.prepare('INSERT OR IGNORE INTO guilds (id, name, base, leader, coach, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 0)').bind(g.id, name, g.base, g.leader, g.coach))));
const ready = new WeakMap();
/* #806 migration, once per database (meta 'abil_cols'): a table made before has no a_* columns: add them, fill them from the stored ratings, then index */
const migrateAbils = async db => {
  if (!(await db.prepare("SELECT 1 AS x FROM meta WHERE k = 'abil_cols'").first())) {
    const have = new Set(((await db.prepare("SELECT name FROM pragma_table_info('players')").all()).results || []).map(r => r.name));
    const add = ABILS.filter(k => !have.has(`a_${k}`));
    if (add.length) await db.batch(add.map(k => db.prepare(`ALTER TABLE players ADD COLUMN a_${k} INTEGER NOT NULL DEFAULT -1`)));
    await db.prepare(`UPDATE players SET ${ABILS.map(k => `a_${k} = COALESCE(CAST(json_extract(ratings, '$.${k}') AS INTEGER), -1)`).join(', ')}`).run();
    await db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('abil_cols', '1')").run();
  }
  await db.batch(SORT_INDEXES.map(x => db.prepare(x)));
};
/* #795 part 4 migration: a guild_saves table made before has no agentset column */
const migrateSaves = async db => {
  const have = new Set(((await db.prepare("SELECT name FROM pragma_table_info('guild_saves')").all()).results || []).map(r => r.name));
  if (!have.has('agentset')) await db.prepare('ALTER TABLE guild_saves ADD COLUMN agentset TEXT').run();
  /* #1303 part 5: a playerless 領隊's 預測 locks (league/effort.js leadLock) */
  if (!have.has('preds')) await db.prepare('ALTER TABLE guild_saves ADD COLUMN preds TEXT').run();
};
/* #800 part 8 migration: a guilds table made before has no colour column (null = no colour chosen) */
const migrateGuildColor = async db => {
  const have = new Set(((await db.prepare("SELECT name FROM pragma_table_info('guilds')").all()).results || []).map(r => r.name));
  if (!have.has('color')) await db.prepare('ALTER TABLE guilds ADD COLUMN color TEXT').run();
};
/* #978 migration: a guilds table made before has no 休賽 flag (0 = plays, 1 = the 領隊 pressed 休賽) */
const migrateGuildRest = async db => {
  const have = new Set(((await db.prepare("SELECT name FROM pragma_table_info('guilds')").all()).results || []).map(r => r.name));
  if (!have.has('rest')) await db.prepare('ALTER TABLE guilds ADD COLUMN rest INTEGER NOT NULL DEFAULT 0').run();
};
/* #1303 part 3 migration, once per database (meta 'npc_coach'): a fan guild whose 領隊 still holds 總教練 gives the seat to the NPC (a 系統工會 keeps its own NPC) */
export const migrateNpcCoach = async db => {
  if (await db.prepare("SELECT 1 AS x FROM meta WHERE k = 'npc_coach'").first()) return;
  await db.batch([
    db.prepare("UPDATE guilds SET coach = ?1 WHERE coach = leader AND id NOT LIKE 'sys-%'").bind(NPC_COACH),
    db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('npc_coach', '1')"),
  ]);
};
const ensure = db => { if (!ready.has(db)) ready.set(db, db.batch(SCHEMA.map(s => db.prepare(s))).then(() => migrateAbils(db)).then(() => migrateSaves(db)).then(() => migrateGuildColor(db)).then(() => migrateGuildRest(db)).then(() => migrateNpcCoach(db)).then(() => seedSystem(db)).then(() => seedSystemGuilds(db)).catch(e => { ready.delete(db); throw e; })); return ready.get(db); };

/* every handler: closed unless the binding exists on a dev host; one small catch so nothing ever breaks the page */
export const guarded = (handler, { needKey = false } = {}) => async ctx => {
  try {
    const { request, env } = ctx;
    if (!env || !env.DB || !isDev(new URL(request.url).hostname)) return fail(503, 'closed');
    const db = env.DB;
    await ensure(db);
    let agent = null;
    if (needKey) {
      const m = KEY.exec(request.headers.get('authorization') || '');
      if (!m) return fail(401, 'key');
      agent = await db.prepare('SELECT id, seed FROM agents WHERE id = ?1').bind(await sha256(m[1])).first();
      if (!agent) return fail(401, 'unknown');
      await db.prepare('INSERT INTO agent_seen (agent_id, day) VALUES (?1, ?2) ON CONFLICT(agent_id) DO UPDATE SET day = excluded.day WHERE agent_seen.day < excluded.day').bind(agent.id, Math.floor(Date.now() / DAY_MS)).run();
      /* #807: one bounded chunk of the daily sweep per keyed call, never inside a public GET; a failure never reaches the caller */
      const sweep = sweepInactive(db, Date.now()).catch(() => {});
      if (ctx.waitUntil) ctx.waitUntil(sweep); else await sweep;
    }
    return await handler({ ...ctx, db, agent });
  } catch (e) { return fail(500, 'error'); }
};

export const readBody = async request => {
  const raw = await request.text();
  if (raw.length > BODY_MAX) return null;
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { return null; }
};

/* POST /api/agent: register the key of this browser (or find it again). No body needed. */
export const register = guarded(async ({ request, db }) => {
  const m = KEY.exec(request.headers.get('authorization') || '');
  if (!m) return fail(400, 'key');
  const id = await sha256(m[1]);
  if (await db.prepare('SELECT 1 AS x FROM agents WHERE id = ?1').bind(id).first()) return json(200, { ok: true, new: false });
  /* the first time the site looks at an address: a salted hash of it, kept for one day in reg_seen, no agent next to it */
  const day = today();
  await db.batch([db.prepare('DELETE FROM reg_seen WHERE day < ?1').bind(day), db.prepare('DELETE FROM reg_salt WHERE day < ?1').bind(day),
    db.prepare('INSERT OR IGNORE INTO reg_salt (day, salt) VALUES (?1, ?2)').bind(day, randomSalt())]);
  const { salt } = await db.prepare('SELECT salt FROM reg_salt WHERE day = ?1').bind(day).first();
  const h = await sha256(`${salt}:${request.headers.get('CF-Connecting-IP') || 'no-address'}`);
  /* #1225: the per-address test first, on its own: a refused attempt reads its few rows of the (day, h) index, never the day's global count */
  const mine = await db.prepare('SELECT COUNT(*) AS n FROM reg_seen WHERE day = ?1 AND h = ?2').bind(day, h).first();
  if (mine.n >= AGENTS_PER_ADDRESS_PER_DAY) return fail(429, 'limit');
  const slot = await db.prepare(`INSERT INTO reg_seen (day, h) SELECT ?1, ?2
    WHERE (SELECT COUNT(*) FROM reg_seen WHERE day = ?1) < ?3 AND (SELECT COUNT(*) FROM reg_seen WHERE day = ?1 AND h = ?2) < ?4`)
    .bind(day, h, AGENTS_PER_DAY, AGENTS_PER_ADDRESS_PER_DAY).run();
  if (!slot.meta.changes) return fail(429, 'limit');
  await db.prepare('INSERT OR IGNORE INTO agents (id, seed, created_at) VALUES (?1, ?2, ?3)').bind(id, randomSeed(), Date.now()).run();
  return json(201, { ok: true, new: true });
});

/* GET /api/agent/draw?n=0..CREATE.maxNameDraw (#1132: no redraw counter any more; n only walks past names already taken): the n-th name drawn for this agent's seed; `taken` when another created player has it */
export const draw = guarded(async ({ request, db, agent }) => {
  const raw = new URL(request.url).searchParams.get('n') ?? '0';
  const n = /^\d{1,3}$/.test(raw) ? Number(raw) : -1;
  if (n < 0 || n > CREATE.maxNameDraw) return fail(400, 'cap');
  const name = drawName(agent.seed >>> 0, n);
  const taken = !!(await db.prepare('SELECT 1 AS x FROM players WHERE name = ?1').bind(name).first());
  return json(200, { ok: true, n, name, taken });
}, { needKey: true });

/* sort keys of the free-agent list: overall, newest, and the ability keys of league/ratings.js (display numbers) */
const SORTS = new Set(['ovr', 'new', 'con', 'pow', 'eye', 'spd', 'arm', 'stuff', 'ctrl', 'pot']);
const FREE = pid => 'free:' + pid;        /* players.agent_id of a released player nobody has picked up */
/* #564: a created player grows lazily. `ratings` in the row stay his creation ratings (the replay base); each read advances them by
 * one training day per whole day since created_at (league/growth.js, seeded from his id and the day, so the same day is the same numbers).
 * player.ckpt = { day, abil } is a checkpoint written back at most every CKPT_EVERY days; it never leaves the server. 系統 fillers do not grow but their age follows the same clock (#1035). */
/* #1635: the stored `ovr` (and the a_<key> sort columns) is what every reader that does not grow a row shows and plays: the guild member list, the batting
 * order, the 友誼賽 link and the nightly export (functions/lib/guild.js). It used to move only with a checkpoint (every CKPT_EVERY days), so the card (grown
 * on each read) and the guild row of one player were two numbers. followOf = the small write that brings the columns to the grown view whenever a read
 * finds them behind and no checkpoint is due; guarded on the old value, so a concurrent reader writes nothing. A row read without `ovr` writes nothing. */
const followOf = (r, view) => (Number.isFinite(r.ovr) && view.ratings.ovr !== r.ovr ? { pid: r.pid, ovr: view.ratings.ovr, abils: abilsOf(view.ratings), was: r.ovr, follow: true } : null);
/* #1635 part 3: guildPlayed answers this frozen {} when the site's files could not be read at all (a thrown fetch, not a 404 = no nights yet). It grows like
 * plain training, but the read writes nothing: a checkpoint or follow write made without his 比賽經驗 would store a lower overall than his card. */
export const PLAYED_UNKNOWN = Object.freeze({});
const grow = (r, now, played = null) => {
  const g = growNow(r, now, played);
  return played === PLAYED_UNKNOWN && g.save && !g.save.mint ? { ...g, save: null } : g;
};
const growNow = (r, now, played) => {
  const player = JSON.parse(r.player), ratings = JSON.parse(r.ratings);
  const days = Math.max(0, Math.floor((now - r.created_at) / DAY_MS));
  if (player.system && !player.train) return { player: { ...player, age: npcAgeAt(player.age, days) }, ratings, save: null };   /* #1035: no split to train: ages only */
  if (player.system) {
    /* #1295: a 系統 filler grows on the plain age curve (even split, no bonus, no rollSeed: no effort, no 覺醒), up to his own potential, with the same
     * lazy replay and checkpoint as a created player (at most CKPT_EVERY days of replay per read). */
    const ckpt = player.ckpt || null, s = growTo({ ...player, train: npcSplit({ split: player.train }) }, ratings, days, ckpt);
    const view = viewOf(player, ratings, s), { ckpt: hidden, rollSeed: secret, exp: hiddenExp, ...shown } = view.player;
    const save = s.day - (ckpt ? ckpt.day : 0) >= CKPT_EVERY ? { pid: r.pid, player: JSON.stringify({ ...player, ckpt: checkpointOf(s) }), ovr: view.ratings.ovr, abils: abilsOf(view.ratings), was: ckpt ? ckpt.day : null, mint: false } : followOf(r, view);
    return { player: shown, ratings: view.ratings, save };
  }
  if (!player.train) return { player, ratings, save: null };
  /* #1092 part 2: a player made before the rolls has no rollSeed. The first read mints his secret (randomSeed, never agents.seed) and replays him
   * from creation with it, so his potential is max(drawn, POT_START) plus the rolls his past effort earned; the secret is stored by that read's save
   * (guarded: only a row still without one takes it) and never leaves the server. Later reads use the stored secret and the checkpoint as before. */
  const minted = player.rollSeed === undefined ? randomSeed() : null, pl = minted === null ? player : { ...player, rollSeed: minted };
  const base = minted === null ? ratings : { ...ratings, pot: Math.max(ratings.pot, POT_START) };
  const ckpt = minted === null ? player.ckpt || null : null, s = growTo(played && Object.keys(played).length ? withExperience(pl, played) : pl, base, Math.max(0, Math.floor((now - r.created_at) / DAY_MS)), ckpt);
  const view = viewOf(pl, ratings, s), { ckpt: hidden, rollSeed: secret, exp: hiddenExp, ...shown } = view.player;   /* #1061 part 5: exp is computed per read from the real lines, never stored or shown */
  /* write back: the day count moved CKPT_EVERY past the stored checkpoint (or a secret was just minted); ovr (the sort column) follows */
  const save = minted !== null || s.day - (ckpt ? ckpt.day : 0) >= CKPT_EVERY ? { pid: r.pid, player: JSON.stringify({ ...pl, ckpt: checkpointOf(s) }), ovr: view.ratings.ovr, abils: abilsOf(view.ratings), was: ckpt ? ckpt.day : null, mint: minted !== null } : followOf(r, view);
  return { player: shown, ratings: view.ratings, save };
};
/* #807: only the reader that still sees the checkpoint day it grew from writes (`was` = that day, null = none yet); a concurrent reader finds it moved and writes nothing */
export const growRow = grow;   /* #1061 part 5: for tests/experience_server.check.mjs */
const saveStep = (db, x) => x.follow ? db.prepare(`UPDATE players SET ovr = ?3, ${ACOL_SET} WHERE pid = ?1 AND ovr = ?2`).bind(x.pid, x.was, x.ovr, ...x.abils) : db.prepare(`UPDATE players SET player = ?2, ovr = ?3, ${ACOL_SET} WHERE pid = ?1 AND ${x.mint ? "json_extract(player, '$.rollSeed') IS NULL" : `json_extract(player, '$.ckpt.day') IS ?${ABILS.length + 4}`}`).bind(...(x.mint ? [x.pid, x.player, x.ovr, ...x.abils] : [x.pid, x.player, x.ovr, ...x.abils, x.was]));
const publicRow = (r, now = Date.now(), saves = [], played = null) => {
  const g = grow(r, now, played); if (g.save) saves.push(g.save);
  return { id: r.pid, name: r.name, kind: r.kind, ovr: g.ratings.ovr, player: g.player, ratings: g.ratings, created: r.created_at, free: !!r.free, ...(r.seated ? { seated: true } : {}) };   /* #1040: seated = a 系統 filler already signed by a guild */
};

/* #1635: bring one fan's stored overall to what his card shows right now (the same growth read as GET /api/player, the same 比賽經驗 map), before a
 * reader of the column answers him: GET /api/guild calls it for the viewer, so his row in the member list, the batting order and the 友誼賽 link carry the
 * number on his card. One row read; one small column write only on the day his overall moved. It never writes the player JSON: a checkpoint that is due
 * stays for his next card read, and a row still without its roll secret (#1092) is left alone (the secret this read would mint is thrown away, so its
 * number is not his). Returns the overall now stored (null: no player). */
export const followOvr = async (db, agentId, guildId, getJson, now = Date.now()) => {
  const r = await db.prepare('SELECT pid, name, kind, ovr, player, ratings, created_at FROM players WHERE agent_id = ?1').bind(agentId).first();
  if (!r) return null;
  const s = grow(r, now, guildId ? await guildPlayed(guildId, r, getJson) : null).save;
  if (!s || s.mint || s.ovr === r.ovr) return r.ovr;
  await saveStep(db, { pid: r.pid, ovr: s.ovr, abils: s.abils, was: r.ovr, follow: true }).run();
  return s.ovr;
};
/* #1635 part 2: followOvr for every member of one guild, so a teammate's row in the member list, the batting order, the 友誼賽 link and the nightly
 * export carry the number on his own card even when he has not opened it. One row read; standings.json once and each line shard once (memo: at most
 * 1 + one per member, GUILD_SEATS 26 -> <= 27 site reads, tests/ovr_one.check.mjs counts them); one batch of small guarded column writes, only for the
 * rows whose overall moved. Same rules as followOvr: never the player JSON, never a row still without its roll secret. Returns the number of rows written. */
export const followGuild = async (db, guildId, getJson, now = Date.now()) => {
  if (!guildId) return 0;
  const rows = (await db.prepare('SELECT p.pid, p.agent_id, p.name, p.kind, p.ovr, p.player, p.ratings, p.created_at FROM guild_members m JOIN players p ON p.agent_id = m.agent_id WHERE m.guild_id = ?1').bind(guildId).all()).results || [];
  if (!rows.length) return 0;
  const memo = new Map(), get = u => memo.has(u) ? memo.get(u) : (memo.set(u, Promise.resolve().then(() => getJson(u))), memo.get(u));
  const steps = [];
  for (const r of rows) {
    const s = grow(r, now, await guildPlayed(guildId, r, get)).save;
    if (s && !s.mint && s.ovr !== r.ovr) steps.push(saveStep(db, { pid: r.pid, ovr: s.ovr, abils: s.abils, was: r.ovr, follow: true }));
  }
  if (steps.length) await db.batch(steps);
  return steps.length;
};

/* #1635 part 5: the follow for the guildless rows of the nightly export's `free` list (自由市場 players with 預測 locks, functions/lib/guild.js freeRows).
 * No guild, so no 比賽經驗 map and no site read: the same growth as his card (GET /api/player with no guild). Same rules as followOvr: one batch of small
 * guarded column writes, never the player JSON, never a row still without its roll secret; a row that cannot grow or a failed batch keeps its stored
 * number. Rows need pid, ovr, player, ratings, created_at. Returns the rows with the overall now stored. */
export const followRows = async (db, rows, now = Date.now()) => {
  const steps = [], out = rows.map(r => {
    let s = null; try { s = grow(r, now, null).save; } catch (e) { return r; }
    if (!s || s.mint || s.ovr === r.ovr) return r;
    steps.push(saveStep(db, { pid: r.pid, ovr: s.ovr, abils: s.abils, was: r.ovr, follow: true }));
    return { ...r, ovr: s.ovr };
  });
  if (!steps.length) return out;
  try { await db.batch(steps); return out; } catch (e) { return rows; }
};

/* #628 part 2 / #807: the daily sweep of inactive fans. Every fan player whose agent made no keyed call for INACTIVE_DAYS (no row in agent_seen:
 * his created day) is released by league/inactive.js releaseInactive, the same way as `release` below (row stays, agent_id -> free:<pid>,
 * `releases` note, new agent seed). 系統 and already free players are never touched; an empty store is a no-op.
 * It never runs inside a public GET (#807): the keyed calls (`guarded` with needKey) run one chunk each, so a 10 ms request never scans every player.
 * State in `meta`: inactive_swept = last UTC day fully done; inactive_cursor = '<last rowid>:<claim counter>'; inactive_budget = '<day>:<released so far>'.
 * A chunk reads at most SWEEP_ROWS_PER_CALL rows by rowid (indexed), claims itself with an atomic UPDATE of the cursor (`changes` decides who sweeps),
 * releases at most RELEASES_PER_DAY players a day (the rest wait: the day is closed and tomorrow starts again from the first row) and a failed
 * chunk gives its cursor back, so the next call continues there and never starts over. Returns the pids released by this call. */
export const SWEEP_ROWS_PER_CALL = 200;
export const RELEASES_PER_DAY = 50;
export const sweepInactive = async (db, now = Date.now()) => {
  const day = Math.floor(now / DAY_MS), d = String(day);
  const meta = Object.fromEntries((await db.prepare("SELECT k, v FROM meta WHERE k IN ('inactive_swept', 'inactive_cursor', 'inactive_budget')").all()).results.map(r => [r.k, r.v]));
  if (meta.inactive_swept === d) return [];
  if (meta.inactive_cursor === undefined) await db.prepare("INSERT OR IGNORE INTO meta (k, v) VALUES ('inactive_cursor', '0:0')").run();
  const cursor = meta.inactive_cursor ?? '0:0', [rid0, seq] = cursor.split(':').map(Number);
  const [bDay, bUsed] = String(meta.inactive_budget || '').split(':'), used = bDay === d ? Number(bUsed) || 0 : 0;
  const rows = (await db.prepare("SELECT p.rowid AS rid, p.agent_id AS agent, p.pid, p.created_at, s.day AS seen FROM players p LEFT JOIN agent_seen s ON s.agent_id = p.agent_id WHERE p.rowid > ?1 ORDER BY p.rowid LIMIT ?2")
    .bind(rid0, SWEEP_ROWS_PER_CALL).all()).results;
  const players = {}, lastSeen = {};
  for (const r of rows) {
    if (r.agent.startsWith('sys:') || r.agent.startsWith('free:')) continue;
    players[r.pid] = { owner: r.agent, created: Math.floor(r.created_at / DAY_MS) }; if (r.seen != null) lastSeen[r.agent] = r.seen;
  }
  const due = releaseInactive(players, { today: day, lastSeen }).released, take = due.slice(0, Math.max(0, RELEASES_PER_DAY - used));
  const closed = take.length < due.length || rows.length < SWEEP_ROWS_PER_CALL;      /* budget spent, or the last chunk of the table */
  const next = `${closed ? 0 : rows[rows.length - 1].rid}:${seq + 1}`;
  const claim = await db.prepare("UPDATE meta SET v = ?2 WHERE k = 'inactive_cursor' AND v = ?1").bind(cursor, next).run();
  if (!claim.meta.changes) return [];                                                 /* another call took this chunk */
  const steps = [];
  for (const pid of take) {
    const agent = players[pid].owner;
    steps.push(db.prepare('UPDATE players SET agent_id = ?2 WHERE pid = ?1 AND agent_id = ?3').bind(pid, FREE(pid), agent),
      db.prepare('INSERT OR REPLACE INTO releases (pid, former, released_at) VALUES (?1, ?2, ?3)').bind(pid, agent, now),
      db.prepare('UPDATE agents SET seed = ?2 WHERE id = ?1').bind(agent, randomSeed()));
  }
  steps.push(db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('inactive_budget', ?1)").bind(`${d}:${used + take.length}`));
  if (closed) steps.push(db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('inactive_swept', ?1)").bind(d));
  try { await db.batch(steps); }
  catch (e) { await db.prepare("UPDATE meta SET v = ?1 WHERE k = 'inactive_cursor' AND v = ?2").bind(cursor, next).run().catch(() => {}); throw e; }
  return take;
};

/* #1061 part 6: the 比賽經驗 map { "<growth day>": units } of a guild member, from the published files of the nightly run (static, no server state):
 * standings.json gives the season and its `dates` (night -> date), the member's line shard gives his real PA / BF per night. `getJson(url)` is injected
 * (the route reads the site's own files); any missing or bad file = {} = plain training. Pure reads, nothing stored. */
export const guildPlayed = async (guildId, r, getJson) => {
  if (!guildId || !r) return {};
  try {
    const st = await getJson(`${GUILD_DIR}/standings.json`);
    if (!st || !Number.isInteger(st.season) || st.season < 1) return {};
    const key = memberKey(guildId, r.name), shard = await getJson(shardUrl(st.season, key));
    return playedByGrowthDay(shard, key, JSON.parse(r.player).role ? 'pit' : 'bat', r.created_at, dateOfStandings(st, st.season));
  } catch (e) { return PLAYED_UNKNOWN; }
};
const siteJson = request => async url => { const x = await fetch(new URL('/' + url, request.url)); return x.ok ? x.json() : null; };
/* #1061 part 8: the same map for a page of rows (list / free agents). One read of each file per request (memo); a row of a guild member gets his own map, the rest stay null.
 * `r.agent_id` is only used here, never sent out. Returns a Map pid -> played. */
export const guildPlayedFor = async (db, rows, getJson) => {
  const out = new Map(), ids = rows.map(r => r.agent_id).filter(Boolean);
  if (!ids.length) return out;
  try {
    const memo = new Map(), get = u => memo.has(u) ? memo.get(u) : (memo.set(u, Promise.resolve().then(() => getJson(u))), memo.get(u));
    const gms = (await db.prepare('SELECT agent_id, guild_id FROM guild_members WHERE agent_id IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(ids)).all()).results || [];
    const gid = new Map(gms.map(g => [g.agent_id, g.guild_id]));
    for (const r of rows) if (gid.has(r.agent_id)) out.set(r.pid, await guildPlayed(gid.get(r.agent_id), r, get));
  } catch (e) { /* plain training */ }
  return out;
};

/* #1303: one account holds one role, 領隊 (leads a guild) or 球員 (has a player), never both. 409 ROLE = the other role is held.
 * NO_GUILD_LEAD / NO_PLAYER are the SQL tests the creates put inside their INSERT (?1 = the agent id there), so two creates at once leave one role. */
export const ROLE = 'role';
export const NO_GUILD_LEAD = 'NOT EXISTS (SELECT 1 FROM guilds WHERE leader = ?1)';
export const leadsGuild = async (db, agentId) => !!(await db.prepare('SELECT 1 AS x FROM guilds WHERE leader = ?1').bind(agentId).first());
export const hasPlayer = async (db, agentId) => !!(await db.prepare('SELECT 1 AS x FROM players WHERE agent_id = ?1').bind(agentId).first());

/* GET /api/player: the player of this agent, or null */
export const mine = guarded(async ({ request, db, agent }) => {
  const r = await db.prepare('SELECT pid, name, kind, ovr, player, ratings, created_at FROM players WHERE agent_id = ?1').bind(agent.id).first();
  const gm = r ? await db.prepare('SELECT guild_id FROM guild_members WHERE agent_id = ?1').bind(agent.id).first() : null;
  const played = gm ? await guildPlayed(gm.guild_id, r, siteJson(request)) : null;
  const saves = [], row = r ? publicRow(r, Date.now(), saves, played) : null;
  if (saves.length) await db.batch(saves.map(x => saveStep(db, x)));
  return json(200, { ok: true, player: row });
}, { needKey: true });

/* POST /api/player: create the one player of this agent. The body is the choice of league/freeagents.js (kind, position or
 * role, hand, build, look, points, nameDraw); the server judges it with validateCreate and draws everything else from the seed it made. */
export const create = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request);
  if (!body) return fail(400, 'invalid', { reasons: ['no choice given'] });
  /* #438: `place` is the start place, not part of the player choice of league/freeagents.js; left out = DEFAULT_PLACE */
  const { place = DEFAULT_PLACE, ...choice } = body;
  const reasons = validateCreate(choice);
  if (!reasons.length) reasons.push(...validateBodyPoints(choice));   /* #1409 part 2: a custom body + height must match its points */
  if (!isPlace(place)) reasons.push(`place must be one of ${PLACES.join(', ')}`);
  if (reasons.length) return fail(400, 'invalid', { reasons });
  if (await db.prepare('SELECT 1 AS x FROM players WHERE agent_id = ?1').bind(agent.id).first()) return fail(409, 'already');
  if (await leadsGuild(db, agent.id)) return fail(409, ROLE);   /* #1303: one account = one role; a 領隊 has no player */
  const made = makePlayer(agent.seed >>> 0, choice, randomSeed()), ratings = made.ratings, player = { ...made.player, place };   /* #1092: own secret, not agents.seed (re-drawn on release) */
  let done;
  try {
    /* #1303: the role test sits inside the INSERT (no row when this agent leads a guild), so a guild founded at the same moment leaves one role */
    done = await db.prepare(`INSERT INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at, ${ABILS.map(k => `a_${k}`)}) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ${ABILS.map((k, i) => `?${i + 9}`)} WHERE ${NO_GUILD_LEAD}`)
      .bind(agent.id, player.id, player.name, choice.kind, ratings.ovr, JSON.stringify(player), JSON.stringify(ratings), Date.now(), ...abilsOf(ratings)).run();
  } catch (e) {
    /* a unique key said no: this agent already has his player (a second tap at the same time), or the name is taken */
    return fail(409, (await db.prepare('SELECT 1 AS x FROM players WHERE agent_id = ?1').bind(agent.id).first()) ? 'already' : 'name');
  }
  if (!done.meta.changes) return fail(409, ROLE);
  /* #437: a real fan takes the place of the oldest 系統 filler of the same kind (none left: nothing to drop) */
  await db.prepare(`DELETE FROM players WHERE pid = (SELECT pid FROM players WHERE ${sysRange()} AND kind = ?1 ORDER BY created_at, pid LIMIT 1)`).bind(choice.kind).run();
  const { rollSeed: secret, ...shown } = player;
  return json(201, { ok: true, player: { id: player.id, name: player.name, kind: choice.kind, ovr: ratings.ovr, player: shown, ratings, created: Date.now() } });
}, { needKey: true });

/* GET /api/freeagents?sort=ovr|new|<one ability key>&after=<cursor>: everyone's created players, public, no key. Never shows an agent id.
 * #806 keyset paging: the answer carries `next` when more rows follow; `after=<next>` reads the page after it. Every sort walks its own index
 * (ovr / created_at / one a_<key> column, all DESC with the pid last), so a call reads PAGE_SIZE + 1 rows whatever the page. The cursor holds the
 * sort columns of the last row joined by "~"; `page` is kept for old callers and must be 0. */
const CURSOR_PID = /^[A-Za-z0-9_-]{1,64}$/;
export const list = guarded(async ({ request, db }) => {
  const q = new URL(request.url).searchParams, rawPage = q.get('page') ?? '0';
  const page = /^\d{1,3}$/.test(rawPage) ? Number(rawPage) : -1, sort = SORTS.has(q.get('sort')) ? q.get('sort') : 'ovr';
  if (page < 0 || page > MAX_PAGE) return fail(400, 'page');
  /* the sort column comes from the SORTS allow-list, never from the request text; a player without the ability holds -1 and sorts last */
  const cols = sort === 'ovr' ? ['ovr', 'created_at', 'pid'] : sort === 'new' ? ['created_at', 'pid'] : [`a_${sort}`, 'ovr', 'created_at', 'pid'];
  const raw = q.get('after'), parts = raw == null ? null : raw.split('~');
  if (parts && (parts.length !== cols.length || !parts.slice(0, -1).every(x => /^-?\d{1,16}$/.test(x)) || !CURSOR_PID.test(parts[parts.length - 1]))) return fail(400, 'after');
  /* #1001 item 5: a 自由市場 player a guild has signed (his 'free:<pid>' is a guild_members key) is off the list until he is let go */
  const notHeld = "not (agent_id like 'free:%' and exists (select 1 from guild_members gm where gm.agent_id = players.agent_id))";
  const where = `WHERE ${parts ? `(${cols.join(', ')}) < (${cols.map((c, i) => `?${i + 2}`).join(', ')}) AND ` : ''}${notHeld}`;
  const args = parts ? parts.map((x, i) => i < parts.length - 1 ? Number(x) : x) : [];
  const saves = [], now = Date.now();
  const rows = (await db.prepare(`SELECT pid, agent_id, name, kind, ovr, player, ratings, created_at, (agent_id LIKE 'free:%') AS free, (agent_id LIKE 'sys:%' AND EXISTS (SELECT 1 FROM guild_members m WHERE m.agent_id = players.agent_id)) AS seated, ${cols.filter(c => c !== 'pid').join(', ')} FROM players ${where} ORDER BY ${cols.map(c => c + ' DESC').join(', ')} LIMIT ?1`)
    .bind(PAGE_SIZE + 1, ...args).all()).results;
  const shown = rows.slice(0, PAGE_SIZE), playedBy = await guildPlayedFor(db, shown, siteJson(request)), players = shown.map(r => publicRow(r, now, saves, playedBy.get(r.pid) || null));
  if (saves.length) await db.batch(saves.map(x => saveStep(db, x)));
  const more = rows.length > PAGE_SIZE, last = shown[shown.length - 1];
  const act = await db.prepare("SELECT v FROM meta WHERE k = 'active_games'").first(), actN = act && act.v.startsWith(utc8Day(now) + ':') ? Number(act.v.split(':')[1]) : 0;   /* #1073: players with a game today (UTC+8) */
  return json(200, { ok: true, page, sort, more, active: actN, ...(more ? { next: cols.map(c => last[c]).join('~') } : {}), players }, { 'cache-control': 'public, max-age=10' });
});

/* POST /api/player/game (#1073): one started 友誼賽 / 友誼賽 of this fan's player credits his daily bonus (league/effort.js creditGame: 1 game = 1/3,
 * 3 games = a full day, more add nothing, a new UTC+8 day starts at 0). The client is trusted up to that cap. At the cap nothing is written; below it
 * one UPDATE of his own row, guarded by the text it read (a concurrent call finds it moved: 409 busy). The first game of a day also bumps the public
 * counter meta 'active_games' = '<UTC+8 day>:<players>' (shown by GET /api/freeagents as `active`). The game itself is never sent (rule 24). */
/* #1206 (預測 T4): an optional body { pick: { id, p } } locks his pick in the same guarded UPDATE: player.preds[day8] gets
 * { n, pick, lockedAt, roles } (roles = 'leader' / 'coach' he holds right now, read here, never from the client; #1210). The answer adds
 * { n, round }: the browser fetches drand `round` (the one after the lock, league/effort.js lockRound) and seeds the game with
 * predSeed(beacon, pid, n); drand unreachable = void. A bad pick is ignored (the game still counts, unpredicted). The credit is unchanged. */
/* #1208: an optional pick.game = ui/friendly_pick.js lockGame { opp, guild, date, hash, slot, sp, commit } is stored with the pick when every
 * field has its shape (else dropped: the nightly recompute voids a pick it cannot rebuild). Data only, checked against the export at night.
 * #1307 part 3a: `guild` may be 'free-<pid>' (league/friendly_free.js FREE_GUILD_RE), the one-member 球團 of a guildless player's 友誼賽.
 * #1299 b1: optional `band` / `ap` = his 友誼賽 choice (league/friendly_choice.js BANDS keys or PEN / PRESETS keys); kept only when present, so a lock
 * without a choice keeps today's shape. A malformed one drops the whole game (the nightly replay could not rebuild it). */
const PICK_ID = /^[a-z0-9.-]{1,32}$/;
const GAME_SHAPE = { opp: /^(team:\d{1,2}|guild:([0-9a-f]{12}|sys-[a-z]+))$/, guild: /^([0-9a-f]{12}|sys-[a-z]+|free-[a-z0-9][a-z0-9-]{0,39})$/, date: /^\d{4}-\d{2}-\d{2}$/,
  hash: /^[0-9a-f]{8}$/, commit: /^[0-9a-f]{40}$/ };
const CHOICE_SHAPE = { band: new Set([...Object.keys(BANDS), PEN]), ap: new Set(Object.values(PRESETS).flatMap(k => Object.keys(k))) };
export const cleanGame = x => {
  if (!x || typeof x !== 'object' || typeof x.sp !== 'boolean' || !(x.slot === null || (Number.isInteger(x.slot) && x.slot >= 1 && x.slot <= 9))) return null;
  for (const [k, re] of Object.entries(GAME_SHAPE)) if (typeof x[k] !== 'string' || !re.test(x[k])) return null;
  if (x.ovr !== undefined && !(typeof x.ovr === 'string' && GAME_SHAPE.hash.test(x.ovr))) return null;   /* #1654: ratingsHash of his roster, optional (older locks have none) */
  for (const [k, ok] of Object.entries(CHOICE_SHAPE)) if (x[k] !== undefined && !(typeof x[k] === 'string' && ok.has(x[k]))) return null;
  return { opp: x.opp, guild: x.guild, date: x.date, hash: x.hash, slot: x.slot, sp: x.sp, commit: x.commit,
    ...(x.ovr !== undefined ? { ovr: x.ovr } : {}), ...(x.band !== undefined ? { band: x.band } : {}), ...(x.ap !== undefined ? { ap: x.ap } : {}) };
};
export const cleanPick = x => {
  if (!(x && typeof x === 'object' && typeof x.id === 'string' && PICK_ID.test(x.id) && typeof x.p === 'number'
    && x.p >= PRED_P_MIN - 1e-9 && x.p <= PRED_P_MAX + 1e-9)) return null;
  const game = cleanGame(x.game);
  return { id: x.id, p: Math.round(x.p * 10000) / 10000, ...(game ? { game } : {}) };
};
export const game = guarded(async ({ request, db, agent, now = Date.now() }) => {
  const r = await db.prepare('SELECT pid, player, created_at FROM players WHERE agent_id = ?1').bind(agent.id).first();
  if (!r) return fail(404, 'none');
  const body = request ? await readBody(request) : null, pick = cleanPick(body && body.pick);
  let lock = null;
  if (pick) {
    const g = await db.prepare('SELECT leader, coach FROM guilds WHERE leader = ?1 OR coach = ?1').bind(agent.id).first();
    lock = { pick, lockedAt: now, roles: g ? [...(g.leader === agent.id ? ['leader'] : []), ...(g.coach === agent.id ? ['coach'] : [])] : [] };
  }
  /* #1307 part 2: a team day = he holds a guild seat (系統工會 included), or he never made a guild move (no guild_fans row: GET /api/guild seats him
   * in a 系統工會, #916). Left or removed = 自由市場: the day stays off-team and its 覺醒 crossing is skipped (league/growth.js teamOn). */
  /* #1307 part 4c: `lead` = his guild has a real 領隊 (a 系統工會 leader is 'npc:<team>'): the day pays 領隊加成 (creditGame realLeader -> leadDay) */
  const t = await db.prepare("SELECT (EXISTS (SELECT 1 FROM guild_members WHERE agent_id = ?1) OR NOT EXISTS (SELECT 1 FROM guild_fans WHERE agent_id = ?1)) AS on_team, EXISTS (SELECT 1 FROM guild_members m JOIN guilds g ON g.id = m.guild_id WHERE m.agent_id = ?1 AND g.leader NOT LIKE 'npc:%') AS lead").bind(agent.id).first();
  const c = creditGame(JSON.parse(r.player), { growthDay: Math.max(0, Math.floor((now - r.created_at) / DAY_MS)), day8: utc8Day(now), lock, onTeam: !!(t && t.on_team), realLeader: !!(t && t.lead) });
  if (!c.changed) return json(200, { ok: true, games: c.games, full: c.games >= EFFORT_GAMES_FULL, ...(c.player && c.player.train ? {} : { grows: false }) });
  const done = await db.prepare('UPDATE players SET player = ?2 WHERE agent_id = ?1 AND player = ?3').bind(agent.id, JSON.stringify(c.player), r.player).run();
  if (!done.meta.changes) return fail(409, 'busy');
  if (c.first) {
    const d = String(utc8Day(now));
    await db.prepare("INSERT INTO meta (k, v) VALUES ('active_games', ?1 || ':1') ON CONFLICT(k) DO UPDATE SET v = CASE WHEN v LIKE ?1 || ':%' THEN ?1 || ':' || (CAST(substr(v, length(?1) + 2) AS INTEGER) + 1) ELSE ?1 || ':1' END").bind(d).run().catch(() => {});
  }
  return json(200, { ok: true, games: c.games, full: c.games >= EFFORT_GAMES_FULL, ...(c.lock ? { n: c.lock.n, round: lockRound(c.lock.lockedAt) } : {}) });
}, { needKey: true });

/* POST /api/player/release: this agent lets his player go (解約). The row stays (records are append-only); he loses his agent,
 * shows in the free list (free:true) and the former agent may take him back until another agent has him. */
export const release = guarded(async ({ db, agent }) => {
  const r = await db.prepare('SELECT pid FROM players WHERE agent_id = ?1').bind(agent.id).first();
  if (!r) return fail(404, 'none');
  /* the update is the gate: two rapid taps, the second finds no player of this agent */
  const done = await db.prepare('UPDATE players SET agent_id = ?2 WHERE agent_id = ?1').bind(agent.id, FREE(r.pid)).run();
  if (!done.meta.changes) return fail(404, 'none');
  /* a new seed for the next player: his id, names and luck must not repeat the released one (nothing is copied over) */
  await db.batch([db.prepare('INSERT OR REPLACE INTO releases (pid, former, released_at) VALUES (?1, ?2, ?3)').bind(r.pid, agent.id, Date.now()),
    db.prepare('UPDATE agents SET seed = ?2 WHERE id = ?1').bind(agent.id, randomSeed())]);
  return json(200, { ok: true, released: r.pid });
}, { needKey: true });

/* POST /api/player/reclaim {id}: the former agent takes his released player back while nobody else has him; once RECLAIM_DAYS have
 * passed since the release (#628, league/inactive.js canClaim) any agent may. One player at a time: the player he controls now is
 * released by the same rule first. */
export const reclaim = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request), pid = body && typeof body.id === 'string' && body.id.length <= 64 ? body.id : null;
  if (!pid) return fail(400, 'invalid', { reasons: ['id must be a player id'] });
  const rel = await db.prepare('SELECT former, released_at FROM releases WHERE pid = ?1').bind(pid).first();
  if (!rel || !canClaim({ tier: FREE_TIER, former: rel.former, releasedOn: Math.floor(rel.released_at / DAY_MS) }, agent.id, Math.floor(Date.now() / DAY_MS))) return fail(403, 'notyours');
  const cur = await db.prepare('SELECT pid FROM players WHERE agent_id = ?1').bind(agent.id).first();
  if (!(await db.prepare('SELECT 1 AS x FROM players WHERE pid = ?1 AND agent_id = ?2 AND NOT EXISTS (SELECT 1 FROM guild_members WHERE agent_id = ?2)').bind(pid, FREE(pid)).first())) return fail(409, 'taken');   /* a guild holds him (#1001) */
  /* one batch: release the current player (if any), take the old one back, drop the release note */
  const steps = [];
  if (cur) steps.push(db.prepare('UPDATE players SET agent_id = ?2 WHERE agent_id = ?1').bind(agent.id, FREE(cur.pid)),
    db.prepare('INSERT OR REPLACE INTO releases (pid, former, released_at) VALUES (?1, ?2, ?3)').bind(cur.pid, agent.id, Date.now()),
    db.prepare('UPDATE agents SET seed = ?2 WHERE id = ?1').bind(agent.id, randomSeed()));
  steps.push(db.prepare('UPDATE players SET agent_id = ?1 WHERE pid = ?2 AND agent_id = ?3').bind(agent.id, pid, FREE(pid)),
    db.prepare('DELETE FROM releases WHERE pid = ?1').bind(pid));
  await db.batch(steps);
  return json(200, { ok: true, reclaimed: pid, released: cur ? cur.pid : null });
}, { needKey: true });

/* POST /api/player/place {place, team?}: #438, this agent moves his player between 二軍 and 自由市場 (either way, any time). Only
 * player.place (and player.team) change: ratings, ovr, records and the growth checkpoint stay as they are (rule 10).
 * #627 part 10: a created player going to 二軍 may name a league `team` (the same team test as POST /api/player/claim), so GET /api/fans/export
 * can seat him in that team's 二軍 (site.mjs --fans placeFans). Going to 自由市場 drops the team. A claimed snapshot player keeps the seat
 * claimPlayer gave him: a `team` for him is refused ('claimed'); his `team` is still dropped when he goes to 自由市場. */
const isTeam = t => typeof t === 'string' && t.length <= 32 && Object.values(SNAPSHOT).some(q => q.team === t);
export const place = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request), to = body ? body.place : undefined, team = body && body.team != null ? body.team : null;
  if (!isPlace(to)) return fail(400, 'invalid', { reasons: [`place must be one of ${PLACES.join(', ')}`] });
  if (team !== null && (to !== 'second' || !isTeam(team))) return fail(400, 'team', { reasons: ['team must be a league team id, with place second'] });
  if (team !== null) {
    const own = await db.prepare('SELECT pid FROM players WHERE agent_id = ?1').bind(agent.id).first();
    if (!own) return fail(404, 'none');
    if (Object.hasOwn(SNAPSHOT, own.pid)) return fail(409, 'claimed');
  }
  const done = to === 'free' ? await db.prepare("UPDATE players SET player = json_remove(json_set(player, '$.place', ?2), '$.team') WHERE agent_id = ?1").bind(agent.id, to).run()
    : team !== null ? await db.prepare("UPDATE players SET player = json_set(player, '$.place', ?2, '$.team', ?3) WHERE agent_id = ?1").bind(agent.id, to, team).run()
      : await db.prepare("UPDATE players SET player = json_set(player, '$.place', ?2) WHERE agent_id = ?1").bind(agent.id, to).run();
  if (!done.meta.changes) return fail(404, 'none');
  return json(200, { ok: true, place: to, ...(team !== null ? { team } : {}) });
}, { needKey: true });

/* GET /api/player/claimable: #627 part 3a, the 系統 二軍 fillers a fan may claim, best first (public, no key; the UI list of the 我的球員 create page).
 * The test is league/claim.js `refusal` itself (no 一軍, no retired, nobody else's), so the list and POST /api/player/claim cannot disagree. A filler
 * row is `sys:*`; the first CLAIMABLE_SCAN rows by ovr are read, at most PAGE_SIZE shown. Fields as /api/freeagents rows; never an agent id. */
const CLAIMABLE_SCAN = 100;
/* #627 part 5: the 自由市場 players of the day-1 snapshot a fan may claim (POST /api/player/claim makes their row on the claim). Same test as the claim
 * (`claimRefusal` + tier FREE); one with a row already (claimed, or the same name held) is left out. Built once: the snapshot is a static file. */
let snapFree = null;
const snapshotFree = () => snapFree || (snapFree = Object.entries(SNAPSHOT).filter(([id, p]) => p.tier === CLAIM_TIER.FREE && claimRefusal({ [id]: p }, { fan: 'x', playerId: id, owns: false }) === null).map(([id, p]) => {
  const player = { ...sitePlayer(id, p), place: 'free' }, ratings = ratingsOf(player);
  return { pid: id, name: player.name, kind: p.role === 'P' ? 'pit' : 'bat', ovr: ratings.ovr, player: JSON.stringify(player), ratings: JSON.stringify(ratings), created_at: 0 };
}));
export const claimable = guarded(async ({ db }) => {
  const rows = (await db.prepare(`SELECT pid, name, kind, ovr, player, ratings, created_at FROM players WHERE ${sysRange()} ORDER BY ovr DESC, pid DESC LIMIT ?1`).bind(CLAIMABLE_SCAN).all()).results;
  const open = rows.filter(r => claimRefusal({ [r.pid]: { ...JSON.parse(r.player), tier: CLAIM_TIER.SECOND, system: true } }, { fan: 'x', playerId: r.pid, owns: false }) === null);
  /* a snapshot player is out when a row has his id or his name (the name is the key that stops a second fan); ids and names go in as one JSON array (D1 binds at most 100 values) */
  const snap = snapshotFree(), keys = JSON.stringify(snap.flatMap(r => [r.pid, r.name]));
  const used = (await db.prepare('SELECT pid, name FROM players WHERE pid IN (SELECT value FROM json_each(?1)) OR name IN (SELECT value FROM json_each(?1))').bind(keys).all()).results;
  const gone = new Set(used.flatMap(r => [r.pid, r.name]));
  const free = snap.filter(r => !gone.has(r.pid) && !gone.has(r.name)).map(r => ({ ...r, created_at: Date.now() }));
  const all = [...open, ...free].sort((a, b) => b.ovr - a.ovr || (a.pid < b.pid ? 1 : -1));
  return json(200, { ok: true, players: all.slice(0, PAGE_SIZE).map(r => publicRow(r)) }, { 'cache-control': 'public, max-age=10' });
});

/* POST /api/player/claim {id}: #627 part 2, a fan takes over an existing 系統 二軍 filler instead of creating a player. Name, ratings, age and his team
 * seat stay (the filler's row is the seat: the fan takes it, as in #437); only the holder changes, `system` goes, and growth starts on the claim day
 * (created_at = now, so he does not jump by the days since he was seeded). One player per agent: players.agent_id is the primary key, so the
 * UPDATE itself refuses a second one, and it is the gate for two fans taking the same filler (`changes` decides). The rules are league/claim.js
 * `refusal`; a 一軍 player, a retired one or a second player is refused with a named reason. a 自由市場 player of the static day-1 snapshot (#627 part 4) gets his row on the claim: made by `sitePlayer` (the display numbers back to raw ones, as the site rosters do), `place` 'free', no growth yet; his name is the key that stops a second fan. */
const CLAIM_STATUS = { unknown: 404, first: 403, retired: 403, taken: 409, owned: 409, fan: 400, team: 400, full: 409 };
export const claim = guarded(async ({ request, db, agent }) => {
  const body = await readBody(request), pid = body && typeof body.id === 'string' && body.id.length <= 64 ? body.id : null;
  if (!pid) return fail(400, 'invalid', { reasons: ['id must be a player id'] });
  const row = await db.prepare('SELECT pid, agent_id, player FROM players WHERE pid = ?1').bind(pid).first();
  const own = await db.prepare('SELECT 1 AS x FROM players WHERE agent_id = ?1').bind(agent.id).first();
  /* #627 part 4: no row, but the id is a 自由市場 player of the day-1 snapshot: his row is made now (below) and he stays on the 自由市場 (place 'free') */
  const snap = !row && Object.hasOwn(SNAPSHOT, pid) ? SNAPSHOT[pid] : null;
  /* the row as claim.js sees it: a 系統 filler is a 二軍 player with system:true; a row an agent holds, or a released one, is a fan's (`fan`) */
  const p = row ? JSON.parse(row.player) : null;
  const known = snap ? snap : row && (row.agent_id.startsWith('sys:') ? { ...p, tier: CLAIM_TIER.SECOND, system: true } : { ...p, tier: CLAIM_TIER.FREE, fan: row.agent_id });
  if (row && await db.prepare('SELECT 1 AS x FROM guild_members WHERE agent_id = ?1').bind(row.agent_id).first()) return fail(409, 'taken', { reason: CLAIM_REFUSED.taken });   /* a guild holds him (#1001 item 5) */
  const why = claimRefusal(known ? { [pid]: known } : {}, { fan: agent.id, playerId: pid, owns: !!own })
    || (snap && snap.tier !== CLAIM_TIER.FREE ? 'first' : null);   /* a snapshot 二軍 player has no seat row to take: only the 自由市場 is claimed this way */
  if (why) return fail(CLAIM_STATUS[why] || 409, why, { reason: CLAIM_REFUSED[why] });
  if (snap) {
    /* #627 part 6: an optional `team` puts the claimed 自由市場 player into that team's 二軍 when a seat of his position is open (league/claim.js claimPlayer);
     * a 系統 二軍 filler of his position (else kind) is the seat he takes (`replaces`: the site export drops it). Without `team` he stays on the 自由市場. */
    const team = body.team == null ? null : typeof body.team === 'string' && body.team.length <= 32 && Object.values(SNAPSHOT).some(q => q.team === body.team) ? body.team : false;
    if (team === false) return fail(400, 'team', { reason: CLAIM_REFUSED.team });
    const seat = team ? claimPlayer(SNAPSHOT, { fan: agent.id, playerId: pid, team, owns: !!own }) : null;
    if (seat && seat.reason) return fail(CLAIM_STATUS[seat.reason] || 409, seat.reason, { reason: CLAIM_REFUSED[seat.reason] });
    const player = { ...sitePlayer(pid, snap), ...(seat ? { place: 'second', team, ...(seat.replaced ? { replaces: seat.replaced } : {}) } : { place: 'free' }) }, ratings = ratingsOf(player);
    try {
      await db.prepare(`INSERT INTO players (agent_id, pid, name, kind, ovr, player, ratings, created_at, ${ABILS.map(k => `a_${k}`)}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ${ABILS.map((k, i) => `?${i + 9}`)})`)
        .bind(agent.id, pid, player.name, snap.role === 'P' ? 'pit' : 'bat', ratings.ovr, JSON.stringify(player), JSON.stringify(ratings), Date.now(), ...abilsOf(ratings)).run();
    } catch (e) {
      /* the table's keys: players.name (another fan took him at the same moment) or players.agent_id (this agent got a player at the same moment) */
      const taken = /name/.test(String(e && e.message));
      return fail(409, taken ? 'taken' : 'owned', { reason: CLAIM_REFUSED[taken ? 'taken' : 'owned'] });
    }
  } else {
    const { system, ...rest } = p;
    let done;
    try {
      done = await db.prepare('UPDATE players SET agent_id = ?2, player = ?3, created_at = ?4 WHERE pid = ?1 AND agent_id = ?5').bind(pid, agent.id, JSON.stringify(rest), Date.now(), row.agent_id).run();
    } catch (e) {
      return fail(409, 'owned', { reason: CLAIM_REFUSED.owned });   /* the primary key: this agent got a player at the same moment */
    }
    if (!done.meta.changes) return fail(409, 'taken', { reason: CLAIM_REFUSED.taken });
  }
  const mineNow = await db.prepare('SELECT pid, name, kind, ovr, player, ratings, created_at FROM players WHERE agent_id = ?1').bind(agent.id).first();
  return json(200, { ok: true, claimed: pid, player: publicRow(mineNow) });
}, { needKey: true });

/* GET /api/fans/export (#627 part 9): the claimed players that have a team seat, as the `fans.json` rows of `league/tools/site.mjs --fans`
 * ([{ team, player: { id, place, team, replaces? } }] for claims, `placeClaims` moves them; #627 part 10: a created player seated by POST /api/player/place
 * is his stored player, `placeFans` adds him). Public, no key, no agent id; a claim row carries no name and no ratings (the site has them).
 * Keyset by pid on the pid index; at most FANS_SCAN rows are read per call (sparse matches still cost one bounded read), `next` = the last pid read
 * (null = the end), so the nightly tool pages with ?after=<next> until it is null. A 系統 filler or a released player is never listed. */
export const FANS_SCAN = 200;
export const fansExport = guarded(async ({ request, db }) => {
  const after = new URL(request.url).searchParams.get('after') || '';
  if (after && !CURSOR_PID.test(after)) return fail(400, 'after');
  const rows = (await db.prepare('SELECT pid, agent_id, player FROM players WHERE pid > ?1 ORDER BY pid LIMIT ?2').bind(after, FANS_SCAN).all()).results;
  const fans = [];
  for (const r of rows) {
    if (/^(sys|free):/.test(r.agent_id)) continue;
    let p = null; try { p = JSON.parse(r.player); } catch (e) { /* a bad row is skipped */ }
    if (!(p && p.place === 'second' && typeof p.team === 'string' && p.team)) continue;
    /* #627 part 10: a created player (his id is not a snapshot row) goes out as his stored player, the roster format placeFans adds; a claim as the bare seat */
    if (!Object.hasOwn(SNAPSHOT, r.pid)) { const { replaces, ...own } = p; fans.push({ team: p.team, player: { ...own, id: r.pid, place: 'second', team: p.team } }); continue; }
    fans.push({ team: p.team, player: { id: r.pid, place: 'second', team: p.team, ...(typeof p.replaces === 'string' ? { replaces: p.replaces } : {}) } });
  }
  return json(200, { ok: true, fans, next: rows.length === FANS_SCAN ? rows[rows.length - 1].pid : null }, { 'cache-control': 'public, max-age=10' });
});
