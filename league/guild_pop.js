/* 球團人氣 (#1233, design #1210). Pure: no DOM, network, clock or randomness. Display and sort only (rule 10): nothing in a game reads it.
 * 人氣 of a guild = the sum of its 領隊's verified hit pays, round(pay(p) * POP_SCALE) per hit (league/predict.js), over the last POP_DAYS
 * UTC+8 days, so it decays when the 領隊 stops. The hits come from the nightly shards league/site/preds/hits-<date>.json (pred_hits.js).
 *
 *   popOf(shards, guildId, day8)   shards = [{ date: 'YYYYMMDD' | 'YYYY-MM-DD', guilds: { id: { leader: [{ pid, n, p }] } } }] (any order,
 *                                  as hitsShard writes them); counts the shards of the POP_DAYS days ending on day8 (inclusive).
 *                                  Whole number; bad input gives 0. */
import { pay, POP_DAYS, POP_SCALE } from './predict.js';

const DAY_MS = 86400000;
const dayNum = s => {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(String(s));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS : NaN;
};

export function popOf(shards, guildId, day8) {
  const end = dayNum(day8);
  if (!Array.isArray(shards) || !Number.isFinite(end)) return 0;
  const seen = new Set();
  let sum = 0;
  for (const s of shards) {
    const d = s ? dayNum(s.date) : NaN;
    if (!(d > end - POP_DAYS && d <= end) || seen.has(d)) continue;   /* one shard per day: the first wins */
    seen.add(d);
    const g = s.guilds && Object.prototype.hasOwnProperty.call(s.guilds, guildId) ? s.guilds[guildId] : null;
    for (const h of (g && Array.isArray(g.leader) ? g.leader : [])) if (h && typeof h.p === 'number' && h.p > 0 && h.p <= 1) sum += Math.round(pay(h.p) * POP_SCALE);
  }
  return sum;
}
