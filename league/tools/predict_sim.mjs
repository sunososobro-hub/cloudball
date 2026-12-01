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
 *    floor-only day gives 0.6 effort and a lucky day is clipped at 1; this table measures dev as it is. */
import { CREATE, makePlayer } from '../freeagents.js';
import { growTo, viewOf } from '../growth.js';
import { mulberry32 } from '../../engine/rng.js';
import { choiceOfKind } from './pot_spread.mjs';
import { PRED_GAMES, PRED_POOL, PRED_FLOOR, PRED_P_MIN, PRED_P_MAX, pay, expectedDay, oddsOf, dayBonus } from '../predict.js';
import { ACTIVE_BONUS } from '../training.js';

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
}
