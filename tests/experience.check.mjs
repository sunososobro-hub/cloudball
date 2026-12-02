/* 比賽經驗 growth (#1061 part 1, league/experience.js). Fails when
 *   - a day's experience bonus passes EXP_BONUS however many units are played, or 0 units give anything,
 *   - the same player over 14 days with guild games ends no higher in overall (summed ability points) than on the free market,
 *   - either run gains more than DAILY_CAP a day on its abilities,
 *   - the player's own bonus map or the input is changed, or a free-market player (no games) gets a different result than before.
 * static.mjs runs this file. Usage: node tests/experience.check.mjs */
import { makePlayer } from '../league/freeagents.js';
import { growTo } from '../league/growth.js';
import { DAILY_CAP, DAYS_PER_SEASON } from '../league/training.js';
import { experienceBonus, withExperience, playedFromLines, growthDayOfNight, playedByGrowthDay, EXP_BONUS } from '../league/experience.js';
import { choiceOf } from '../league/tools/train_sim.mjs';

const problems = [], bad = m => problems.push(m);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const TOL = 0.5;   /* the potential stop acts per step, so a player already at his ceiling can differ by a hair */
const total = s => Object.values(s.abil).reduce((a, b) => a + b, 0);

for (const kind of ['bat', 'pit']) {
  if (experienceBonus(kind, 0) !== 0) bad(`${kind}: 0 units give a bonus`);
  if (experienceBonus(kind, -3) !== 0 || experienceBonus(kind, NaN) !== 0) bad(`${kind}: bad units give a bonus`);
  for (const u of [1, 4, 9, 18, 40, 1000]) if (experienceBonus(kind, u) > EXP_BONUS + 1e-12) bad(`${kind}: ${u} units pass EXP_BONUS`);
  if (!(experienceBonus(kind, 1) < experienceBonus(kind, 3))) bad(`${kind}: more played does not give more (below a full game)`);
}
if (experienceBonus('xx', 5) !== 0) bad('unknown kind gives a bonus');

const r = rng(1061);
let guildBeat = 0, N = 24;
for (let i = 0; i < N; i++) {
  const made = makePlayer(1061000 + i, choiceOf(i, r)), { player: p, ratings: R } = made, pit = !!p.role, tag = `${p.id} (${pit ? 'pit' : 'bat'})`;
  const snap = JSON.stringify(p);
  const played = Object.fromEntries(Array.from({ length: DAYS_PER_SEASON }, (_, d) => [d, pit ? 25 : 5]));   /* a full game every day: more than the cap pays */
  const guild = withExperience(p, played);
  if (JSON.stringify(p) !== snap) bad(`${tag}: withExperience changed its input`);
  const free = growTo(p, R, DAYS_PER_SEASON), inGuild = growTo(guild, R, DAYS_PER_SEASON);
  if (JSON.stringify(withExperience(p, {})) !== JSON.stringify({ ...p, exp: {} })) bad(`${tag}: no games must leave the player as he was`);
  if (JSON.stringify(growTo(withExperience(p, {}), R, DAYS_PER_SEASON)) !== JSON.stringify(free)) bad(`${tag}: free market (no games) is not plain training`);
  const g = total(inGuild) - total(free);
  if (g < -TOL) bad(`${tag}: guild ended below the free market by ${-g}`);
  if (g > 1e-9) guildBeat++;
  const base = total(growTo(p, R, 0));
  for (const [m, s] of [['free', free], ['guild', inGuild]]) {
    const gained = total(s) - base;
    if (gained > DAILY_CAP * DAYS_PER_SEASON + 1e-9) bad(`${tag}: ${m} gained ${gained} in ${DAYS_PER_SEASON} days, over DAILY_CAP`);
  }
}
/* part 4: guild games give growth, never 汗水 (effort) or 覺醒 rolls; the mini-game days keep their own effort */
{
  const ACT = { bat: 5, pit: 25 };
  for (let i = 0; i < 12; i++) {
    const { player: p0, ratings: R } = makePlayer(1061500 + i, choiceOf(i, r)), kind = p0.role ? 'pit' : 'bat';
    const bonus = {}, played = {};
    for (let d = 0; d < DAYS_PER_SEASON; d++) { if (d % 3 === 0) bonus[d] = 0.3; if (d % 2 === 0) played[d] = ACT[kind]; }
    const p = { ...p0, bonus, rollSeed: 1061 + i }, g = withExperience(p, played);
    const a = growTo(g, R, DAYS_PER_SEASON), b = growTo(p, R, DAYS_PER_SEASON);
    if (Math.abs(a.effort - b.effort) > 1e-12) bad(`${p.id}: guild games changed 汗水 ${b.effort} -> ${a.effort}`);
    if (JSON.stringify(a.rolls) !== JSON.stringify(b.rolls)) bad(`${p.id}: guild games changed the 覺醒 rolls`);
    if (total(a) < total(b) - TOL) bad(`${p.id}: guild games lowered growth with mini-games`);
    const mid = growTo(g, R, 7), on = growTo(g, R, DAYS_PER_SEASON, mid);   /* checkpoint-safe: the same from a checkpoint */
    if (JSON.stringify(on.abil) !== JSON.stringify(a.abil)) bad(`${p.id}: experience from a checkpoint differs from a full replay`);
  }
}

if (guildBeat < N * 0.5) bad(`guild beat the free market for only ${guildBeat} of ${N} players (those with room to grow must gain more)`);

/* part 2: real box-line rows -> units per day */
{
  const shard = { 'g1:Ann': [[0, 5, 4, 2, 1, 0, 0, 1, 0, 0], [0, 4, 4, 1, 0, 0, 0, 0, 0, 0], [3, 3, 3, 0, 0, 0, 0, 0, 0, 0], [4, 'x', 1, 1, 1, 1, 1, 1, 1, 1], [-1, 9, 9, 9, 9, 9, 9, 9, 9, 9], [5, 1, 1]],
    'g1:Bo': [[2, 21, 54, 5, 1, 4], [2, 3, 9, 1, 0, 0]], 'g1:Zero': [[1, 0, 0, 0, 0, 0, 0, 0, 0, 0]] };
  const snap = JSON.stringify(shard);
  const a = playedFromLines(shard, 'g1:Ann', 'bat'), b = playedFromLines(shard, 'g1:Bo', 'pit');
  if (JSON.stringify(a) !== JSON.stringify({ 0: 9, 3: 3 })) bad(`bat rows: got ${JSON.stringify(a)}`);
  if (JSON.stringify(b) !== JSON.stringify({ 2: 24 })) bad(`pit rows: got ${JSON.stringify(b)}`);
  if (JSON.stringify(playedFromLines(shard, 'g1:Zero', 'bat')) !== '{}') bad('0 PA gives a day');
  if (JSON.stringify(playedFromLines(shard, 'g1:Ann', 'pit')) !== '{}') bad('batter rows read as pitcher rows');
  for (const bad1 of [null, undefined, [], 'x', {}, { 'g1:Ann': 5 }]) if (JSON.stringify(playedFromLines(bad1, 'g1:Ann', 'bat')) !== '{}') bad(`bad shard ${JSON.stringify(bad1)} gives units`);
  if (JSON.stringify(playedFromLines(shard, 'g1:Ann', 'bat', n => n + 10)) !== JSON.stringify({ 10: 9, 13: 3 })) bad('dayOf is not applied');
  if (JSON.stringify(shard) !== snap) bad('playedFromLines changed its input');
  const { player: p } = makePlayer(1061999, choiceOf(0, r));
  const w = withExperience(p, playedFromLines(shard, 'g1:Ann', p.role ? 'pit' : 'bat'));
  if (!(Object.keys(w.exp).length)) bad('rows did not reach player.exp');
  if (JSON.stringify(w.bonus) !== JSON.stringify(p.bonus)) bad('experience changed the mini-game bonus');
}

/* part 3: night -> growth day */
{
  const made = Date.parse('2026-12-01T00:00:00Z');
  if (growthDayOfNight(made, '2026-12-01') !== 0) bad('night of the creation day is not day 0');
  if (growthDayOfNight(made, '2026-12-04') !== 3) bad('night 3 days later is not day 3');
  if (growthDayOfNight(made, '2026-11-30') !== null) bad('a night before creation counts');
  for (const d of [undefined, null, 'x', '2026-13-45', '2026-12-4', 5]) if (growthDayOfNight(made, d) !== null) bad(`bad date ${d} gives a day`);
  if (growthDayOfNight(NaN, '2026-12-04') !== null) bad('bad createdAt gives a day');
  const shard = { 'g1:Ann': [[0, 5, 4, 2, 1, 0, 0, 1, 0, 0], [1, 3, 3, 0, 0, 0, 0, 0, 0, 0], [2, 4, 4, 1, 0, 0, 0, 0, 0, 0], [9, 4, 4, 1, 0, 0, 0, 0, 0, 0]] };
  const dates = { 0: '2026-11-30', 1: '2026-12-01', 2: '2026-12-02' };
  const got = playedByGrowthDay(shard, 'g1:Ann', 'bat', made, n => dates[n]);
  if (JSON.stringify(got) !== JSON.stringify({ 0: 3, 1: 4 })) bad(`playedByGrowthDay: got ${JSON.stringify(got)}`);
  if (JSON.stringify(playedByGrowthDay(shard, 'g1:Ann', 'bat', made)) !== '{}') bad('no dateOf gives days');
  let made2 = makePlayer(1061998, choiceOf(0, rng(7)));
  for (let i = 1; made2.player.role && i < 8; i++) made2 = makePlayer(1061998 + i, choiceOf(i, rng(7)));
  const { player: p, ratings: R } = made2;
  const a = growTo(withExperience(p, got), R, 3), b = growTo(p, R, 3);
  if (total(a) < total(b) - TOL) bad('guild nights lowered growth');
}

/* part 5: server grow() takes the played days; exp is never stored, a free-market read (no played) is unchanged */
{
  const { grow } = await import('../functions/lib/agents.js');
  const created = Date.UTC(2026, 10, 1), now = created + 10 * 86400000;
  const played = {}; for (let d = 0; d < 10; d++) played[d] = 4;
  const sum = r => Object.values(r).filter(Number.isFinite).reduce((a, b) => a + b, 0);
  let ahead = 0, seen = 0;
  for (let i = 0; seen < 12 && i < 60; i++) {
    const m = makePlayer(1061777 + i, choiceOf(i, rng(9)));
    if (m.player.role || !m.player.train) continue;
    seen++;
    const row = { pid: m.player.id, created_at: created, player: JSON.stringify(m.player), ratings: JSON.stringify(m.ratings) };
    const free = grow(row, now), same = grow(row, now, {}), guild = grow(row, now, played);
    if (JSON.stringify(free.ratings) !== JSON.stringify(same.ratings)) bad('empty played changed the free-market read');
    if (sum(guild.ratings) < sum(free.ratings) - TOL) bad('guild read below free market');
    if (sum(guild.ratings) > sum(free.ratings)) ahead++;
    if (guild.save && guild.save.player.includes('"exp"')) bad('exp was stored in the saved player');
    if (JSON.stringify(guild.player).includes('"exp"')) bad('exp leaked into the public player');
  }
  if (!seen || !ahead) bad(`guild never grew more than free market (${ahead} of ${seen})`);
}

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`experience: ok (${N} players, guild ahead for ${guildBeat})`);
