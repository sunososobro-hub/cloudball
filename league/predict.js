/* 預測 before a 練習賽 (#1200 T2, #1204). Pure: no DOM, network, clock or randomness; the caller hands in the odds table and
 * the hits. Display only (rule 10): a pick is never an engine input and nothing here touches a game, a stat or the engine;
 * it only sizes the day's growth bonus (league/effort.js, league/training.js trainDay). Wording for players: 「預測」, never 「下注」.
 *
 * Model (advisor review on #1200, R2): per UTC+8 day the first PRED_GAMES predicted games count. Each counted game pays a floor
 * of PRED_FLOOR / PRED_GAMES of the full day; a hit on a pick of probability p adds pay(p). The day is capped at PRED_DAY_MAX,
 * in ACTIVE_BONUS units:
 *   day bonus = ACTIVE_BONUS * min(PRED_DAY_MAX, sum over counted games of (floor share + hit * pay(p), or PRED_VOID if void)).
 * Fair odds: pay(p) is chosen so that a fan who makes PRED_GAMES picks at p gets exactly 1 day (= today's full ACTIVE_BONUS) on
 * average, whatever p: pay(p) = PRED_POOL / (PRED_GAMES * p) while the cap cannot bite, larger for long shots so the cap does
 * not eat their mean (the "cap correction"). The correction is exact for equal picks; mixed picks of one day stay within 2 %
 * (worst: one p 0.2 among two p 0.5, mean 0.988; tests/predict.check.mjs). Only picks with PRED_P_MIN <= p <= PRED_P_MAX are offered.
 *
 *   PRED_P_MIN is 0.2, not the review's first guess 0.15: with PRED_FLOOR 0.6 and PRED_DAY_MAX 1.5 the best possible mean at
 *   p = 0.15 is 0.6 * 0.85^3 + 1.5 * (1 - 0.85^3) = 0.947 < 1 (a single hit already reaches the cap), so no pay(0.15) is fair.
 *   The lowest p with any fair pay is 0.178 (feasible()); 0.2 keeps room (pay(0.2) = 0.798, 1 hit = 1.398 < 1.5).
 *
 *   menu(odds, slot, isSP)    the picks offered for one game: [{ id, label, p, pay }]. odds = the nightly table of one guild
 *                             (league/tools/predict_odds.mjs, T3): { team: { win, runsOver: { '<line>': p } },
 *                             bat: [9 x { hit, tb2, hr }] by lineup slot 1..9, sp: { kOver: { '<line>': p }, raMax: { '<runs>': p } } };
 *                             slot = his batter's slot 1..9 in the locked lineup (null = not in it); isSP = his pitcher starts.
 *   pay(p)                    the hit payout of a pick of probability p, in ACTIVE_BONUS units (rounded to 4 places).
 *   expectedDay(p, payout)    exact mean day (ACTIVE_BONUS units) of PRED_GAMES picks at p with that payout (default pay(p)).
 *   feasible(p)               true when some payout makes the mean day 1 at p (the cap leaves room).
 *   dayShare(picks, hits)     the day in ACTIVE_BONUS units. picks: one entry per predicted game of the day in order,
 *                             { p, pay? } (pay locked at the pick; missing = pay(p)) or null / { void: true } (void: no lineup,
 *                             pulled, not recomputable, 開打 in phase 1); only the first PRED_GAMES count. hits[i] true = hit.
 *   dayBonus(picks, hits)     dayShare * ACTIVE_BONUS, rounded to 4 places: the plain number trainDay takes.
 *   oddsOf(pay)               the multiplier shown to fans: pay / (PRED_POOL / PRED_GAMES), 2.0 at p 0.5. */
import { ACTIVE_BONUS } from './training.js';
import { EFFORT_GAMES_FULL } from './effort.js';

export const PRED_GAMES = EFFORT_GAMES_FULL;   /* D1 of #1200: the same 3 a day as today; later games are just for fun */
export const PRED_FLOOR = 0.6;                 /* share of the full day a fan gets for PRED_GAMES played games whatever he picks */
export const PRED_POOL = 1 - PRED_FLOOR;       /* expected hit share of the day, spread over PRED_GAMES games */
export const PRED_DAY_MAX = 1.5;               /* x ACTIVE_BONUS: DAILY_CAP is 3 BASE_GAIN, the base part at most 1.5 (age <= 23, top jitter) */
export const PRED_P_MIN = 0.2;                 /* see the header: 0.15 has no fair pay under PRED_DAY_MAX */
export const PRED_P_MAX = 0.8;
export const PRED_VOID = (PRED_FLOOR + PRED_POOL) / PRED_GAMES;   /* a void game pays its expected value: neither punish nor reward */
const PAY_ITER = 60;                           /* bisection steps for the cap correction (exact to far below the 4-place rounding) */

const round4 = x => Math.round(x * 10000) / 10000;
const binom = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return c; };
const inRange = p => typeof p === 'number' && p >= PRED_P_MIN - 1e-9 && p <= PRED_P_MAX + 1e-9;

export function expectedDay(p, payout = pay(p)) {
  let e = 0;
  for (let h = 0; h <= PRED_GAMES; h++) e += binom(PRED_GAMES, h) * p ** h * (1 - p) ** (PRED_GAMES - h) * Math.min(PRED_DAY_MAX, PRED_FLOOR + h * payout);
  return e;
}
/* with a huge payout every hit day is capped: the best mean there is */
export const feasible = p => p > 0 && p < 1 && PRED_FLOOR * (1 - p) ** PRED_GAMES + PRED_DAY_MAX * (1 - (1 - p) ** PRED_GAMES) >= 1 - 1e-12;

const payCache = new Map();
export function pay(p) {
  if (!(p > 0 && p < 1)) throw new Error(`pay: p must be in (0, 1), got ${p}`);
  if (payCache.has(p)) return payCache.get(p);
  const naive = PRED_POOL / (PRED_GAMES * p);
  let out = naive;
  if (expectedDay(p, naive) < 1 - 1e-12) {
    if (!feasible(p)) throw new Error(`pay: no fair payout at p ${p} under PRED_DAY_MAX ${PRED_DAY_MAX}`);
    let lo = naive, hi = PRED_DAY_MAX - PRED_FLOOR;   /* one hit alone reaches the cap at hi */
    while (expectedDay(p, hi) < 1) hi *= 2;
    for (let i = 0; i < PAY_ITER; i++) { const mid = (lo + hi) / 2; if (expectedDay(p, mid) < 1) lo = mid; else hi = mid; }
    out = hi;
  }
  out = round4(out);
  payCache.set(p, out);
  return out;
}
export const oddsOf = payout => Math.round(payout / (PRED_POOL / PRED_GAMES) * 100) / 100;

const pick = (id, label, p) => (inRange(p) ? [{ id, label, p, pay: pay(p) }] : []);
const nearestHalf = lines => Object.entries(lines || {}).filter(([, p]) => typeof p === 'number')
  .sort((a, b) => Math.abs(a[1] - 0.5) - Math.abs(b[1] - 0.5) || Number(a[0]) - Number(b[0]))[0];

export function menu(odds, slot = null, isSP = false) {
  const out = [], t = odds && odds.team || {};
  if (typeof t.win === 'number') out.push(...pick('win', '勝', t.win), ...pick('lose', '敗', 1 - t.win));
  const line = nearestHalf(t.runsOver);
  if (line) out.push(...pick(`runs-over-${line[0]}`, `總分 大於 ${line[0]}`, line[1]), ...pick(`runs-under-${line[0]}`, `總分 小於 ${line[0]}`, 1 - line[1]));
  const b = Number.isInteger(slot) && slot >= 1 && slot <= 9 && odds && odds.bat && odds.bat[slot - 1];
  if (b) {
    if (typeof b.hit === 'number') out.push(...pick('hit', '有安打', b.hit), ...pick('no-hit', '沒安打', 1 - b.hit));
    if (typeof b.tb2 === 'number') out.push(...pick('tb2', '壘打數 ≥ 2', b.tb2));
    if (typeof b.hr === 'number') out.push(...pick('hr', '全壘打', b.hr));
  }
  const sp = isSP && odds && odds.sp;
  if (sp) {
    for (const [l, p] of Object.entries(sp.kOver || {})) out.push(...pick(`k-over-${l}`, `三振 大於 ${l}`, p));
    for (const [r, p] of Object.entries(sp.raMax || {})) out.push(...pick(`ra-max-${r}`, `失分 ≤ ${r}`, p));
  }
  return out;
}

const isVoid = x => !x || x.void === true || !(x.p > 0 && x.p < 1);
export function dayShare(picks, hits = []) {
  let s = 0;
  (picks || []).slice(0, PRED_GAMES).forEach((x, i) => {
    s += isVoid(x) ? PRED_VOID : PRED_FLOOR / PRED_GAMES + (hits[i] === true ? (typeof x.pay === 'number' ? x.pay : pay(x.p)) : 0);
  });
  return Math.min(PRED_DAY_MAX, s);
}
export const dayBonus = (picks, hits) => round4(ACTIVE_BONUS * dayShare(picks, hits));
