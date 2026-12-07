/* #1297: rank-based player titles. Pure, no RNG, no Date. Computed from the league's overalls when shown; the engine
 * never reads it and it changes no result or stat (rules 10, W16). Rarity stays the same when scores inflate because the
 * cut is a share of the league, not a fixed number. Money never buys a title (rule W16): skill and luck only. */
export const TITLES = [
  { name: '傳奇', icon: '👑', top: 0.01 },
  { name: '明星', icon: '⭐', top: 0.10 },
];
export const TITLE_REST = { name: '主力', icon: '●' };

/* Rank = how many league players have a strictly higher overall, so ties share the better tier (deterministic, order-free).
 * A player is in a tier when that count is below ceil(top * league size), at least 1, so a small league still has a 傳奇. */
export function titleOf(overall, leagueOveralls) {
  const n = leagueOveralls ? leagueOveralls.length : 0;
  if (!n || !Number.isFinite(overall)) return TITLE_REST;
  let above = 0;
  for (const o of leagueOveralls) if (o > overall) above++;
  for (const t of TITLES) if (above < Math.max(1, Math.ceil(t.top * n))) return t;
  return TITLE_REST;
}
