/* Lazy daily growth of created players (#564, league/growth.js + functions/lib/agents.js). Fails when
 *   - 0 days does not give the creation ratings, or day N differs between two runs (determinism),
 *   - a replay from a checkpoint differs from a replay from creation (any day, any player),
 *   - the overall passes the potential, an ability passes ABIL_MAX, or a hands-off player does not grow in his first season,
 *   - a bonus day does not change the numbers, or a player stops growing at the wrong time (retired: nothing after RETIRE_AGE),
 *   - the server: a player created 100 days ago shows other numbers than at creation, two reads differ, the checkpoint is not
 *     written back or changes the numbers, it leaks into the public row, a 系統 filler moves, or the stored creation ratings change.
 *   - (#1203) effort from games played differs from the flat-bonus path, or an uneven bonus changes effort.
 *   - (#1307) an old row (no `team` map) grows differently from before, a 覺醒 crossing on an off-team day draws or is banked, the
 *     next team-day roll is not roll k+1 of the same secret, or a checkpoint loses the skipped count.
 *   - (#1299 d1) a 覺醒 roll's `game` { day, n } is not the counted game whose 汗水 crossed k * ROLL_EVERY (full days, partial days,
 *     flat-bonus days without a games record), or a checkpoint whose rolls have no `game` (old rows) no longer replays.
 * Usage: node tests/growth.check.mjs */
import { createRequire } from 'node:module';
import { CREATE, makePlayer } from '../league/freeagents.js';
import { growTo, viewOf, checkpointOf, npcAgeAt, effortOn, teamOn, dayRng, rollGame, CKPT_EVERY } from '../league/growth.js';
import { trainDay, rollK, ROLL_EVERY } from '../league/training.js';
import { ABIL_MAX, DAYS_PER_SEASON, ACTIVE_BONUS, LIFT_MAX, LIFT_DAYS, overallOf, npcSplit } from '../league/training.js';
import { EFFORT_GAMES_FULL } from '../league/effort.js';
import { RETIRE_AGE } from '../league/callup.js';
import { choiceOf } from '../league/tools/train_sim.mjs';
import * as lib from '../functions/lib/agents.js';

const problems = [], bad = m => problems.push(m);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r = rng(564), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const EDGE = Math.floor(DAYS_PER_SEASON / 3);   /* a third of a season of the mini-game bonus (#1027; was 60 of 180), rounded down */
const DAYS = [1, 7, 29, 30, 31, 100, DAYS_PER_SEASON, 400];

/* #1035: an NPC ages like a created player of the same age: same age after N * DAYS_PER_SEASON days, N = 1..3 (own rng: the loop below keeps its draws) */
{ const made = makePlayer(1035, choiceOf(0, rng(1035))), p = made.player;
  for (let n = 1; n <= 3; n++) {
    const created = viewOf(p, made.ratings, growTo(p, made.ratings, n * DAYS_PER_SEASON)).player.age, npc = npcAgeAt(p.age, n * DAYS_PER_SEASON);
    if (created !== npc || npc !== p.age + n) bad(`NPC age after ${n} seasons ${npc}, created ${created}, want ${p.age + n}`);
  }
  if (npcAgeAt(p.age, DAYS_PER_SEASON - 1) !== p.age) bad('NPC aged before a full season');
  if (npcAgeAt(p.age, 100000) !== RETIRE_AGE) bad('NPC age passes RETIRE_AGE');
}
for (let i = 0; i < 40; i++) {
  const made = makePlayer(1000 + i * 7, choiceOf(i, r)), { player: p, ratings: R } = made, tag = `${p.id} (${p.role ? 'pit' : 'bat'})`;
  const v0 = viewOf(p, R, growTo(p, R, 0));
  for (const k of Object.keys(R)) if (k !== 'ovr' && v0.ratings[k] !== R[k]) bad(`${tag}: 0 days changes ${k} ${R[k]} -> ${v0.ratings[k]}`);
  if (v0.ratings.ovr !== R.ovr) bad(`${tag}: 0 days changes ovr ${R.ovr} -> ${v0.ratings.ovr}`);
  if (v0.player.age !== p.age) bad(`${tag}: 0 days changes the age`);
  for (const d of DAYS) {
    const full = growTo(p, R, d), again = growTo(p, R, d);
    if (!same(full, again)) bad(`${tag}: day ${d} is not deterministic`);
    for (const c of [1, 10, 30, 99]) if (c < d) {
      const mid = growTo(p, R, c), viaCkpt = growTo(p, R, d, JSON.parse(JSON.stringify(checkpointOf(mid))));
      if (!same(full.abil, viaCkpt.abil) || full.day !== viaCkpt.day) bad(`${tag}: checkpoint at ${c} differs from a replay at day ${d}`);
    }
    if (overallOf(full) > Math.max(R.pot, R.ovr)) bad(`${tag}: day ${d} overall ${overallOf(full)} passes the potential ${R.pot}`);
    for (const [k, x] of Object.entries(full.abil)) if (x > ABIL_MAX) bad(`${tag}: ${k} ${x} passes ${ABIL_MAX}`);
  }
  if (!p.role) { const g = viewOf(p, R, growTo(p, R, DAYS_PER_SEASON)); if (R.pot > R.ovr + 5 && g.ratings.ovr <= R.ovr) bad(`${tag}: no growth in a season (${R.ovr} -> ${g.ratings.ovr}, pot ${R.pot})`); }
  const bonus = { ...p, bonus: Object.fromEntries(Array.from({ length: EDGE }, (_, d) => [d, ACTIVE_BONUS])) };
  if (R.pot > R.ovr + 8 && overallOf(growTo(bonus, R, EDGE)) <= overallOf(growTo(p, R, EDGE))) bad(`${tag}: a ${EDGE}-day bonus does not help`);
  { /* #1072: the public player carries 汗水 (lift, whole points 0..LIFT_MAX), never the potential; hands-off = 0, a daily player > 0 */
    const dayN = 2 * LIFT_DAYS, daily = { ...p, bonus: Object.fromEntries(Array.from({ length: dayN }, (_, d) => [d, ACTIVE_BONUS])) };
    const vh = viewOf(p, R, growTo(p, R, dayN)).player, vd = viewOf(daily, R, growTo(daily, R, dayN)).player;
    if (vh.lift !== 0) bad(`${tag}: hands-off shows a lift of ${vh.lift}`);
    if (vh.effort !== 0 || vd.effort !== dayN) bad(`${tag}: effort days shown ${vh.effort} / ${vd.effort}, want 0 / ${dayN}`);   /* #1093: the roll progress reads this */
    if (vd.lift !== LIFT_MAX) bad(`${tag}: ${dayN} daily days show lift ${vd.lift}, not ${LIFT_MAX}`);
  }
  const old = { ...p, age: RETIRE_AGE - 1 }, a = growTo(old, R, 5 * DAYS_PER_SEASON), b = growTo(old, R, 9 * DAYS_PER_SEASON);
  if (a.day !== DAYS_PER_SEASON || !same(a.abil, b.abil)) bad(`${tag}: a player reaching age ${RETIRE_AGE} keeps training (day ${a.day})`);
}

/* the server, against an in-memory SQLite (the shim of tests/agent.check.mjs) */
const { DatabaseSync } = (process.removeAllListeners('warning'), createRequire(import.meta.url)('node:sqlite'));
const sql = new DatabaseSync(':memory:');
const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
  run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
const db = { prepare: t => stmt(t), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; } }, env = { DB: db };
const key = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
const call = async (h, { method = 'GET', url = '/api/x', k, body } = {}) => {
  const headers = { 'CF-Connecting-IP': '1.1.1.1' }; if (k) headers.authorization = `Bearer ${k}`;
  const res = await h({ request: new Request('https://dev.cloudball-3uy.pages.dev' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const k = key();
await call(lib.register, { method: 'POST', k });
sql.prepare('UPDATE agents SET seed = 564001').run();   /* a fixed seed: this player has room to grow (a random one may sit at his potential) */
const choice = { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: 0 };
const made = await call(lib.create, { method: 'POST', k, body: choice });
if (made.status !== 201) bad(`create: ${made.status}`);
const fresh = (await call(lib.mine, { k })).body.player;
if (!same(fresh.ratings, made.body.player.ratings)) bad('a player created just now must read his creation ratings');
const created0 = sql.prepare('SELECT ratings, created_at FROM players WHERE agent_id != ?1 AND agent_id NOT LIKE ?2').get('x', 'sys:%');
sql.prepare('UPDATE players SET created_at = created_at - ?1 WHERE ratings = ?2').run(100 * 86400000, created0.ratings);
const a = (await call(lib.mine, { k })).body.player, b = (await call(lib.mine, { k })).body.player;
if (same(a.ratings, fresh.ratings)) bad('a player created 100 days ago shows his creation numbers');
if (!same(a, b)) bad('two reads of the same day differ');
if ('ckpt' in a.player) bad('the checkpoint leaks into the public player');
const row = sql.prepare("SELECT player, ratings, ovr FROM players WHERE agent_id NOT LIKE 'sys:%'").get();
if (row.ratings !== created0.ratings) bad('the creation ratings in the row were changed');
const stored = JSON.parse(row.player).ckpt;
if (!stored || stored.day < 100 - CKPT_EVERY) bad('no checkpoint written back after 100 days');
if (row.ovr !== a.ratings.ovr && Math.abs(row.ovr - a.ratings.ovr) > 6) bad('the ovr column does not follow the checkpoint');
const list = (await call(lib.list, { url: '/api/freeagents?sort=new' })).body.players, mineRow = list.find(x => x.id === a.id);
if (!mineRow || !same(mineRow.ratings, a.ratings)) bad('the free-agent list shows other numbers than the player page');
const sys = list.filter(x => x.player.system), sysRaw = sql.prepare("SELECT ratings FROM players WHERE agent_id LIKE 'sys:%' ORDER BY pid").all().map(x => JSON.parse(x.ratings));
if (!sys.length || sys.some(x => x.ratings.ovr !== sysRaw.find(y => y.ovr === x.ratings.ovr)?.ovr)) bad('a 系統 filler moved on a fresh store (day 0)');
/* #1295: a 系統 filler grows on the plain age curve: after 3 seasons he is better than his creation numbers while he has room, never passes his potential,
 * and a fan-agent player of the same build with the daily bonus out-grows him. Same read twice = same numbers. */
{ const sysRow = sql.prepare("SELECT pid, player, ratings FROM players WHERE agent_id LIKE 'sys:%' AND kind = 'bat' ORDER BY pid LIMIT 1").get(), p0 = JSON.parse(sysRow.player), R0 = JSON.parse(sysRow.ratings);
  if (!(R0.pot > R0.ovr + 5)) bad(`#1295 test: the 系統 filler has no room to grow (ovr ${R0.ovr}, pot ${R0.pot})`);
  const D = 3 * DAYS_PER_SEASON;
  sql.prepare('UPDATE players SET created_at = created_at - ?1 WHERE pid = ?2').run(D * 86400000, sysRow.pid);
  const row = () => sql.prepare('SELECT * FROM players WHERE pid = ?1').get(sysRow.pid), now = Date.now();
  const g1 = lib.growRow(row(), now), g2 = lib.growRow(row(), now);
  if (!same(g1, g2)) bad('#1295: two reads of a 系統 filler differ');
  if (g1.ratings.ovr <= R0.ovr) bad(`#1295: a 系統 filler did not grow in 3 seasons (${R0.ovr} -> ${g1.ratings.ovr})`);
  if (g1.ratings.ovr > R0.pot) bad(`#1295: a 系統 filler passed his potential (${g1.ratings.ovr} > ${R0.pot})`);
  if (g1.player.age !== p0.age + 3) bad(`#1295: a 系統 filler aged to ${g1.player.age}, want ${p0.age + 3}`);
  if (g1.player.effort || g1.player.lift || (g1.player.rolls || []).length) bad('#1295: a 系統 filler got effort, lift or 覺醒 rolls');
  if ('ckpt' in g1.player || 'rollSeed' in g1.player) bad('#1295: a 系統 filler leaks his checkpoint or secret');
  const npc = growTo({ ...p0, train: npcSplit({ split: p0.train }) }, R0, D), fan = growTo({ ...p0, bonus: Object.fromEntries(Array.from({ length: D }, (_, d) => [d, ACTIVE_BONUS])) }, R0, D);
  if (overallOf(fan) <= overallOf(npc)) bad(`#1295: the daily fan (${overallOf(fan)}) does not out-grow the 系統 filler (${overallOf(npc)})`);
  /* stops at the potential: a long replay never passes it */
  const long = lib.growRow({ ...row(), created_at: now - 60 * DAYS_PER_SEASON * 86400000 }, now);
  if (long.ratings.ovr > R0.pot) bad(`#1295: after 60 seasons the 系統 filler passed his potential (${long.ratings.ovr} > ${R0.pot})`);
  if (long.save === undefined) bad('#1295: no save field');
}
const full = growTo(JSON.parse(row.player), JSON.parse(row.ratings), 100);
if (!same(viewOf(JSON.parse(row.player), JSON.parse(row.ratings), full).ratings, a.ratings)) bad('the server numbers differ from a full replay from creation');

/* #1203: 汗水 and 覺醒 rolls count the games played that day, not the size of the bonus. With today's flat bonus (full day = ACTIVE_BONUS,
 * hands-off = none) the games path is byte-identical to the bonus path on seeded players; a day whose bonus differs from the flat one keeps its effort. */
{ const D = 120, flat = {}, played = {}, uneven = {}, partialBonus = {}, partialPlayed = {};
  for (let d = 0; d < D; d++) { if (d % 5 === 4) continue; flat[d] = ACTIVE_BONUS; played[d] = EFFORT_GAMES_FULL; uneven[d] = ACTIVE_BONUS * (d % 3 === 0 ? 0.6 : d % 3 === 1 ? 1.2 : 1.5); partialBonus[d] = ACTIVE_BONUS * ((d % 3) + 1) / EFFORT_GAMES_FULL; partialPlayed[d] = (d % 3) + 1; }
  if (effortOn({}, 3) !== undefined || effortOn({ played: { 3: 2 } }, 3) !== 2 / EFFORT_GAMES_FULL || effortOn({ played: { 3: 9 } }, 3) !== 1 || effortOn({ played: { 3: 1.5 } }, 3) !== undefined) bad('effortOn: none = undefined, n / EFFORT_GAMES_FULL capped at 1, whole numbers only');
  let rolled = 0;
  for (let i = 0; i < 12; i++) {
    const made = makePlayer(1203 + i * 11, choiceOf(i, rng(1203 + i)), 0xabc000 + i), { player: p, ratings: R } = made;
    const old = growTo({ ...p, bonus: flat }, R, D), viaGames = growTo({ ...p, bonus: flat, played }, R, D);
    if (!same(old, viaGames)) bad(`${p.id}: games path differs from the flat bonus path`);
    rolled += (old.rolls || []).length;
    const luck = growTo({ ...p, bonus: uneven, played }, R, D);
    if (luck.effort !== old.effort || !same(luck.rolls, old.rolls)) bad(`${p.id}: an uneven bonus changed effort ${old.effort} -> ${luck.effort} or the rolls`);
    const lazy = growTo({ ...p, bonus: uneven }, R, D);
    if (lazy.effort >= old.effort) bad(`${p.id}: control: without the games record an uneven bonus should cost effort (${lazy.effort} vs ${old.effort})`);
    const a = growTo({ ...p, bonus: partialBonus }, R, D), b = growTo({ ...p, bonus: partialBonus, played: partialPlayed }, R, D);
    if (Math.abs(a.effort - b.effort) > 1e-9) bad(`${p.id}: partial days: effort ${a.effort} vs ${b.effort}`);
  }
  if (!rolled) bad('#1203 test: no 覺醒 roll fired in 120 days, so it does not exercise the rolls');
}

/* #1307 part 1: 覺醒 only while on a team. Every day played in full (effort 1 a day), so crossing k lands on growth day ROLL_EVERY * k - 1. */
{ const D = ROLL_EVERY * 6, played = {}, flat = {};
  for (let d = 0; d < D; d++) { played[d] = EFFORT_GAMES_FULL; flat[d] = ACTIVE_BONUS; }
  const all = Object.fromEntries(Object.keys(played).map(d => [d, 1]));
  if (teamOn({}, 5) !== true || teamOn({ teamDays: { 1: 1 } }, 5) !== true || teamOn({ teamDays: {}, teamSince: 3 }, 2) !== true
    || teamOn({ teamDays: {}, teamSince: 3 }, 3) !== false || teamOn({ teamDays: { 4: 1 }, teamSince: 3 }, 4) !== true) bad('#1307 teamOn: no map / no teamSince = on; before teamSince = on; from it a cell is needed');
  /* player.team is the 二軍 team id (functions/lib/agents.js place); it must never be read as the day map */
  if (teamOn({ team: 'tpe', teamSince: 3 }, 5) !== true || teamOn({ team: { 5: 1 }, teamDays: {}, teamSince: 3 }, 5) !== false) bad('#1307 teamOn reads player.team (the 二軍 team id) instead of teamDays');
  let checked = 0;
  for (let i = 0; i < 30 && checked < 4; i++) {
    const { player: p, ratings: R } = makePlayer(1307 + i * 13, choiceOf(i, rng(1307 + i)), 0x1307000 + i);
    const old = growTo({ ...p, bonus: flat, played }, R, D);
    /* old rows: same as a replay that never passes rollOk (the pre-#1307 call), and as a full map from day 0 */
    const s = { pit: !!p.role, age0: p.age, day: 0, pot: R.pot, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in R ? R[k] : p.pitches[k]])), effort: 0, wins: 0, rolls: [], rollSeed: p.rollSeed };
    while (s.day < D) trainDay(s, dayRng(p.id, s.day), flat[s.day], 1);
    const bare = c => ({ ...c, rolls: c.rolls.map(({ game, ...x }) => x) });   /* #1299 d1: growTo stamps each roll's game; the plain trainDay replay has none */
    if (!same(bare(checkpointOf(old)), checkpointOf(s))) bad(`#1307 ${p.id}: a row without a team map grows differently from the plain trainDay replay`);
    if (!same(old, growTo({ ...p, bonus: flat, played, teamDays: all, teamSince: 0 }, R, D))) bad(`#1307 ${p.id}: team every day differs from an old row`);
    if (!same(old, growTo({ ...p, bonus: flat, played, teamDays: {} }, R, D))) bad(`#1307 ${p.id}: a map without teamSince changed an old row`);
    if (old.skipped) bad(`#1307 ${p.id}: an old row skipped rolls`);
    const won = (old.rolls || []).map(x => x.k);
    if (!won.length || p.age + D / DAYS_PER_SEASON >= 30) continue;
    const k = won[0], off = ROLL_EVERY * k - 1, team = { ...all }; delete team[off];
    const gap = growTo({ ...p, bonus: flat, played, teamDays: team, teamSince: 0 }, R, D);
    if (gap.skipped !== 1) bad(`#1307 ${p.id}: the off-team crossing k=${k} counted ${gap.skipped} skips, want 1`);
    if (gap.rolls.some(x => x.k === k)) bad(`#1307 ${p.id}: roll k=${k} drew on an off-team day`);
    if (!same(gap.rolls.map(x => x.k), won.filter(x => x !== k))) bad(`#1307 ${p.id}: later rolls are not the same secret's k+1.. (${gap.rolls.map(x => x.k)} vs ${won})`);
    for (const x of gap.rolls) if (x.won !== rollK(p.rollSeed, x.k, 0).won) bad(`#1307 ${p.id}: roll ${x.k} is not rollK of the secret`);
    if (gap.wins !== old.wins - 1) bad(`#1307 ${p.id}: the skipped roll was banked (wins ${gap.wins}, team every day ${old.wins})`);
    if (gap.effort !== old.effort) bad(`#1307 ${p.id}: an off-team day changed effort`);
    /* off-team days without a crossing change nothing */
    const quiet = { ...all }; for (let d = 0; d < D; d++) if ((d + 1) % ROLL_EVERY) delete quiet[d];
    if (!same(old, growTo({ ...p, bonus: flat, played, teamDays: quiet, teamSince: 0 }, R, D))) bad(`#1307 ${p.id}: off-team days without a crossing changed the state`);
    /* before teamSince every day counts as a team day */
    if (!same(old, growTo({ ...p, bonus: flat, played, teamDays: {}, teamSince: D }, R, D))) bad(`#1307 ${p.id}: days before teamSince were treated as off-team`);
    /* checkpoint after the skip = full replay, skipped count kept */
    const mid = growTo({ ...p, bonus: flat, played, teamDays: team, teamSince: 0 }, R, off + 3), ck = checkpointOf(mid);
    if (ck.skipped !== 1) bad(`#1307 ${p.id}: the checkpoint lost the skipped count`);
    if (!same(checkpointOf(gap), checkpointOf(growTo({ ...p, bonus: flat, played, teamDays: team, teamSince: 0 }, R, D, ck)))) bad(`#1307 ${p.id}: replay from a checkpoint after a skip differs`);
    if ('skipped' in checkpointOf(old)) bad(`#1307 ${p.id}: an old row's checkpoint gained a skipped field`);
    checked++;
  }
  if (checked < 2) bad(`#1307 test: only ${checked} players won a roll in ${D} days; it does not exercise the gate`);
}

/* #1299 part d1: each roll carries the game that crossed it. Brute force: number every counted game from creation (each one adds
 * 1 / EFFORT_GAMES_FULL of 汗水); roll k belongs to global game k * ROLL_EVERY * EFFORT_GAMES_FULL, i.e. a day and its n-th game. */
{ if (!same(rollGame(13, 14, 1, 13, 3), { day: 13, n: 3 }) || !same(rollGame(13 + 1 / 3, 14 + 1 / 3, 1, 9, 3), { day: 9, n: 2 })
    || !same(rollGame(13 + 2 / 3, 14, 1, 4), { day: 4, n: 1 }) || !same(rollGame(13, 14, 1, 2), { day: 2, n: 3 })) bad('#1299 d1 rollGame: wrong game for a hand case');
  const D = ROLL_EVERY * 8, played = {}, bonus = {}, flat = {}, flatPlayed = {};
  for (let d = 0; d < D; d++) { played[d] = (d % 3) + 1; bonus[d] = ACTIVE_BONUS * played[d] / EFFORT_GAMES_FULL; flat[d] = ACTIVE_BONUS; flatPlayed[d] = EFFORT_GAMES_FULL; }
  const where = g => { let sum = 0; for (let d = 0; d < D; d++) { if (g <= sum + played[d]) return { day: d, n: g - sum }; sum += played[d]; } return null; };
  let seen = 0, seenFlat = 0;
  for (let i = 0; i < 20; i++) {
    const { player: p, ratings: R } = makePlayer(1299 + i * 7, choiceOf(i, rng(1299 + i)), 0x1299000 + i);
    const s = growTo({ ...p, bonus, played }, R, D);
    for (const x of s.rolls) { seen++; if (!same(x.game, where(x.k * ROLL_EVERY * EFFORT_GAMES_FULL))) bad(`#1299 d1 ${p.id}: roll ${x.k} game ${JSON.stringify(x.game)}, want ${JSON.stringify(where(x.k * ROLL_EVERY * EFFORT_GAMES_FULL))}`); }
    const lazy = growTo({ ...p, bonus }, R, D);   /* no games record: the effort in whole games gives the same answer */
    if (!same(lazy.rolls, s.rolls)) bad(`#1299 d1 ${p.id}: without played the roll games differ`);
    const f = growTo({ ...p, bonus: flat, played: flatPlayed }, R, D);
    for (const x of f.rolls) { seenFlat++; if (!same(x.game, { day: ROLL_EVERY * x.k - 1, n: EFFORT_GAMES_FULL })) bad(`#1299 d1 ${p.id}: full days, roll ${x.k} game ${JSON.stringify(x.game)}`); }
    /* an old checkpoint (rolls without game) still replays, keeps those rolls as they were, and stamps only the new ones */
    const mid = growTo({ ...p, bonus, played }, R, D / 2), ck = checkpointOf(mid); ck.rolls = ck.rolls.map(({ game, ...x }) => x);
    const on = growTo({ ...p, bonus, played }, R, D, ck);
    if (!same(on.abil, s.abil) || on.pot !== s.pot || on.rolls.length !== s.rolls.length) bad(`#1299 d1 ${p.id}: an old checkpoint without roll games replays differently`);
    if (on.rolls.some((x, j) => j < ck.rolls.length ? 'game' in x : !same(x.game, s.rolls[j].game))) bad(`#1299 d1 ${p.id}: old rolls gained a game or new ones lost it`);
    if (viewOf(p, R, on).player.rolls.length !== on.rolls.length) bad(`#1299 d1 ${p.id}: viewOf dropped rolls`);
  }
  if (seen < 3 || seenFlat < 3) bad(`#1299 d1 test: only ${seen} / ${seenFlat} rolls won; it does not exercise the game key`);
}

if (problems.length) { console.error(`growth check FAILED (${problems.length}):\n` + problems.slice(0, 30).map(x => '  - ' + x).join('\n')); process.exit(1); }
console.log('growth check ok: determinism, checkpoint = full replay, potential and ABIL_MAX hold, bonus and retirement, server lazy growth + write-back');
