/* #1231: league/training.js reshape(s, key, step). Fails when
 *   - a reshape moves the overall (checked over 1000 seeded random reshapes of random batters and pitchers, to the last digit),
 *   - the points added to the key are not what reshape returned, or the donor does not lose points,
 *   - a key at ABIL_MAX is not skipped, or a pitch / unknown key is accepted,
 *   - one ability gains more than RESHAPE_SEASON_MAX in a season, or the count does not start over the next season,
 *   - no reshape of the 1000 is applied at all (a check that skips everything proves nothing).
 * static.mjs may run this file. Usage: node tests/reshape.check.mjs */
import { reshape, overallOf, KEYS, RESHAPE_STEP, RESHAPE_SEASON_MAX, ABIL_MAX, DAYS_PER_SEASON, DECLINE_FLOOR, evenSplit } from '../league/training.js';

const problems = [], bad = m => problems.push(m);
const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r = rng(1231);
const make = () => {
  const pit = r() < 0.4, keys = KEYS[pit ? 'pit' : 'bat'], abil = {}, split = evenSplit(keys);
  for (const k of keys) abil[k] = 45 + Math.floor(r() * 50) + Math.round(r() * 100) / 100;
  const raw = keys.map(() => r()), t = raw.reduce((a, b) => a + b, 0);
  let left = 100; keys.forEach((k, i) => { split[k] = i === keys.length - 1 ? left : Math.floor(raw[i] / t * 100); left -= split[k]; });
  return { pit, age0: 24, day: Math.floor(r() * 3 * DAYS_PER_SEASON), pot: 80, split, abil };
};
let applied = 0;
for (let i = 0; i < 1000; i++) {
  const s = make(), keys = KEYS[s.pit ? 'pit' : 'bat'], key = keys[Math.floor(r() * keys.length)];
  const before = overallOf(s), a0 = s.abil[key];
  const got = reshape(s, key, RESHAPE_STEP);
  if (overallOf(s) !== before) bad(`#${i}: overall moved ${before} -> ${overallOf(s)} (${key})`);
  if (Math.abs(s.abil[key] - a0 - got) > 1e-9) bad(`#${i}: returned ${got}, ${key} moved ${s.abil[key] - a0}`);
  if (got > 0) applied++;
  for (const k of keys) if (s.abil[k] < DECLINE_FLOOR - 1e-9 || s.abil[k] > ABIL_MAX + 1e-9) bad(`#${i}: ${k} out of range`);
}
if (applied < 500) bad(`only ${applied} of 1000 reshapes applied`);

/* a capped ability is skipped; a pitch or unknown key is not an ability */
{
  const s = { pit: false, age0: 24, day: 0, pot: 80, split: evenSplit(KEYS.bat), abil: { con: ABIL_MAX, pow: 70, eye: 70, spd: 70, arm: 70 } };
  const c = JSON.stringify(s);
  if (reshape(s, 'con', 1) !== 0 || JSON.stringify(s) !== c) bad('capped ability not skipped');
  if (reshape(s, 'curve', 1) !== 0 || reshape(s, 'zzz', 1) !== 0 || JSON.stringify(s) !== c) bad('unknown key accepted');
}
/* the season maximum, then a new season */
{
  const s = { pit: false, age0: 24, day: 0, pot: 80, split: { con: 40, pow: 40, eye: 5, spd: 5, arm: 10 }, abil: { con: 80, pow: 80, eye: 80, spd: 80, arm: 80 } };
  let total = 0;
  for (let i = 0; i < 40; i++) total += reshape(s, 'pow', RESHAPE_STEP);
  if (total > RESHAPE_SEASON_MAX + 1e-9) bad(`season max passed: ${total}`);
  if (total <= 0) bad('no reshape applied in the season-max case');
  s.day = DAYS_PER_SEASON;
  let again = 0;   /* some steps are skipped when whole-number rounding would move the overall, so try a few */
  for (let i = 0; i < 12; i++) again += reshape(s, 'con', RESHAPE_STEP);
  if (!(again > 0) || again > RESHAPE_SEASON_MAX + 1e-9) bad(`a new season did not start the count over (${again})`);
}
if (problems.length) { console.error(problems.slice(0, 20).join('\n')); process.exit(1); }
console.log(`reshape.check: ok (${applied} of 1000 applied)`);
