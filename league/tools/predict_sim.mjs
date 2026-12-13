/* 預測 payout table and growth spread (#1204, T2 of #1200). Hand-run, deterministic, prints only:
 *
 *   node league/tools/predict_sim.mjs [--players N]
 *
 * 1. Payout table: per offered p, the naive pay PRED_POOL / (PRED_GAMES p), the cap-corrected pay (league/predict.js pay),
 *    the odds shown to fans, the exact mean day (must be 1 = today's full ACTIVE_BONUS), the share of floor-only days
 *    ((1 - p)^3) and of floor-only weeks ((1 - p)^21).
 * 2. Spread: overall gained after 7 / 30 / 90 days (p10 / p50 / p90) for created batters (1B) and pitchers (SP), PLAYERS each,
 *    age AGE_FIXED, with the product's own lazy growth (league/growth.js growTo, rollSeed set so 覺醒 rolls run) and these fans:
 *    today (flat ACTIVE_BONUS), favourite (every pick p FAV_P), long shot (LONG_P), mixed (each pick drawn from MIX_P),
 *    hands-off (0). Hits are drawn from a seeded RNG (sim only) per player, day and game; the bonus of a day is dayBonus.
 *    Also the mean day (ACTIVE_BONUS units) actually paid and the share of floor-only weeks (7 days in a row, 0 hits).
 *    Trainer note: until #1203 (T1) lands, trainDay still sets effort from the bonus (min(1, bonus / ACTIVE_BONUS)), so a
 *    floor-only day gives 0.6 effort and a lucky day is clipped at 1; this table measures dev as it is.
 * 3. Rungs (#1230 T2b, design #1210 pass 2): the ceiling (potential + sure lift) at age ROLL_LAST_AGE of RUNG_CAREERS members created
 *    at 20..24, daily (3 counted games a day) and casual (3 days in 7), for each team rung: none (系統), one real role (領隊 only,
 *    總教練 only), both real. Ceiling model of the #1098 verdict (RUNG_* constants below; training.js still runs the pre-#1104 roll):
 *    RUNG_POT_START + RUNG_SURE_LIFT * min(1, effort days / LIFT_DAYS) + small 覺醒 (participation roll every ROLL_EVERY effort days,
 *    RUNG_ROLL_P, pity on the RUNG_SMALL_PITY-th roll, plus the 領隊 team draws; at most RUNG_SMALL_CAP) + RUNG_JACK_STEP per 大覺醒
 *    (own hits at jackChance(p), 總教練 team draws), capped at ABIL_MAX. Team draws come from payouts() and land only on days the member
 *    played; role holders pick PRED_GAMES a day at MIX_P. Star = ceiling >= RUNG_STAR. A daily member reaches his ceiling (#1210), so
 *    the ceiling stands for his peak overall; the growth path is not simulated here.
 *    Fails (exit 1, rungChecks) when daily star share at rung none, by pick style, leaves RUNG_STAR_FAIR +- RUNG_STAR_TOL, when a
 *    both-real gap leaves TEAM_STAR_GAP_MAX / TEAM_PEAK_GAP_MAX, when a rung's mean falls below the rung under it, or when the
 *    #1098 tiers move (hands-off = RUNG_POT_START on every rung, nobody above ABIL_MAX, casual mean under daily). */
import { CREATE, makePlayer } from '../freeagents.js';
import { growTo, viewOf } from '../growth.js';
import { mulberry32 } from '../../engine/rng.js';
import { choiceOfKind } from './pot_spread.mjs';
import { PRED_GAMES, PRED_POOL, PRED_FLOOR, PRED_P_MIN, PRED_P_MAX, pay, expectedDay, oddsOf, dayBonus } from '../predict.js';
import { ACTIVE_BONUS, ROLL_EVERY, ROLL_LAST_AGE, LIFT_DAYS, ABIL_MAX, DAYS_PER_SEASON } from '../training.js';
import { jackChance, payouts, JK_PER_GAME, TEAM_STAR_GAP_MAX, TEAM_PEAK_GAP_MAX, LEAD_ROLE } from '../predict.js';

export const SIM_SEED = 1204, AGE_FIXED = 21, DAYS_AT = [7, 30, 90], PLAYERS = 400;
export const TABLE_P = [0.2, 0.35, 0.5, 0.65, 0.8];
export const FAV_P = 0.65, LONG_P = 0.2, MIX_P = [0.2, 0.35, 0.5, 0.65];
const WEEK = 7;
const rank = (s, q) => s[Math.max(0, Math.ceil(q * s.length) - 1)];

export function payoutTable(ps = TABLE_P) {
  return ps.map(p => ({ p, naive: PRED_POOL / (PRED_GAMES * p), pay: pay(p), odds: oddsOf(pay(p)), mean: expectedDay(p),
    floorDay: (1 - p) ** PRED_GAMES, floorWeek: (1 - p) ** (PRED_GAMES * WEEK) }));
}

/* one fan's day bonuses over `days` days: { bonus: { day: n }, paid: [day shares], floorWeeks, weeks } */
export function fanDays(fan, seed, days) {
  const r = mulberry32(seed >>> 0), bonus = {}, shares = [];
  for (let d = 0; d < days; d++) {
    if (fan === 'today') { bonus[d] = ACTIVE_BONUS; shares.push(1); continue; }
    if (fan === 'hands') { shares.push(0); continue; }
    const picks = [], hits = [];
    for (let g = 0; g < PRED_GAMES; g++) {
      const p = fan === 'fav' ? FAV_P : fan === 'long' ? LONG_P : MIX_P[Math.floor(r() * MIX_P.length)];
      picks.push({ p, pay: pay(p) }); hits.push(r() < p);
    }
    bonus[d] = dayBonus(picks, hits); shares.push(bonus[d] / ACTIVE_BONUS);
  }
  let floorWeeks = 0, weeks = 0;
  if (fan !== 'today' && fan !== 'hands') for (let w = 0; w + WEEK <= days; w += WEEK, weeks++) if (shares.slice(w, w + WEEK).every(s => s <= PRED_FLOOR + 1e-9)) floorWeeks++;
  return { bonus, shares, floorWeeks, weeks };
}

export const FANS = ['today', 'fav', 'long', 'mixed', 'hands'];
export function spread(players = PLAYERS) {
  const out = {}, days = DAYS_AT[DAYS_AT.length - 1];
  for (const kind of CREATE.kinds) {
    const c = choiceOfKind(kind);
    out[kind] = {};
    for (const fan of FANS) {
      const gained = DAYS_AT.map(() => []);
      let paid = 0, n = 0, floorWeeks = 0, weeks = 0;
      for (let i = 0; i < players; i++) {
        const seed = (SIM_SEED * 100003 + i * 2 + (kind === 'pit')) >>> 0;
        const made = makePlayer(seed, c, seed ^ 0x9e3779b9);
        const f = fanDays(fan, seed * 31 + 7, days);
        const p = { ...made.player, age: AGE_FIXED, bonus: f.bonus };
        const start = viewOf(p, made.ratings, growTo(p, made.ratings, 0)).ratings.ovr;
        DAYS_AT.forEach((d, j) => gained[j].push(viewOf(p, made.ratings, growTo(p, made.ratings, d)).ratings.ovr - start));
        paid += f.shares.reduce((a, b) => a + b, 0); n += f.shares.length; floorWeeks += f.floorWeeks; weeks += f.weeks;
      }
      out[kind][fan] = { at: gained.map(l => { const s = [...l].sort((a, b) => a - b); return { p10: rank(s, 0.1), p50: rank(s, 0.5), p90: rank(s, 0.9) }; }),
        meanDay: paid / n, floorWeeks: weeks ? floorWeeks / weeks : null };
    }
  }
  return out;
}

/* #1098 verdict ceiling (Opus passes on #1210; training.js moves to them in #1104) */
export const RUNG_POT_START = 80, RUNG_SURE_LIFT = 5, RUNG_ROLL_P = 0.30, RUNG_SMALL_CAP = 4, RUNG_SMALL_PITY = 3, RUNG_JACK_STEP = 8;
export const RUNG_STAR = 90, RUNG_CAREERS = 6000, RUNG_STYLE_CAREERS = 20000, RUNG_SEED = 1230, RUNG_AGES = [20, 21, 22, 23, 24];
export const RUNG_STAR_FAIR = 0.166, RUNG_STAR_TOL = 0.005;   /* #1210: daily stars 16.6 +- 0.5 pt by every pick style (fair 1/p) */
export const COACH_ROLE = '總教練';
export const RUNGS = { none: [], [`real ${LEAD_ROLE} only`]: [LEAD_ROLE], [`real ${COACH_ROLE} only`]: [COACH_ROLE], 'both real': [LEAD_ROLE, COACH_ROLE] };
export const PLAY = { daily: () => true, casual: d => d % WEEK < 3, 'hands-off': () => false };
export const STYLES = { fav: () => FAV_P, long: () => LONG_P, mixed: r => MIX_P[Math.floor(r() * MIX_P.length)] };

/* one member career: ceiling at ROLL_LAST_AGE. held = real roles on his team (each held by another person), style = his own picks */
export function career(i, play, held, style = STYLES.mixed) {
  const age0 = RUNG_AGES[i % RUNG_AGES.length], days = (ROLL_LAST_AGE - age0) * DAYS_PER_SEASON;
  const own = mulberry32((RUNG_SEED * 7919 + i) >>> 0), team = mulberry32((RUNG_SEED * 104729 + i * 3 + 1) >>> 0);
  let effort = 0, small = 0, miss = 0, jack = 0;
  for (let d = 0; d < days; d++) {
    if (!play(d)) continue;
    effort++;
    for (let g = 0; g < PRED_GAMES; g++) { const p = style(own); if (own() < p && own() < jackChance(p)) jack++; }
    if (effort % ROLL_EVERY === 0) {
      if (own() < RUNG_ROLL_P || miss + 1 >= RUNG_SMALL_PITY) { miss = 0; if (small < RUNG_SMALL_CAP) small++; } else miss++;
    }
    for (const role of held) for (let g = 0; g < PRED_GAMES; g++) {   /* the holder plays every day; his hit pays members who played */
      const p = STYLES.mixed(team); if (!(team() < p)) continue;
      const pay = payouts([role], p);
      if (team() < pay.teamJk) jack++;
      if (team() < pay.teamSmall && small < RUNG_SMALL_CAP) small++;
    }
  }
  return Math.min(ABIL_MAX, RUNG_POT_START + RUNG_SURE_LIFT * Math.min(1, effort / LIFT_DAYS) + small + RUNG_JACK_STEP * jack);
}
const summary = list => { const s = [...list].sort((a, b) => a - b);
  return { stars: s.filter(x => x >= RUNG_STAR).length / s.length, p10: rank(s, 0.1), p50: rank(s, 0.5), p90: rank(s, 0.9), mean: s.reduce((a, b) => a + b, 0) / s.length, max: s[s.length - 1] }; };
const runRow = (n, play, held, style) => summary(Array.from({ length: n }, (_, i) => career(i, play, held, style)));

/* { rungs: { rung: { daily, casual, 'hands-off' } }, styles: { fav, long, mixed } (daily, rung none) } */
export function rungs(n = RUNG_CAREERS, nStyle = RUNG_STYLE_CAREERS) {
  const out = { rungs: {}, styles: {} };
  for (const [name, held] of Object.entries(RUNGS)) out.rungs[name] = Object.fromEntries(Object.entries(PLAY).map(([k, f]) => [k, runRow(n, f, held)]));
  for (const [k, f] of Object.entries(STYLES)) out.styles[k] = runRow(nStyle, PLAY.daily, [], f);
  return out;
}
/* exact daily star share at rung none: each counted game draws a 大覺醒 at JK_PER_GAME whatever the pick (p * jackChance(p)) */
export const fairStars = () => RUNG_AGES.reduce((a, age) => a + 1 - (1 - JK_PER_GAME) ** (PRED_GAMES * DAYS_PER_SEASON * (ROLL_LAST_AGE - age)), 0) / RUNG_AGES.length;
export function rungChecks(t) {
  const bad = [], names = Object.keys(RUNGS), none = t.rungs[names[0]], both = t.rungs[names[names.length - 1]];
  for (const [k, r] of Object.entries(t.styles)) if (Math.abs(r.stars - RUNG_STAR_FAIR) > RUNG_STAR_TOL) bad.push(`daily stars by ${k} picks ${(r.stars * 100).toFixed(1)} %, want ${RUNG_STAR_FAIR * 100} +- ${RUNG_STAR_TOL * 100}`);
  for (const k of ['daily', 'casual']) {
    const gs = (both[k].stars - none[k].stars) * 100, gm = both[k].mean - none[k].mean;
    if (gs < 0 || gs > TEAM_STAR_GAP_MAX) bad.push(`${k}: both-real star gap ${gs.toFixed(1)} pt, want 0..${TEAM_STAR_GAP_MAX}`);
    if (gm <= 0 || gm > TEAM_PEAK_GAP_MAX) bad.push(`${k}: both-real mean gap ${gm.toFixed(2)}, want above 0 and at most ${TEAM_PEAK_GAP_MAX}`);
    for (const one of names.slice(1, -1)) {
      const m = t.rungs[one][k].mean;
      if (!(m > none[k].mean && m < both[k].mean)) bad.push(`${k}: ${one} mean ${m.toFixed(2)} not between none ${none[k].mean.toFixed(2)} and both ${both[k].mean.toFixed(2)}`);
    }
  }
  for (const [name, r] of Object.entries(t.rungs)) {
    if (r['hands-off'].max !== RUNG_POT_START || r['hands-off'].p10 !== RUNG_POT_START) bad.push(`${name}: hands-off ceiling moved off ${RUNG_POT_START}`);
    if (r.daily.max > ABIL_MAX || r.casual.mean >= r.daily.mean) bad.push(`${name}: tiers broken (daily max ${r.daily.max}, casual mean ${r.casual.mean.toFixed(2)} vs daily ${r.daily.mean.toFixed(2)})`);
  }
  return bad;
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').slice(-3).join('/'));
if (isMain) {
  const i = process.argv.indexOf('--players'), players = i > 0 ? Number(process.argv[i + 1]) : PLAYERS;
  const f = (x, d = 3) => x.toFixed(d);
  console.log(`payout (x ACTIVE_BONUS), offered p ${PRED_P_MIN}..${PRED_P_MAX}`);
  console.log('| p | naive pay | pay | odds shown | mean day | floor-only day | floor-only week |\n|---|---|---|---|---|---|---|');
  for (const r of payoutTable()) console.log(`| ${r.p} | ${f(r.naive)} | ${f(r.pay, 4)} | x${r.odds} | ${f(r.mean, 4)} | ${f(r.floorDay * 100, 1)} % | ${f(r.floorWeek * 100, 2)} % |`);
  const s = spread(players), names = { today: 'today (flat)', fav: `favourite (p ${FAV_P})`, long: `long shot (p ${LONG_P})`, mixed: `mixed (${MIX_P.join('/')})`, hands: 'hands-off' };
  for (const kind of CREATE.kinds) {
    console.log(`\n${kind === 'bat' ? 'batters (1B)' : 'pitchers (SP)'}, ${players} players, overall gained p10 / p50 / p90`);
    console.log(`| fan | ${DAYS_AT.map(d => `${d} days`).join(' | ')} | mean day | floor-only weeks |\n|---|${DAYS_AT.map(() => '---|').join('')}---|---|`);
    for (const fan of FANS) {
      const r = s[kind][fan];
      console.log(`| ${names[fan]} | ${r.at.map(a => `${a.p10} / ${a.p50} / ${a.p90}`).join(' | ')} | ${f(r.meanDay)} | ${r.floorWeeks === null ? '-' : f(r.floorWeeks * 100, 2) + ' %'} |`);
    }
  }
  const rt = rungs(), pc = x => `${(x * 100).toFixed(1)} %`, row = r => `${pc(r.stars)} | ${f(r.p10, 1)} / ${f(r.p50, 1)} / ${f(r.p90, 1)} (${f(r.mean, 2)})`;
  console.log(`\nrungs (#1230): ${RUNG_CAREERS} careers per row, created at ${RUNG_AGES[0]}..${RUNG_AGES[RUNG_AGES.length - 1]}, ceiling at ${ROLL_LAST_AGE}, star >= ${RUNG_STAR}; batters and pitchers share this ceiling model`);
  console.log('| team | daily stars | daily ceiling p10 / 50 / 90 (mean) | casual stars | casual ceiling p10 / 50 / 90 (mean) | hands-off |\n|---|---|---|---|---|---|');
  for (const [name, r] of Object.entries(rt.rungs)) console.log(`| ${name} | ${row(r.daily)} | ${row(r.casual)} | ${r['hands-off'].p50} |`);
  console.log(`daily stars at rung none by pick style (${RUNG_STYLE_CAREERS} careers each; exact fair ${pc(fairStars())}): ${Object.entries(rt.styles).map(([k, r]) => `${k} ${pc(r.stars)}`).join(', ')}`);
  const fails = rungChecks(rt);
  for (const m of fails) console.log(`FAIL ${m}`);
  if (fails.length) process.exitCode = 1;
}
