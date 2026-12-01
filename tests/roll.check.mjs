/* 覺醒 rolls (#1092, option A of #1091). Fails when
 *   - a created player (makePlayer with a rollSeed) does not start at POT_START, or an NPC (no rollSeed) does not keep his drawn potential,
 *   - roll k is not the same for the same secret (determinism), a win is not +1..ROLL_STEP_MAX or JACKPOT_STEP, potential passes ABIL_MAX,
 *   - a hands-off player (no effort) rolls, a player without a secret rolls, a roll comes at age ROLL_LAST_AGE or later,
 *   - a roll comes anywhere but when effort crosses a multiple of ROLL_EVERY, or a replay from a checkpoint differs from one from creation,
 *   - the win share over many rolls is far from ROLL_P, or jackpots are far from JACKPOT_SHARE of the wins,
 *   - the secret is not on the stored row, equals agents.seed, or leaks in create / mine / the free-agent list.
 * Usage: node tests/roll.check.mjs */
import { createRequire } from 'node:module';
import { makePlayer } from '../league/freeagents.js';
import { growTo, checkpointOf } from '../league/growth.js';
import { POT_START, ROLL_EVERY, ROLL_LAST_AGE, ROLL_P, ROLL_STEP_MAX, JACKPOT_STEP, JACKPOT_SHARE, ABIL_MAX, ACTIVE_BONUS, DAYS_PER_SEASON, rollK, rollName } from '../league/training.js';
import { choiceOf } from '../league/tools/train_sim.mjs';
import * as lib from '../functions/lib/agents.js';

const problems = [], bad = m => problems.push(m), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r = rng(1092), SECRET = 123456789;

/* creation: same start for everybody created, NPC keeps the draw */
for (let i = 0; i < 20; i++) {
  const c = choiceOf(i, r), seed = 5000 + i * 11, made = makePlayer(seed, c, SECRET + i), npc = makePlayer(seed, c);
  if (made.ratings.pot !== POT_START) bad(`created ${i}: pot ${made.ratings.pot}, want ${POT_START}`);
  if (!same(npc.ratings.pot, makePlayer(seed, c).ratings.pot)) bad(`NPC ${i} potential not stable`);
  if (made.player.rollSeed !== SECRET + i) bad(`created ${i}: rollSeed not on the player`);
  if ('rollSeed' in npc.player) bad(`NPC ${i} has a rollSeed`);
}
{ const c = choiceOf(3, r), a = makePlayer(77, c, 1), b = makePlayer(77, c, 99999), n = makePlayer(77, c);
  if (a.ratings.pot !== b.ratings.pot) bad('created potential depends on the secret');
  if (n.ratings.pot !== makePlayer(77, c).ratings.pot || ![...Array(30).keys()].some(i => makePlayer(77 + i, c).ratings.pot !== POT_START)) bad('NPC potentials are not drawn any more');
}

/* one roll */
{ let wins = 0, jack = 0, n = 20000;
  for (let k = 1; k <= n; k++) {
    const x = rollK(SECRET, k, 70), y = rollK(SECRET, k, 70);
    if (!same(x, y)) bad(`roll ${k} not deterministic`);
    if (x.won) { wins++; if (x.won === JACKPOT_STEP) jack++; else if (x.won < 1 || x.won > ROLL_STEP_MAX) bad(`roll ${k}: won ${x.won}`); }
    if (x.pot !== 70 + x.won) bad(`roll ${k}: pot ${x.pot} won ${x.won}`);
  }
  if (Math.abs(wins / n - ROLL_P) > 0.015) bad(`win share ${wins / n} far from ${ROLL_P}`);
  if (Math.abs(jack / wins - JACKPOT_SHARE) > 0.015) bad(`jackpot share ${jack / wins} far from ${JACKPOT_SHARE}`);
  if (rollK(SECRET, 1, 98).pot > ABIL_MAX || rollK(SECRET, 2, 99).pot > ABIL_MAX) bad('potential passes ABIL_MAX');
  if (same(Array.from({ length: 50 }, (_, k) => rollK(1, k + 1, 66)), Array.from({ length: 50 }, (_, k) => rollK(2, k + 1, 66)))) bad('two secrets roll the same');
}

/* growth: who rolls and when */
const run = (secret, bonus, days, age = 20) => {
  const c = choiceOf(2, rng(4)), made = makePlayer(900, c, secret), p = { ...made.player, age };
  if (secret === undefined) delete p.rollSeed;
  if (bonus) p.bonus = Object.fromEntries(Array.from({ length: days }, (_, d) => [d, bonus]));
  return { p, R: made.ratings, s: growTo(p, made.ratings, days) };
};
{ const h = run(SECRET, 0, 20 * DAYS_PER_SEASON); if (h.s.pot !== h.R.pot || h.s.wins) bad('hands-off player rolled');
  const n = run(undefined, ACTIVE_BONUS, 20 * DAYS_PER_SEASON); if (n.s.pot !== n.R.pot || n.s.wins) bad('a player without a secret rolled');
  const d = run(SECRET, ACTIVE_BONUS, 10 * DAYS_PER_SEASON), late = run(SECRET, ACTIVE_BONUS, 10 * DAYS_PER_SEASON, ROLL_LAST_AGE);
  if (late.s.pot !== late.R.pot) bad('a roll came at age ROLL_LAST_AGE or later');
  let want = d.R.pot; for (let k = 1; k <= Math.floor(d.s.effort / ROLL_EVERY); k++) want = rollK(SECRET, k, want).pot;
  if (d.s.pot !== want) bad(`daily player potential ${d.s.pot}, rolls say ${want}`);
  if (d.s.effort < 100) bad(`daily effort ${d.s.effort}`);
  /* nothing before the first multiple: ROLL_EVERY - 1 daily days = no roll */
  const early = run(SECRET, ACTIVE_BONUS, ROLL_EVERY - 1); if (early.s.pot !== early.R.pot) bad('rolled before effort reached ROLL_EVERY');
  for (const days of [13, 14, 15, 29, 30, 100]) {
    const full = run(SECRET, ACTIVE_BONUS, days), part = growTo(full.p, full.R, Math.floor(days / 2)), ck = checkpointOf(part), rest = growTo(full.p, full.R, days, ck);
    if (rest.pot !== full.s.pot || rest.wins !== full.s.wins) bad(`checkpoint replay differs at ${days} days`);
    if (!('pot' in ck && 'wins' in ck)) bad('the checkpoint lacks pot / wins');
  }
}

/* server: the secret is stored, is not agents.seed and never shown */
{ const { DatabaseSync } = (process.removeAllListeners('warning'), createRequire(import.meta.url)('node:sqlite')), sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
  const db = { prepare: t => stmt(t), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; } }, env = { DB: db };
  const call = async (h, { method = 'GET', url = '/api/x', k, body } = {}) => {
    const headers = { 'CF-Connecting-IP': '1.1.1.1' }; if (k) headers.authorization = `Bearer ${k}`;
    const res = await h({ request: new Request('https://dev.cloudball-3uy.pages.dev' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const k = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  await call(lib.register, { method: 'POST', k });
  let made; for (let nd = 0; nd < 40; nd++) { made = await call(lib.create, { method: 'POST', k, body: { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: nd } }); if (made.status !== 409) break; }   /* a name can collide with a filler's: try the next draw */
  if (made.status !== 201) bad(`create: ${made.status}`);
  const row = sql.prepare("SELECT player FROM players WHERE agent_id NOT LIKE 'sys:%'").get(), stored = JSON.parse(row.player), seed = sql.prepare('SELECT seed FROM agents').get().seed;
  if (!Number.isInteger(stored.rollSeed)) bad('no rollSeed on the stored row');
  if (stored.rollSeed === seed) bad('rollSeed is agents.seed');
  if (made.body.player.ratings.pot !== POT_START) bad(`created potential ${made.body.player.ratings.pot}, want ${POT_START}`);
  const mine = JSON.stringify((await call(lib.mine, { k })).body), all = JSON.stringify((await call(lib.list, { url: '/api/freeagents?sort=new' })).body);
  for (const [name, text] of [['create', JSON.stringify(made.body)], ['mine', mine], ['list', all]]) if (text.includes('rollSeed') || text.includes(String(stored.rollSeed))) bad(`the secret leaks in ${name}`);
}

/* part 2: a player made before the rolls (no rollSeed on the row) gets a stored secret on his first read, then rolls from his past effort */
{ const { DatabaseSync } = (process.removeAllListeners('warning'), createRequire(import.meta.url)('node:sqlite')), sql = new DatabaseSync(':memory:');
  const stmt = (text, args = []) => ({ bind: (...a) => stmt(text, a), first: async () => sql.prepare(text).get(...args) ?? null,
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...args).changes) } }), all: async () => ({ results: sql.prepare(text).all(...args) }) });
  const db = { prepare: t => stmt(t), batch: async l => { const o = []; for (const s of l) o.push(await s.run()); return o; } }, env = { DB: db };
  const call = async (h, { method = 'GET', url = '/api/x', k, body } = {}) => {
    const headers = { 'CF-Connecting-IP': '1.1.1.1' }; if (k) headers.authorization = `Bearer ${k}`;
    const res = await h({ request: new Request('https://dev.cloudball-3uy.pages.dev' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const k = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  await call(lib.register, { method: 'POST', k });
  let made; for (let nd = 0; nd < 40; nd++) { made = await call(lib.create, { method: 'POST', k, body: { kind: 'bat', pos: 'SS', bats: 'L', build: 'slim', look: { head: 3, skin: 2, hair: 5 }, points: { con: 70, pow: 40, eye: 65, spd: 70, arm: 60 }, nameDraw: nd } }); if (made.status !== 409) break; }   /* a name can collide with a filler's: try the next draw */
  const DAYS = 200, row = sql.prepare("SELECT pid, player FROM players WHERE agent_id NOT LIKE 'sys:%'").get(), pl = JSON.parse(row.player);
  delete pl.rollSeed; delete pl.ckpt; pl.bonus = Object.fromEntries(Array.from({ length: DAYS }, (_, d) => [d, ACTIVE_BONUS]));
  sql.prepare('UPDATE players SET player = ?2, created_at = ?3 WHERE pid = ?1').run(row.pid, JSON.stringify(pl), Date.now() - DAYS * 86400000 - 1000);
  /* the secret is minted at random on the first read, so a legacy player can draw no win in 200 days (~1 in 15): reset and read again until he has one */
  const pl0 = JSON.stringify(pl); let first, stored, seed, R, want;
  for (let tries = 0; tries < 40; tries++) {
    first = JSON.stringify((await call(lib.mine, { k })).body);
    stored = JSON.parse(sql.prepare('SELECT player FROM players WHERE pid = ?1').get(row.pid).player), seed = sql.prepare('SELECT seed FROM agents').get().seed;
    R = JSON.parse(sql.prepare('SELECT ratings FROM players WHERE pid = ?1').get(row.pid).ratings);
    want = growTo({ ...pl, rollSeed: stored.rollSeed }, { ...R, pot: Math.max(R.pot, POT_START) }, DAYS);
    if (want.wins >= 1) break;
    sql.prepare('UPDATE players SET player = ?2 WHERE pid = ?1').run(row.pid, pl0);
  }
  if (!Number.isInteger(stored.rollSeed)) bad('legacy player: no secret stored on first read');
  if (stored.rollSeed === seed) bad('legacy player: secret is agents.seed');
  if (!stored.ckpt || stored.ckpt.pot < POT_START) bad('legacy player: checkpoint lacks a potential of at least POT_START');
  if (want.wins < 1) bad('legacy player: this test needs at least one roll (change the day count)');
  if (stored.ckpt && (stored.ckpt.pot !== want.pot || stored.ckpt.wins !== want.wins)) bad(`legacy player: stored pot/wins ${stored.ckpt.pot}/${stored.ckpt.wins}, rolls say ${want.pot}/${want.wins}`);
  if (first.includes('rollSeed') || first.includes(String(stored.rollSeed))) bad('legacy player: the secret leaks in mine');
  const again = JSON.stringify((await call(lib.mine, { k })).body), after = JSON.parse(sql.prepare('SELECT player FROM players WHERE pid = ?1').get(row.pid).player);
  if (again !== first) bad('legacy player: a second read differs from the first');
  if (after.rollSeed !== stored.rollSeed) bad('legacy player: the secret changed on a second read');
}

/* #1093 part 2: every win is recorded once as { k, won, jack, name }, the name is a key of the split with odds equal to the split, and the history survives a checkpoint */
{ const c = choiceOf(5, rng(1)), made = makePlayer(100, c, 100), bonus = Object.fromEntries(Array.from({ length: 400 }, (_, d) => [d, ACTIVE_BONUS])), p = { ...made.player, bonus };
  const full = growTo(p, made.ratings, 400), rolls = full.rolls || [], keys = Object.keys(p.train);
  if (rolls.length !== full.wins || rolls.length < 3) bad(`roll log has ${rolls.length} entries, wins ${full.wins} (need >= 3 to test)`);
  let pot = POT_START; for (const x of rolls) { const y = rollK(100, x.k, pot); if (y.won !== x.won || !!y.jack !== !!x.jack) bad(`log entry k=${x.k} differs from rollK`); pot = y.pot; if (!keys.includes(x.name)) bad(`log entry k=${x.k} named ${x.name}, not a split key`); }
  if (new Set(rolls.map(x => x.k)).size !== rolls.length) bad('a roll is logged twice');
  const half = growTo(p, made.ratings, 150), rest = growTo(p, made.ratings, 400, JSON.parse(JSON.stringify(checkpointOf(half))));
  if (!same(rest.rolls, full.rolls)) bad('roll log from a checkpoint differs from one from creation');
  const split = { con: 70, pow: 30 }, n = 20000, got = { con: 0, pow: 0 };
  for (let k = 1; k <= n; k++) got[rollName(SECRET, k, split)]++;
  if (Math.abs(got.pow / n - 0.3) > 0.015) bad(`name odds: pow ${got.pow / n}, want 0.3`);
  if (rollName(SECRET, 9, split) !== rollName(SECRET, 9, split)) bad('rollName is not deterministic');
}

if (problems.length) { console.error(`roll check FAILED (${problems.length}):\n` + problems.slice(0, 30).map(x => '  - ' + x).join('\n')); process.exit(1); }
console.log('roll check ok: start potential, deterministic seeded rolls, win / jackpot shares, effort and age gates, checkpoint replay, secret stored and never shown, legacy players get one on first read, win log named by the split');
