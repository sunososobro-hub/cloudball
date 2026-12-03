/* Daily training of created players (#369). Pure: no DOM, network, clock or unseeded randomness; the caller gives
 * every seed. Display only in this ticket: nothing here changes ROSTERS or a game (rule 10); it is the model a later
 * season-1 ticket can run server-side, and the model league/tools/train_sim.mjs measures. Data format: CC0.
 *
 *   validateSplit(keys, split)   list of plain reasons; empty = fine. A split: { <ability key>: whole percent }, sum 100.
 *   evenSplit(keys)              an even split over those keys.
 *   defaultSplit(kind, role, pitches)  the split used when a fan leaves the sliders alone: by pitcher role (ROLE_SPLIT,
 *                                #378), even for batters and for a role without an entry. With a pitch list (#378 part 2)
 *                                each pitch takes PITCH_SHARE percent and the abilities share the rest in the same ratio.
 *   trainKeys(kind, pitches)     the keys a split must hold: the abilities, plus each pitch of a pitcher's list.
 *   ageFactor(age)               growth multiplier of that age (AGE_CURVE, straight lines between its points).
 *   trainDay(state, r, bonus)    one day: state { pit, age0, day, pot, split, abil: { key: display value } } grows
 *                                in place; r is the seeded RNG; bonus is the plain number a training mini-game
 *                                gave that day (0 = hands-off). Returns the display points gained that day.
 *   roomFactor(ovr, pot)         share of the day's gain left this close to the potential (1 far away, 0 at it).
 *   overallOf(state)             the overall a state reads as (league/ratings.js, whole display numbers).
 *   learnPitch(state, name, split)  start learning a pitch he does not throw (#378 part 5): list of plain reasons, empty =
 *                                done (the pitch enters abil at 0 and the split; split left out = learnSplit).
 *   learnSplit(split, name, pct) the split after adding that pitch: pct (default LEARN_SHARE) percent on it, the rest in
 *                                the old ratio.
 *   knownPitches(state)          the pitches he throws: those at LEARN_AT or above (the caller copies them to the player).
 *   npcSplit(state)              the even split an NPC / 系統 player trains with (#923): no targeted split, bonus 0.
 *   declineFactor(age)           decline multiplier of that age (DECLINE_CURVE, straight lines between its points, #433).
 *   declineDay(age, key)         display points that ability loses in one day at that age, before DECLINE_FLOOR.
 *   reshape(state, key, step)    (#1231) at or near the cap: add step display points to ability key and take the weight-matched
 *                                amount from his lowest-split other ability, so the overall reads the same; returns the points
 *                                added to key (0 = skipped). A capped key, an exhausted RESHAPE_SEASON_MAX, a donor at DECLINE_FLOOR
 *                                or a move the overall would feel is skipped.
 *
 * The model, in display points (the 1 to 100 scale of league/ratings.js):
 *   gain of the day = min(DAILY_CAP, BASE_GAIN * ageFactor(age) * jitter + bonus), jitter uniform in 1 +- JITTER;
 *   potential caps the OVERALL, not each ability (#374): the gain is multiplied by roomFactor, which falls in a straight
 *   line over the last POT_SLOW_BAND overall points below the potential, so growth slows near the ceiling and stops at
 *   it; a day that would lift the overall past the potential gains nothing (checked per DAY_STEPS step). Each ability takes its split share of the
 *   gain (the split decides which abilities grow) up to ABIL_MAX, the top of the display scale; the share it cannot use
 *   is lost (the fan chose the split).
 *   Decline (#433): after the peak every ability loses DECLINE_PER_SEASON * declineFactor(age) * DECLINE_RATE[key] display
 *   points a season (spread evenly over the days, no jitter, no RNG draw), never below DECLINE_FLOOR; it is applied after
 *   the day's growth whatever the split or the bonus (hands-off and active lose the same), so a 0 % ability declines too.
 *   A pitch still being learned (below LEARN_AT) does not decline.
 *   Pitches (#378 part 2): a pitcher's own pitches are split keys too, each a display rating that grows like an ability
 *   but does not count in the overall (league/ratings.js knows stuff, ctrl, arm only), so every percent on a pitch is a
 *   percent the overall does not get: more pitches, slower to the 一軍 (train_sim prints it for 1, 3 and 5 pitches).
 *   Learning (#378 part 5): a new pitch starts at 0 and takes its split share LEARN_SPEED times over until it reaches
 *   LEARN_AT (the creation floor); below that he cannot throw it. Learning costs the same split percents as any pitch;
 *   it does not count in the overall, so neither roomFactor nor the potential stop slows it.
 *   Age: one season is one year (DAYS_PER_SEASON days of training), so age = age at creation + whole seasons passed. */
import { ratingsOf, BAT_WEIGHTS, PIT_WEIGHTS } from './ratings.js';
import { PITCH_TYPES } from '../engine/constants.js';
import { mulberry32 } from '../engine/rng.js';

export const SPLIT_TOTAL = 100;
/* training days in one season (= one year of age). Owner 2026-11-29 (#1027): one season = one year = about 14 days
 * (#165 season 0 is 14 days; a career of about 15 seasons is about 7 months). Was 180: the per-day amounts below are
 * written per season and divided by it, so a season gives the same growth as before, only in 14 days. */
export const DAYS_PER_SEASON = 14;
/* display points a 20-year-old gains in one season over all his abilities, before jitter. Starting value, not tuned
 * (#369: 0.5 a day over 180 days): about 18 per batting ability, the step from a created 61 to a factory star. */
export const SEASON_GAIN = 90;
export const BASE_GAIN = SEASON_GAIN / DAYS_PER_SEASON;   /* the same, per day */
export const JITTER = 0.5;              /* a day gives between 50 % and 150 % of the base */
export const CAP_OVER_BASE = 3;         /* the most a player can gain in one day, mini-game bonus included, in BASE_GAIN days (#369: 1.5 at 0.5) */
export const DAILY_CAP = CAP_OVER_BASE * BASE_GAIN;
export const ACTIVE_BONUS = BASE_GAIN;  /* train_sim's active fan: a full-tier mini-game (#332) every day, as a plain number (#369: 0.5 at 0.5) */
/* growth steps in one day (#1027): the 180-day model of #369 over a 14-day season, 180 / 14 rounded, so roomFactor and the
 * potential stop act on steps of the old one-day size */
export const DAY_STEPS = 13;
/* effort lifts the cap of the overall (#1072, option B of #1070). Per day effort += min(1, bonus / ACTIVE_BONUS), or n / EFFORT_GAMES_FULL when games are recorded (#1203); the lift is
 * LIFT_MAX * min(1, effort / LIFT_DAYS); up to LIFT_KNEE it counts in full, above it half. Effort is never lost. */
export const LIFT_MAX = 10;
export const LIFT_DAYS = 56;
export const LIFT_KNEE = 85;
export const liftRaw = effort => LIFT_MAX * Math.min(1, Math.max(0, effort || 0) / LIFT_DAYS);
export const liftOf = effort => Math.round(liftRaw(effort));   /* whole points for display: 汗水 +6 / 10 */
export const capOf = (pot, effort) => {
  const lift = liftRaw(effort), full = Math.min(lift, Math.max(0, LIFT_KNEE - pot));
  return Math.min(ABIL_MAX, pot + full + (lift - full) / 2);
};
/* #1092 (option A of #1091, owner 2026-11-30): everybody who is created starts at the same potential POT_START, hidden; the luck
 * is in the 覺醒 rolls. Each time `effort` crosses a multiple of ROLL_EVERY, while age < ROLL_LAST_AGE, a roll with chance ROLL_P
 * wins +1..ROLL_STEP_MAX (uniform) potential, or with chance JACKPOT_SHARE of the wins +JACKPOT_STEP instead; potential caps at ABIL_MAX.
 * Roll k is seeded from the player's secret `rollSeed` (stored on his row, never public, not agents.seed) plus k, never from the
 * calendar day (the code is public). NPC / factory / 系統 players have no rollSeed: no rolls, their drawn potential stays. */
export const POT_START = 66;
export const ROLL_EVERY = 14;
export const ROLL_LAST_AGE = 30;
/* #1093 part 3: the most 覺醒 rolls a player of this age can still get at daily pace: one per season (ROLL_EVERY effort days = one
 * DAYS_PER_SEASON season when he trains every day) until ROLL_LAST_AGE; 0 from that age on, null without an age */
export const rollsLeft = age => Number.isFinite(age) ? Math.max(0, ROLL_LAST_AGE - Math.floor(age)) : null;
export const ROLL_P = 0.30;
export const ROLL_STEP_MAX = 4;
export const JACKPOT_SHARE = 0.06;
export const JACKPOT_STEP = 19;
const rollHash = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
/* the potential after roll number k (1, 2, ...) of this secret: { pot, won } (won 0 = lost, else the points added) */
export function rollK(rollSeed, k, pot) {
  const r = mulberry32(rollHash(`${rollSeed}#roll${k}`)), win = r() < ROLL_P, jack = r() < JACKPOT_SHARE, step = 1 + Math.floor(r() * ROLL_STEP_MAX);
  if (!win) return { pot, won: 0 };
  const add = jack ? JACKPOT_STEP : step, next = Math.min(ABIL_MAX, pot + add);
  return { pot: next, won: next - pot, jack };
}
/* #1093 part 2: the ability a win is NAMED after (a label only, no per-ability model): one key of the split, picked with odds equal to the split
 * percentages, from its own stream of the secret so roll k itself (rollK) keeps its draws. Same secret + k + split = same name. */
export function rollName(rollSeed, k, split) {
  const keys = Object.keys(split), total = keys.reduce((a, c) => a + split[c], 0);
  if (!keys.length || total <= 0) return null;
  let x = mulberry32(rollHash(`${rollSeed}#name${k}`))() * total;
  for (const c of keys) { if (x < split[c]) return c; x -= split[c]; }
  return keys[keys.length - 1];
}
export const POT_SLOW_BAND = 5;         /* overall points below the potential where growth slows down to zero */
export const ABIL_MAX = 99;             /* an ability stops at the top of the display scale (league/ratings.js knee rounds to 99) */
/* [age, multiplier]: young players grow fastest, nobody grows from 34 */
export const AGE_CURVE = [[20, 1], [23, 1], [27, 0.6], [30, 0.3], [34, 0]];
/* decline after the peak (#433). First guesses, not tuned: [age, multiplier of DECLINE_PER_SEASON], straight lines
 * between the points; nothing is lost up to 30, a little from 31, the full rate at 34, double at 38 and after. */
export const DECLINE_CURVE = [[30, 0], [31, 0.25], [34, 1], [38, 2]];
export const DECLINE_PER_SEASON = 3;    /* display points a season an ability with rate 1 loses at multiplier 1 */
export const DECLINE_FLOOR = 40;        /* decline never takes an ability below this (the creation floor, CREATE.floor) */
/* per-ability rate of the decline: legs, stuff and arm go first, the eye and control last; a key not listed
 * (con, pow) is 1; a pitch declines like stuff */
export const DECLINE_RATE = { spd: 1.5, stuff: 1.4, arm: 1.3, eye: 0.6, ctrl: 0.6 };
export const KEYS = { bat: Object.keys(BAT_WEIGHTS), pit: Object.keys(PIT_WEIGHTS) };

const isWhole = x => Number.isInteger(x);
export function validateSplit(keys, split) {
  if (!split || typeof split !== 'object' || Array.isArray(split)) return ['split must be an object of percents'];
  const out = [], have = Object.keys(split);
  if (have.length !== keys.length || !keys.every(k => k in split)) return [`split must hold exactly ${keys.join(', ')}`];
  for (const k of keys) if (!isWhole(split[k]) || split[k] < 0 || split[k] > SPLIT_TOTAL) out.push(`split.${k} must be a whole number from 0 to ${SPLIT_TOTAL}`);
  const sum = keys.reduce((s, k) => s + split[k], 0);
  if (!out.length && sum !== SPLIT_TOTAL) out.push(`split adds up to ${sum}, it must be ${SPLIT_TOTAL}`);
  return out;
}
/* default emphasis by pitcher role (#378). First guess, not tuned: there is no stamina ability yet, so a starter
 * leans on control (fewer pitches per out, deeper starts) and short relievers on stuff; MR stays even. Each sums to
 * SPLIT_TOTAL over KEYS.pit. */
export const ROLE_SPLIT = {
  SP: { stuff: 30, ctrl: 45, arm: 25 },
  RP: { stuff: 50, ctrl: 35, arm: 15 },
  CL: { stuff: 60, ctrl: 30, arm: 10 },
};
/* default percent of the daily training on each pitch of the list (#378 part 2). First guess, not tuned: 8 keeps a
 * five-pitch pitcher at 60 % on his abilities. */
export const PITCH_SHARE = 8;
/* learning a new pitch (#378 part 5). First guesses, not tuned: LEARN_AT is the creation floor (league/freeagents.js
 * CREATE.floor), the weakest pitch a created pitcher can throw; LEARN_SPEED 4 at LEARN_SHARE 15 % is about three quarters
 * of a season for a 20-year-old hands-off (it scales with BASE_GAIN), a fan who puts more on it learns sooner (train_sim prints both). */
export const PITCH_NAMES = PITCH_TYPES.map(t => t[0]);
export const LEARN_AT = 40;
export const LEARN_SPEED = 4;
export const LEARN_SHARE = 15;
/* #1165 part 3: a thrown pitch (LEARN_AT or above) also gains PITCH_FOLLOW times what his stuff gains in the same step, on top
 * of its own split share. A pitch is a display rating of his stuff (league/pitch_factor.js: factor = pitch / stuff), so
 * without it a season of stuff training left every pitch behind (extras 43-44 vs stuff 68-75) and pitchF < 1 took back part
 * of the stuff gain, even from a one-pitch pitcher. 1 = the gap to his stuff only closes by the pitch's own share
 * (data: league/tools/pitch_mix_sim.mjs in the PR). A pitch being learned does not follow; nothing follows a decline. */
export const PITCH_FOLLOW = 1;
/* #1165 part 4: a thrown pitch still below his stuff gains PITCH_CATCHUP times the stuff gain more in that step, never past
 * his stuff (the catch-up stops at it). Without it the extras of a created three-pitch pitcher (CREATE.extraPitchDrop under
 * stuff) only closed the gap by their own share and sat ~17 under stuff after a season, so the trained three-pitch build
 * never beat the one-pitch build (data: league/tools/pitch_mix_sim.mjs 4000 in the PR). */
export const PITCH_CATCHUP = 1;
const isPitch = k => PITCH_NAMES.includes(k);
export const knownPitches = s => PITCH_NAMES.filter(n => n in s.abil && s.abil[n] >= LEARN_AT);
export const trainKeys = (kind, pitches) => [...KEYS[kind], ...(kind === 'pit' && pitches ? pitches : [])];
/* whole percents in the ratio of w summing to total, largest remainder (ties: key order) */
function scaleTo(w, total) {
  const keys = Object.keys(w), sum = keys.reduce((t, k) => t + w[k], 0) || 1, out = {};
  const exact = keys.map(k => w[k] * total / sum);
  keys.forEach((k, i) => { out[k] = Math.floor(exact[i]); });
  let left = total - keys.reduce((t, k) => t + out[k], 0);
  for (const i of keys.map((k, i) => i).sort((a, b) => (exact[b] - Math.floor(exact[b])) - (exact[a] - Math.floor(exact[a])) || a - b)) { if (left <= 0) break; out[keys[i]]++; left--; }
  return out;
}
export const evenSplit = keys => Object.fromEntries(keys.map((k, i) => [k, Math.floor(SPLIT_TOTAL / keys.length) + (i < SPLIT_TOTAL % keys.length ? 1 : 0)]));

/* an NPC / 系統工會 player's split (#923): even over his keys, never targeted; with bonus 0 he grows by the plain age
 * curve only (ageFactor, declineFactor, roomFactor), while a fan-agent player keeps his own split and the mini-game bonus. */
export const npcSplit = s => evenSplit(Object.keys(s.split));

export function defaultSplit(kind, role, pitches) {
  const base = kind === 'pit' && ROLE_SPLIT[role] ? { ...ROLE_SPLIT[role] } : evenSplit(KEYS[kind]);
  if (kind !== 'pit' || !pitches || !pitches.length) return base;
  return { ...scaleTo(base, SPLIT_TOTAL - PITCH_SHARE * pitches.length), ...Object.fromEntries(pitches.map(n => [n, PITCH_SHARE])) };
}

export function learnSplit(split, name, pct = LEARN_SHARE) {
  return { ...scaleTo(split, SPLIT_TOTAL - pct), [name]: pct };
}
export function learnPitch(s, name, split) {
  if (!s.pit) return ['only a pitcher learns pitches'];
  if (!isPitch(name)) return [`pitch ${name} must be one of ${PITCH_NAMES.join(', ')}`];
  if (name in s.abil) return [`he already has ${name}`];
  const next = split || learnSplit(s.split, name), why = validateSplit([...Object.keys(s.split), name], next);
  if (why.length) return why;
  s.abil[name] = 0; s.split = { ...next };
  return [];
}

export function ageFactor(age) {
  const c = AGE_CURVE;
  if (age <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (age <= c[i][0]) { const [a0, f0] = c[i - 1], [a1, f1] = c[i]; return f0 + (f1 - f0) * (age - a0) / (a1 - a0); }
  return c[c.length - 1][1];
}
export function declineFactor(age) {
  const c = DECLINE_CURVE;
  if (age <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (age <= c[i][0]) { const [a0, f0] = c[i - 1], [a1, f1] = c[i]; return f0 + (f1 - f0) * (age - a0) / (a1 - a0); }
  return c[c.length - 1][1];
}
export const declineRate = k => (isPitch(k) ? DECLINE_RATE.stuff : DECLINE_RATE[k] ?? 1);
/* display points ability k loses in one day at that age (before the floor) */
export const declineDay = (age, k) => DECLINE_PER_SEASON * declineFactor(age) * declineRate(k) / DAYS_PER_SEASON;
export const ageOn = s => s.age0 + Math.floor(s.day / DAYS_PER_SEASON);

export const roomFactor = (ovr, pot) => Math.min(1, Math.max(0, (pot - ovr) / POT_SLOW_BAND));

/* #1203: `effort` (0..1) is the day's 汗水 share, counted from the games played (n / EFFORT_GAMES_FULL, league/growth.js `effortOn`). Left out it is
 * derived from the bonus as before, so a flat bonus gives the same bytes; a bonus that varies with a pick's hits can no longer cost 汗水 or 覺醒 rolls. */
/* #1307 part 1: `rollOk` false = the day is off a team (自由市場, league/team_perks.js): a 覺醒 crossing still advances roll k (the secret
 * sequence is unchanged) but makes no draw; it is counted in `s.skipped`, never banked. Left out = true (every old caller, same bytes). */
export function trainDay(s, r, bonus = 0, effort, rollOk = true) {
  const jitter = r(), age = ageOn(s);
  s.day++;
  const e0 = s.effort || 0;
  s.effort = e0 + (effort === undefined ? Math.min(1, Math.max(0, bonus) / ACTIVE_BONUS) : Math.min(1, Math.max(0, effort)));   /* #1072: NPC / 系統 players have bonus 0 and gain no effort */
  if (s.rollSeed !== undefined && s.rollSeed !== null && age < ROLL_LAST_AGE) {   /* #1092: 覺醒 rolls, one per ROLL_EVERY effort days */
    for (let k = Math.floor(e0 / ROLL_EVERY) + 1; k <= Math.floor(s.effort / ROLL_EVERY); k++) {
      if (!rollOk) { s.skipped = (s.skipped || 0) + 1; continue; }
      const x = rollK(s.rollSeed, k, s.pot);
      if (x.won) { s.pot = x.pot; s.wins = (s.wins || 0) + 1; (s.rolls = s.rolls || []).push({ k, won: x.won, jack: x.jack, name: rollName(s.rollSeed, k, s.split) }); }   /* #1093: the history the 覺醒 reveal reads */
    }
  }
  const g = Math.min(DAILY_CAP, BASE_GAIN * ageFactor(age) * (1 - JITTER + 2 * JITTER * jitter) + bonus) / DAY_STEPS;
  /* the day's gain goes in DAY_STEPS equal steps (#1027), each with its own roomFactor and potential stop, so the
   * potential slows and stops growth as finely as the one-step days of the 180-day model (#369); one RNG draw a day */
  let used = 0;
  const cap = capOf(s.pot, s.effort);
  for (let step = 0; step < DAY_STEPS; step++) {
    const room = roomFactor(overallOf(s), cap);
    /* a pitch still being learned does not count in the overall, so the potential never holds it back */
    const grow = keep => {
      const next = {};
      let got = 0;
      for (const [k, pct] of Object.entries(s.split)) {
        const v = s.abil[k], learning = isPitch(k) && v < LEARN_AT;
        if (!keep(learning)) continue;
        const add = Math.max(0, Math.min(g * (learning ? LEARN_SPEED : room) * pct / SPLIT_TOTAL, ABIL_MAX - v));
        next[k] = v + add; got += add;
      }
      /* #1165 part 3: thrown pitches follow the stuff gain of this step (not counted in `used`: it is no split share) */
      const sg = 'stuff' in next ? next.stuff - s.abil.stuff : 0;
      if (sg > 0) for (const k of Object.keys(next)) if (isPitch(k) && s.abil[k] >= LEARN_AT) {
        const up = next[k] + PITCH_FOLLOW * sg;
        next[k] = Math.min(ABIL_MAX, up < next.stuff ? Math.min(next.stuff, up + PITCH_CATCHUP * sg) : up);
      }
      return { next, got };
    };
    let part = grow(() => true);
    if (overallOf({ ...s, abil: { ...s.abil, ...part.next } }) > cap) part = grow(learning => learning);
    Object.assign(s.abil, part.next); used += part.got;
  }
  const f = declineFactor(age);
  if (f > 0) for (const k of Object.keys(s.abil)) {
    const v = s.abil[k];
    if ((isPitch(k) && v < LEARN_AT) || v <= DECLINE_FLOOR) continue;
    s.abil[k] = Math.max(DECLINE_FLOOR, v - declineDay(age, k));
  }
  return used;
}

/* #1231 (N3 of #1210): the reshape a verified member hit pays once he is at his cap, where more points on an ability would be
 * erased. RESHAPE_STEP is the caller's usual step (0.5 display points per hit); RESHAPE_SEASON_MAX is the most one ability can gain
 * from reshapes in one season (a season = DAYS_PER_SEASON days of `s.day`). No RNG, no clock: the same state gives the same move. */
export const RESHAPE_STEP = 0.5;
export const RESHAPE_SEASON_MAX = 3;
const RESHAPE_TRIES = 40;   /* donor amounts tried around the weight-matched one when whole-number rounding of the display moves the overall */
export function reshape(s, key, step = RESHAPE_STEP) {
  const W = s.pit ? PIT_WEIGHTS : BAT_WEIGHTS;
  if (!(key in W) || !(step > 0) || !(key in s.abil) || s.abil[key] >= ABIL_MAX) return 0;
  const season = Math.floor(s.day / DAYS_PER_SEASON);
  const used = s.reshaped && s.reshaped.season === season ? (s.reshaped[key] || 0) : 0;
  const add = Math.min(step, ABIL_MAX - s.abil[key], RESHAPE_SEASON_MAX - used);
  if (!(add > 0)) return 0;
  /* donor: the lowest split among his other overall abilities, key order breaks ties; one that cannot give is passed over */
  const donors = Object.keys(W).filter(k => k !== key && k in s.abil && s.abil[k] > DECLINE_FLOOR)
    .sort((a, b) => (s.split[a] ?? 0) - (s.split[b] ?? 0) || Object.keys(W).indexOf(a) - Object.keys(W).indexOf(b));
  const before = overallOf(s);
  for (const d of donors) {
    const nominal = add * W[key] / W[d];   /* Δfrom · w_from = Δto · w_to */
    for (let i = 0; i <= RESHAPE_TRIES; i++) {
      /* nominal first, then a little under / over it (0.05 steps, alternating): the displayed overall reads whole ability numbers */
      const take = nominal + (i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.05);
      if (take <= 0 || s.abil[d] - take < DECLINE_FLOOR) continue;
      const a0 = s.abil[key], d0 = s.abil[d];
      s.abil[key] = a0 + add; s.abil[d] = d0 - take;
      if (overallOf(s) === before) {
        if (!s.reshaped || s.reshaped.season !== season) s.reshaped = { season };
        s.reshaped[key] = used + add;
        return add;
      }
      s.abil[key] = a0; s.abil[d] = d0;
    }
  }
  return 0;
}

export function overallOf(s) {
  const p = s.pit ? { role: 'SP' } : {};
  for (const k of KEYS[s.pit ? 'pit' : 'bat']) p[k] = ratingsOf.raw(s.pit, k, Math.round(s.abil[k]));
  p.pot = ratingsOf.raw(s.pit, 'pot', s.pot);
  return ratingsOf(p).ovr;
}
