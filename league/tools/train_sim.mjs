/* How long a created player takes to reach the 一軍 (#369; potential caps the overall since #374). Hand-run, deterministic, prints only.
 *
 *   node league/tools/train_sim.mjs
 *
 * PLAYERS seeded created players (half batters, half pitchers; random legal point spreads and random training splits,
 * every tenth one with the even split) train day by day with league/training.js, twice: hands-off (bonus 0) and
 * active (ACTIVE_BONUS every day). Targets come from league/site/players.json (tier 1 = 一軍), nearest-rank:
 * the median overall and the bottom quartile. For each target it prints how many reach it within HORIZON days and,
 * over all players (a player who never reaches it counts as "never", sorted last), the p25 / median / p75 days, and the
 * same among the players who reach it. Two what-if rows drop the potential cap (NO_STOP) to show how much it decides.
 * It also prints the potential draw against the 一軍: share at or above the median, above the p75, and at or above
 * RATING_TOP (the star line of league/ratings.js, the rare tail), exact from the constants and as drawn.
 * Pitch lists (#378 part 2): the pitchers again, each with 1, 3 and 5 pitches (CREATE.pitches in order, the default
 * split of his role with that list; 5 is more than a created pitcher starts with, as if he learned two), hands-off and
 * active: days to the 一軍 median and the mean pitch rating gained after one season.
 * Learning (#378 part 5): the 1-pitch pitchers learn the next pitch with learnPitch, at LEARN_SHARE and at LEARN_WIDE
 * percent, hands-off and active: days until he can throw it (LEARN_AT).
 * Decline (#433): AGE_PLAYERS of the same players train on past the peak, hands-off and active; it prints the overall
 * p25 / median / p75 on the first day of each age in TABLE_AGES (up to 18 seasons for a 20-year-old) and after
 * LONG_SEASONS seasons.
 * Call-up (#500): for each player, days until he is ready (his overall at the weakest starter of his position, league/callup.js)
 * and, from then on, days until a slot opens at that position. Slots open only when a starter retires (RETIRE_AGE), on the
 * day his age gets there (starters keep their overall, nobody else queues: the best case, the wait is at least this long).
 * Edge (#923): the same players for EDGE_DAYS days as an NPC / 系統 player (even split, no bonus: the plain age curve), as a
 * fan-agent hands-off (his split) and active (his split + ACTIVE_BONUS); prints the median points gained on the abilities
 * he trained (split above the even share) and the ratio to the NPC, for the players with room to grow (EDGE_ROOM).
 * Effort (#1072, option B of #1070): the batters for EFFORT_DAYS days under three EFFORT_PROFILES (hands-off, casual =
 * ACTIVE_BONUS on 3 of 7 days, daily); prints the overall p25 / median / p75, the median 汗水 lift (liftOf) and the share at or
 * above the day-1 snapshot's batter 一軍 p25 / median (league/site/players.json, the league fans see) and the star line.
 * NPC vs 放養 vs 認真玩 (#1295): NPC_PLAYERS of the same created players (same age and potential) for NPC_SEASONS seasons through the
 * product's own growth paths: NPC = league/roster_growth.js rosterGrowTo (a players.json row: even split, no bonus, no 覺醒), 放養 =
 * league/growth.js growTo with nothing recorded (his split and his 覺醒 rolls), 認真玩 = growTo with ACTIVE_BONUS and EFFORT_GAMES_FULL
 * games on every day; prints the overall gained by the end of each season (p25 / median / p75) and the share that gained at all.
 * Printed as it comes out, never tuned. */
import { factoryPlayers } from './site.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { CREATE, makePlayer, potShareAtLeast } from '../freeagents.js';
import { RATING_TOP } from '../ratings.js';
import { rosterGrowTo } from '../roster_growth.js';
import { growTo, viewOf } from '../growth.js';
import { EFFORT_GAMES_FULL } from '../effort.js';
import { RETIRE_AGE, slotPos, weakestAt, starters } from '../callup.js';
import { trainDay, overallOf, ageOn, liftOf, declineFactor, defaultSplit, learnPitch, learnSplit, knownPitches, ACTIVE_BONUS, npcSplit, POT_START, ROLL_LAST_AGE, DAYS_PER_SEASON, SPLIT_TOTAL, LEARN_SHARE } from '../training.js';

export const PLAYERS = 1000, SIM_SEED = 369, SEASONS = 3, HORIZON = SEASONS * DAYS_PER_SEASON, EVEN_EVERY = 10;
const LOOK = { head: 0, skin: 0, hair: 0 };

const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/* nearest-rank quantile (no interpolation: a real player's number) */
const rank = (sorted, q) => sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];

export function targets(players) {
  const o = Object.values(players).filter(p => p.tier === 1).map(p => p.overall).sort((a, b) => a - b);
  return { median: rank(o, 0.5), bottom: rank(o, 0.25), p75: rank(o, 0.75), n: o.length };
}

/* integer parts that sum to total, each in [lo, hi], spread at random */
function spread(r, keys, total, lo, hi) {
  const out = Object.fromEntries(keys.map(k => [k, lo])); let left = total - lo * keys.length;
  while (left > 0) { const k = keys[Math.floor(r() * keys.length)]; if (out[k] < hi) { out[k]++; left--; } }
  return out;
}
export function choiceOf(i, r) {
  const kind = i % 2 ? 'pit' : 'bat', keys = CREATE.keys[kind];
  const points = spread(r, keys, CREATE.budget[kind], CREATE.floor, CREATE.cap[kind]);
  const c = kind === 'bat' ? { kind, pos: CREATE.positions[i % CREATE.positions.length], bats: 'R', build: 'normal', look: LOOK, points }
    : { kind, role: CREATE.roles[(i >> 1) % CREATE.roles.length], throws: 'R', build: 'normal', look: LOOK, points };
  if (i % EVEN_EVERY) c.train = spread(r, keys, SPLIT_TOTAL, 0, SPLIT_TOTAL);
  return c;
}

/* days until the overall first reaches each goal (Infinity = not within HORIZON) */
/* free = true: what-if without the potential stop (pot set to NO_STOP), to show how much the stop decides */
export const NO_STOP = 99;
export function daysTo(made, bonus, seed, goals, free = false) {
  const { player: p, ratings } = made, pit = !!p.role;
  const s = { pit, age0: p.age, day: 0, pot: free ? NO_STOP : ratings.pot, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in ratings ? ratings[k] : p.pitches[k]])) };
  const r = rng(seed), out = goals.map(() => Infinity);
  let ovr = overallOf(s);
  for (;;) {
    goals.forEach((g, j) => { if (out[j] === Infinity && ovr >= g) out[j] = s.day; });
    if (s.day >= HORIZON || out.every(d => d !== Infinity)) return out;
    if (trainDay(s, r, bonus) > 0 || declineFactor(ageOn(s)) > 0) ovr = overallOf(s);
  }
}

/* a created pitcher given the first n pitches of CREATE.pitches (each at his stuff rating) and his role's default split */
export const PITCH_COUNTS = [1, 3, 5];
export function withPitches(made, n) {
  const names = CREATE.pitches.slice(0, n), p = made.player;
  return { ...made, player: { ...p, pitches: Object.fromEntries(names.map(k => [k, made.ratings.stuff])), train: defaultSplit('pit', p.role, names) } };
}
/* days to goal and mean pitch points gained in the first season */
export function pitchRun(made, bonus, seed, goal) {
  const [days] = daysTo(made, bonus, seed, [goal]);
  const { player: p, ratings } = made, names = Object.keys(p.pitches);
  const s = { pit: true, age0: p.age, day: 0, pot: ratings.pot, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in ratings ? ratings[k] : p.pitches[k]])) }, r = rng(seed);
  while (s.day < DAYS_PER_SEASON) trainDay(s, r, bonus);
  return { days, gain: names.reduce((t, k) => t + s.abil[k] - p.pitches[k], 0) / names.length };
}

/* days until a created pitcher (his list as made) can throw the pitch name, learning it at pct percent of his
 * training (the rest of his split in its old ratio); Infinity = not within HORIZON */
export const LEARN_WIDE = 30;
export function learnDays(made, name, pct, bonus, seed) {
  const { player: p, ratings } = made;
  const s = { pit: true, age0: p.age, day: 0, pot: ratings.pot, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in ratings ? ratings[k] : p.pitches[k]])) };
  if (learnPitch(s, name, learnSplit(p.train, name, pct)).length) throw new Error(`learnPitch refused ${name}`);
  const r = rng(seed);
  while (!knownPitches(s).includes(name)) { if (s.day >= HORIZON) return Infinity; trainDay(s, r, bonus); }
  return s.day;
}

/* overall on the first day of each age in ages, and after `seasons` seasons; trains until both are past */
export const TABLE_AGES = [25, 30, 34, 38], LONG_SEASONS = 10, AGE_PLAYERS = 200;
export function ageRun(made, bonus, seed, ages = TABLE_AGES, seasons = LONG_SEASONS) {
  const { player: p, ratings } = made;
  const s = { pit: !!p.role, age0: p.age, day: 0, pot: ratings.pot, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in ratings ? ratings[k] : p.pitches[k]])) };
  const r = rng(seed), at = {}, end = Math.max(seasons, ages[ages.length - 1] - p.age) * DAYS_PER_SEASON;
  for (;;) {
    const age = ageOn(s);
    if (ages.includes(age) && !(age in at)) at[age] = overallOf(s);
    if (s.day === seasons * DAYS_PER_SEASON) at.long = overallOf(s);
    if (s.day >= end) return at;
    trainDay(s, r, bonus);
  }
}

/* NPC vs fan-agent growth (#923). EDGE_DAYS of training of one created player in three modes; gain = display points
 * gained on his trained abilities (split above the even share), and on all abilities (the overall's weights not applied). */
export const EDGE_DAYS = Math.round(DAYS_PER_SEASON / 3);   /* a third of a season (#1027; was 60 of 180): the first stretch of training: later the potential stop holds everybody to the same ceiling and hides the edge */
export const EDGE_ROOM = 15;            /* only players whose potential is at least this far above the overall (the potential stop hides the edge otherwise) */
export const FAN_EDGE_MIN = 1.5;        /* the active fan-agent's median gain on his trained abilities must be at least this many times the NPC's (named, first guess) */
export const EDGE_MODES = ['npc', 'hands-off', 'active'];
export function edgeRun(made, seed) {
  const { player: p, ratings } = made, keys = Object.keys(p.train), even = 100 / keys.length;
  const trained = keys.filter(k => p.train[k] > even), out = {};
  for (const mode of EDGE_MODES) {
    const abil0 = Object.fromEntries(keys.map(k => [k, k in ratings ? ratings[k] : p.pitches[k]]));
    const s = { pit: !!p.role, age0: p.age, day: 0, pot: ratings.pot, split: p.train, abil: { ...abil0 } };
    if (mode === 'npc') s.split = npcSplit(s);
    const r = rng(seed), bonus = mode === 'active' ? ACTIVE_BONUS : 0, o0 = overallOf(s);
    while (s.day < EDGE_DAYS) trainDay(s, r, bonus);
    out[mode] = { trained: trained.reduce((t, k) => t + s.abil[k] - abil0[k], 0), all: keys.reduce((t, k) => t + s.abil[k] - abil0[k], 0), ovr: overallOf(s) - o0 };
  }
  return { room: ratings.pot - ratings.ovr, n: trained.length, modes: out };
}
const median = v => { const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };
/* the median over the roomy players of each mode's gain and of the ratio fan / NPC (players whose NPC gain on the trained abilities is 0 are left out of the ratio) */
export function edgeTable(runs) {
  const roomy = runs.filter(x => x.room >= EDGE_ROOM && x.n > 0), tab = { players: roomy.length };
  for (const mode of EDGE_MODES) {
    tab[mode] = { trained: median(roomy.map(x => x.modes[mode].trained)), ovr: median(roomy.map(x => x.modes[mode].ovr)) };
    if (mode !== 'npc') tab[mode].ratio = median(roomy.filter(x => x.modes.npc.trained > 0).map(x => x.modes[mode].trained / x.modes.npc.trained));
  }
  return tab;
}

/* effort profiles (#1072): a bonus for day d (0-based); EFFORT_DAYS = 5 seasons, age 25 for a player created at 20 (#1070's table) */
export const EFFORT_DAYS = 5 * DAYS_PER_SEASON, CASUAL_DAYS = 3, WEEK = 7;
export const EFFORT_PROFILES = { 'hands-off': () => 0, [`casual ${CASUAL_DAYS}/${WEEK}`]: d => (d % WEEK < CASUAL_DAYS ? ACTIVE_BONUS : 0), daily: () => ACTIVE_BONUS };
export function effortRun(made, profile, seed, days = EFFORT_DAYS) {
  const { player: p, ratings } = made;
  const s = { pit: !!p.role, age0: p.age, day: 0, pot: ratings.pot, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in ratings ? ratings[k] : p.pitches[k]])) };
  const r = rng(seed);
  while (s.day < days) trainDay(s, r, profile(s.day));
  return { ovr: overallOf(s), lift: liftOf(s.effort), pot: ratings.pot };
}
/* 覺醒 rolls (#1092, option A of #1091): created players (POT_START, a secret rollSeed) train from creation to ROLL_LAST_AGE under the
 * three EFFORT_PROFILES with league/training.js (the product's own rolls); prints the potential after the last roll, the share with
 * >= 1 win, the share of stars (peak overall >= STAR_POT) and the peak overall (p10 / median / p90). rollSeed = a hash of the seed. */
export const STAR_POT = 90, ROLL_PLAYERS = 600;
export function rollRuns(profile, n = ROLL_PLAYERS) {
  const out = [], r = rng(SIM_SEED + 1092);
  for (let i = 0; i < n; i++) {
    const made = makePlayer((SIM_SEED * 100003 + i) >>> 0, choiceOf(i, r), (Math.imul(i + 1, 2654435761) ^ 1092) >>> 0), { player: p, ratings } = made;
    const s = { pit: !!p.role, age0: p.age, day: 0, pot: ratings.pot, wins: 0, rollSeed: p.rollSeed, split: p.train, abil: Object.fromEntries(Object.keys(p.train).map(k => [k, k in ratings ? ratings[k] : p.pitches[k]])) };
    const g = rng(SIM_SEED + i); let peak = 0;
    while (ageOn(s) < RETIRE_AGE) { trainDay(s, g, profile(s.day)); if (ageOn(s) <= 30) peak = Math.max(peak, overallOf(s)); }
    out.push({ pot: s.pot, wins: s.wins, peak });
  }
  return out;
}
export function rollTable(runs) {
  const q = key => [0.1, 0.5, 0.9].map(x => rank(runs.map(v => v[key]).sort((a, b) => a - b), x)), share = f => runs.filter(f).length / runs.length;
  return { stars: share(v => v.peak >= STAR_POT), won: share(v => v.wins >= 1), pot: q('pot'), peak: q('peak') };
}
/* the day-1 snapshot's batter 一軍 (what fans and callup.js see; #1070: p25 71, median 76) */
export function snapshotBatters() {
  const all = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../site/players.json'), 'utf8'));
  return targets(Object.fromEntries(Object.entries(all).filter(([, p]) => p.role === 'B')));
}
export function effortTable(runs, t) {
  const out = {};
  for (const [name, list] of Object.entries(runs)) {
    const o = list.map(x => x.ovr).sort((a, b) => a - b), share = th => o.filter(x => x >= th).length / o.length;
    out[name] = { q: [0.25, 0.5, 0.75].map(q => rank(o, q)), lift: rank(list.map(x => x.lift).sort((a, b) => a - b), 0.5), p25: share(t.bottom), median: share(t.median), star: share(RATING_TOP), n: o.length };
  }
  return out;
}

/* NPC vs 放養 vs 認真玩 per season (#1295 Acceptance). One created player (made with a rollSeed, as on the server) grown through the
 * product's paths; gain = overall at the end of season k minus his creation overall, k = 1..seasons. The NPC is the same player as a
 * league/site/players.json row (role, pos, age, abilities incl. pot), so age and potential are equal across the three modes. */
export const NPC_SEASONS = 3, NPC_PLAYERS = 300;
export const NPC_MODES = ['npc', 'hands-off', 'active'];
export const npcRowOf = ({ player: p, ratings }) => ({ role: p.role ? 'P' : 'B', pos: p.role || p.pos, age: p.age, overall: ratings.ovr,
  abilities: Object.fromEntries(Object.keys(ratings).filter(k => k !== 'ovr').map(k => [k, ratings[k]])) });
export function npcSeasonRun(made, seasons = NPC_SEASONS) {
  const { player: p, ratings } = made, days = seasons * DAYS_PER_SEASON, every = v => Object.fromEntries(Array.from({ length: days }, (_, d) => [d, v]));
  const active = { ...p, bonus: every(ACTIVE_BONUS), played: every(EFFORT_GAMES_FULL) }, out = Object.fromEntries(NPC_MODES.map(m => [m, []]));
  for (let k = 1; k <= seasons; k++) {
    const d = k * DAYS_PER_SEASON;
    out.npc.push(rosterGrowTo(p.id, npcRowOf(made), d).overall - ratings.ovr);
    out['hands-off'].push(viewOf(p, ratings, growTo(p, ratings, d)).ratings.ovr - ratings.ovr);
    out.active.push(viewOf(active, ratings, growTo(active, ratings, d)).ratings.ovr - ratings.ovr);
  }
  return out;
}
export function npcSeasonRuns(n = NPC_PLAYERS, seasons = NPC_SEASONS) {
  const out = [], r = rng(SIM_SEED + 1295);
  for (let i = 0; i < n; i++) out.push(npcSeasonRun(makePlayer((SIM_SEED * 100003 + i) >>> 0, choiceOf(i, r), (Math.imul(i + 1, 2654435761) ^ 1295) >>> 0), seasons));
  return out;
}
/* per mode, per season: overall gain p25 / median / p75 and the share with a gain > 0 */
export function npcSeasonTable(runs, seasons = NPC_SEASONS) {
  return Object.fromEntries(NPC_MODES.map(m => [m, Array.from({ length: seasons }, (_, k) => {
    const g = runs.map(x => x[m][k]).sort((a, b) => a - b);
    return { q: [0.25, 0.5, 0.75].map(q => rank(g, q)), grew: g.filter(x => x > 0).length / g.length, mean: g.reduce((t, x) => t + x, 0) / g.length };
  })]));
}

/* days until the first slot opens at pos on or after day `from`: the starters' retirement days from the real roster */
export const WAIT_SEASONS = 20;
export function slotDays(players, pos) {
  return starters(players).filter(p => slotPos(p) === pos).map(p => (RETIRE_AGE - p.age) * DAYS_PER_SEASON).sort((a, b) => a - b);
}
export const waitFrom = (days, from) => { const d = days.find(x => x >= from); return d === undefined ? Infinity : d - from; };

export function simulate() {
  const players = factoryPlayers();   /* factory 一軍 (the day-1 snapshot in site/players.json is 8 seasons older, #565) */
  const t = targets(players), goals = [t.median, t.bottom], r = rng(SIM_SEED), res = { hands: [[], []], active: [[], []], 'hands, no pot stop': [[], []], 'active, no pot stop': [[], []] };
  const start = [], pots = [], byPitches = Object.fromEntries(PITCH_COUNTS.flatMap(n => [[`${n} hands`, []], [`${n} active`, []]]));
  const ageTab = { hands: [], active: [] }, edge = [];
  const callup = { hands: { ready: [], wait: [] }, active: { ready: [], wait: [] } }, slotTab = {};
  const learn = Object.fromEntries([LEARN_SHARE, LEARN_WIDE].flatMap(n => [[`${n} % hands`, []], [`${n} % active`, []]]));
  const effort = Object.fromEntries(Object.keys(EFFORT_PROFILES).map(k => [k, []]));
  for (let i = 0; i < PLAYERS; i++) {
    const made = makePlayer((SIM_SEED * 100003 + i) >>> 0, choiceOf(i, r));
    start.push(made.ratings.ovr); pots.push(made.ratings.pot);
    for (const [mode, bonus, free] of [['hands', 0, false], ['active', ACTIVE_BONUS, false], ['hands, no pot stop', 0, true], ['active, no pot stop', ACTIVE_BONUS, true]])
      daysTo(made, bonus, i + 1, goals, free).forEach((d, j) => res[mode][j].push(d));
    const pos = slotPos(made.player), line = weakestAt(players, pos);
    slotTab[pos] ??= slotDays(players, pos);
    for (const [mode, bonus] of [['hands', 0], ['active', ACTIVE_BONUS]]) {
      const [d] = daysTo(made, bonus, i + 1, [line]);
      callup[mode].ready.push(d);
      if (d !== Infinity) callup[mode].wait.push(waitFrom(slotTab[pos], d));
    }
    if (made.player.role) for (const n of PITCH_COUNTS) for (const [mode, bonus] of [['hands', 0], ['active', ACTIVE_BONUS]])
      byPitches[`${n} ${mode}`].push(pitchRun(withPitches(made, n), bonus, i + 1, t.median));
    edge.push(edgeRun(made, i + 1));
    if (!made.player.role) for (const [k, f] of Object.entries(EFFORT_PROFILES)) effort[k].push(effortRun(made, f, i + 1));
    if (i < AGE_PLAYERS) for (const [mode, bonus] of [['hands', 0], ['active', ACTIVE_BONUS]]) ageTab[mode].push(ageRun(made, bonus, i + 1));
    if (made.player.role) for (const pct of [LEARN_SHARE, LEARN_WIDE]) for (const [mode, bonus] of [['hands', 0], ['active', ACTIVE_BONUS]])
      learn[`${pct} % ${mode}`].push(learnDays(withPitches(made, 1), CREATE.pitches[1], pct, bonus, i + 1));
  }
  return { t, res, byPitches, learn, ageTab, edge, effort, callup, slotTab, start: start.sort((a, b) => a - b), pots: pots.sort((a, b) => a - b) };
}

const fmt = d => (d === Infinity ? 'never' : String(d));
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { t, res, byPitches, learn, ageTab, edge, effort, callup, slotTab, start, pots } = simulate();
  console.log(`train_sim (#369): ${PLAYERS} created players (seed ${SIM_SEED}), horizon ${HORIZON} days (${SEASONS} seasons of ${DAYS_PER_SEASON}), active bonus ${ACTIVE_BONUS}/day`);
  console.log(`一軍 (${t.n} players in league/site/players.json): median overall ${t.median}, bottom quartile ${t.bottom}`);
  console.log(`一軍 p75 ${t.p75}; created at day 0: overall p25/median/p75 ${[0.25, 0.5, 0.75].map(q => rank(start, q)).join('/')}, potential (hidden) ${[0.25, 0.5, 0.75].map(q => rank(pots, q)).join('/')}`);
  const pct = x => `${(100 * x).toFixed(1)} %`, drawn = th => pots.filter(x => x >= th).length / pots.length;
  for (const [name, th] of [[`potential >= 一軍 median ${t.median}`, t.median], [`potential > 一軍 p75 ${t.p75}`, t.p75 + 1], [`potential >= star line ${RATING_TOP}`, RATING_TOP]])
    console.log(`  ${name.padEnd(30)}: exact ${pct(potShareAtLeast(th))}, drawn ${pct(drawn(th))}`);
  for (const [j, name] of [[0, `median ${t.median}`], [1, `bottom quartile ${t.bottom}`]]) for (const mode of Object.keys(res)) {
    const d = [...res[mode][j]].sort((a, b) => a - b), ok = d.filter(x => x !== Infinity), got = ok.length;
    const of = got ? `; of those reaching it p25/median/p75 ${[0.25, 0.5, 0.75].map(q => rank(ok, q)).join('/')}` : '';
    console.log(`  ${name.padEnd(18)} ${mode.replace('hands', 'hands-off').padEnd(23)}: reached ${String(got).padStart(4)}/${PLAYERS} (${(100 * got / PLAYERS).toFixed(1)} %), all players p25/median/p75 ${[0.25, 0.5, 0.75].map(q => fmt(rank(d, q))).join('/')}${of}`);
  }
  console.log(`pitchers by pitch count (#378 part 2: ${PITCH_COUNTS.join('/')} pitches, default split of the role), to the 一軍 median ${t.median}:`);
  for (const [k, list] of Object.entries(byPitches)) {
    const d = list.map(x => x.days).sort((a, b) => a - b), got = d.filter(x => x !== Infinity).length, gain = list.reduce((s, x) => s + x.gain, 0) / list.length;
    console.log(`  ${k.replace('hands', 'hands-off').padEnd(12)}: reached ${String(got).padStart(3)}/${list.length}, days p25/median/p75 ${[0.25, 0.5, 0.75].map(q => fmt(rank(d, q))).join('/')}; season-1 gain per pitch ${gain.toFixed(1)}`);
  }
  console.log(`learning a second pitch (#378 part 5: ${CREATE.pitches[1]} for the 1-pitch pitchers), days until he can throw it:`);
  for (const [k, list] of Object.entries(learn)) {
    const d = [...list].sort((a, b) => a - b), got = d.filter(x => x !== Infinity).length;
    console.log(`  ${k.replace('hands', 'hands-off').padEnd(14)}: learned ${String(got).padStart(3)}/${list.length}, days p25/median/p75 ${[0.25, 0.5, 0.75].map(q => fmt(rank(d, q))).join('/')}`);
  }
  console.log(`decline (#433): overall p25/median/p75 of the first ${AGE_PLAYERS} players (created at 20 to 24) by age, and after ${LONG_SEASONS} seasons:`);
  for (const [mode, list] of Object.entries(ageTab)) {
    const q = key => { const v = list.map(x => x[key]).sort((a, b) => a - b); return [0.25, 0.5, 0.75].map(x => rank(v, x)).join('/'); };
    console.log(`  ${mode.replace('hands', 'hands-off').padEnd(9)}: ${TABLE_AGES.map(a => `age ${a} ${q(a)}`).join(', ')}; ${LONG_SEASONS} seasons ${q('long')}`);
  }
  const et = edgeTable(edge);
  console.log(`edge (#923): ${EDGE_DAYS} days of training, ${et.players} of ${PLAYERS} players with potential >= overall + ${EDGE_ROOM}; median display points gained on the abilities he trained (split above the even share), median overall gained, ratio to the NPC (even split, no bonus = plain age curve); check needs active >= ${FAN_EDGE_MIN}x:`);
  for (const mode of EDGE_MODES) console.log(`  ${mode.padEnd(10)}: trained-ability gain ${et[mode].trained.toFixed(1)}, overall +${et[mode].ovr}${et[mode].ratio === undefined ? '' : `, x${et[mode].ratio.toFixed(2)} of the NPC`}`);
  const sb = snapshotBatters(), eff = effortTable(effort, sb);
  console.log(`effort (#1072): batters after ${EFFORT_DAYS} days; day-1 snapshot batter 一軍 (${sb.n}) p25 ${sb.bottom}, median ${sb.median}; overall p25/median/p75, median 汗水 lift, share >= p25 / median / star line ${RATING_TOP}:`);
  for (const [k, e] of Object.entries(eff)) console.log(`  ${k.padEnd(10)}: overall ${e.q.join('/')}, 汗水 +${e.lift}, >= ${sb.bottom} ${pct(e.p25)}, >= ${sb.median} ${pct(e.median)}, star ${pct(e.star)} (${e.n} batters)`);
  const nt = npcSeasonTable(npcSeasonRuns()), NPC_LABEL = { npc: 'NPC', 'hands-off': '放養 hands-off', active: '認真玩 active' };
  console.log(`NPC vs 放養 vs 認真玩 (#1295): ${NPC_PLAYERS} created players, same age and potential in each mode; overall gained by the end of season 1..${NPC_SEASONS} (${DAYS_PER_SEASON} days each), p25/median/p75 (mean), share that grew:`);
  for (const m of NPC_MODES) console.log(`  ${NPC_LABEL[m].padEnd(16)}: ${nt[m].map((x, k) => `S${k + 1} +${x.q.join('/')} (${x.mean.toFixed(1)}) ${pct(x.grew)}`).join(', ')}`);
  console.log(`覺醒 rolls (#1092): ${ROLL_PLAYERS} created players, POT_START ${POT_START}, to age ${ROLL_LAST_AGE}; stars = peak overall >= ${STAR_POT}, won = share with >= 1 roll won, then potential and peak overall p10/median/p90:`);
  for (const [k, f] of Object.entries(EFFORT_PROFILES)) { const x = rollTable(rollRuns(f)); console.log(`  ${k.padEnd(10)}: stars ${pct(x.stars)}, won >= 1 ${pct(x.won)}, potential ${x.pot.join('/')}, peak overall ${x.peak.join('/')}`); }
  console.log(`call-up (#500): ready = overall at the weakest 一軍 starter of his position; a slot opens only when a starter reaches age ${RETIRE_AGE}. Days of ${DAYS_PER_SEASON} per season, the real roster, nobody else in the queue:`);
  console.log(`  first slot opens at day: ${Object.entries(slotTab).map(([k, v]) => `${k} ${v[0] ?? 'never'}`).join(', ')}`);
  for (const [mode, c] of Object.entries(callup)) {
    const rd = [...c.ready].sort((a, b) => a - b), ok = rd.filter(x => x !== Infinity), w = [...c.wait].sort((a, b) => a - b), now = w.filter(x => x === 0).length;
    console.log(`  ${mode.replace('hands', 'hands-off').padEnd(9)}: ready ${ok.length}/${PLAYERS}, median days to ready ${fmt(rank(rd, 0.5))} (of those ready ${ok.length ? rank(ok, 0.5) : 'n/a'}); ready -> called up p25/median/p75 ${[0.25, 0.5, 0.75].map(q => fmt(rank(w, q))).join('/')} days (${now} of ${w.length} have a slot open the day they are ready)`);
  }
}
