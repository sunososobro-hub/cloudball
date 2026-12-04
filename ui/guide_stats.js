/* 名鑑 season numbers (#1380 part 3): the same 熱身 lines the roster cards show (league/site/player_stats.json), for the fixed team rosters of guide.html.
 * Pure: no DOM, no network, no clock (the page passes today). Numbers only (text-light, #1296); the file has no RBI and no earned runs, so none is shown.
 *   guideStats(trial, stats, today)  null (no file, no date, season not begun) or
 *     { season, bat: [[key, label]], pit: [[key, label]], line(p, pitcher) -> [[label, text]] | null, val(p, pitcher, key) -> number | null }
 * A player with no game yet has no line and no value (sorted last, ra9 lowest first). */
import { seasonLine, pitchLine, inningsText, rate, dec } from '../league/player_stats.js';
import { seasonAt } from '../league/season_site.js';

export const BAT_STATS = [['avg', '打擊率'], ['h', '安打'], ['hr', '全壘打']];
export const PIT_STATS = [['ip', '局'], ['ra9', 'RA9'], ['k', '三振']];
export const LOW_FIRST = new Set(['ra9']);

export function guideStats(trial, stats, today) {
  const s = trial && stats && today ? seasonAt(trial, today) : null;
  if (!s || s.state === 'before') return null;
  const bat = p => seasonLine(stats, p.id, s.season, s.day), pit = p => pitchLine(stats, p.id, s.season, s.day);
  return {
    season: s.season, bat: BAT_STATS, pit: PIT_STATS,
    line(p, pitcher) {
      if (pitcher) { const l = pit(p); return l ? [['局', inningsText(l.outs)], ['RA9', dec(l.ra9)], ['三振', String(l.k)]] : null; }
      const l = bat(p); return l ? [['打擊率', rate(l.avg)], ['安打', String(l.h)], ['全壘打', String(l.hr)]] : null;
    },
    val(p, pitcher, key) {
      if (pitcher) { const l = pit(p); return !l ? null : key === 'ip' ? l.outs : key === 'ra9' ? l.ra9 : key === 'k' ? l.k : null; }
      const l = bat(p); return !l ? null : key === 'avg' ? l.avg : key === 'h' ? l.h : key === 'hr' ? l.hr : null;
    },
  };
}
/* the order of a stat sort: numbers first (best first, ra9 lowest first), no number last; the caller breaks ties by overall */
export const statOrder = (a, b, key) => (a == null) - (b == null) || (a == null ? 0 : LOW_FIRST.has(key) ? a - b : b - a);
