/* 比賽經驗 growth (#1061 part 1, league/experience.js). Fails when
 *   - a day's experience bonus passes EXP_BONUS however many units are played, or 0 units give anything,
 *   - the same player over 14 days with guild games ends no higher in overall (summed ability points) than on the free market,
 *   - either run gains more than DAILY_CAP a day on its abilities,
 *   - the player's own bonus map or the input is changed, or a free-market player (no games) gets a different result than before.
 * static.mjs runs this file. Usage: node tests/experience.check.mjs */
import { makePlayer } from '../league/freeagents.js';
import { growTo } from '../league/growth.js';
import { DAILY_CAP, DAYS_PER_SEASON } from '../league/training.js';
import { experienceBonus, withExperience, EXP_BONUS } from '../league/experience.js';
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
  if (JSON.stringify(withExperience(p, {})) !== JSON.stringify({ ...p, bonus: {} })) bad(`${tag}: no games must leave the player as he was`);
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
if (guildBeat < N * 0.5) bad(`guild beat the free market for only ${guildBeat} of ${N} players (those with room to grow must gain more)`);

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`experience: ok (${N} players, guild ahead for ${guildBeat})`);
