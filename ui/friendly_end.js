/* 友誼賽 result card on play.html at 終 (#1634 part 4). The guild page keeps each started 友誼賽 (ui/friendly_log.js); the 3D page reads that
 * entry back by its link, so the end of the game shows the same card the guild page draws on return. Pure: no DOM, clock, network or storage
 * (the caller hands in the stored texts). Display only (rules 10, 24): the engine decides the game, the nightly recompute pays.
 *
 *   endEntry(search, stored)       search = location.search, stored = the stored list texts (every `cloudball.friendlyLog.*` value).
 *                                  The kept entry whose link is this page's link, else a bare entry (link only: no opponent, no pick label,
 *                                  not counted), or null when the link is not a guild 友誼賽 (`x=` + `m=`).
 *   endCard(entry, result, o)      the card texts (ui/friendly_log.js cardOf); a bare entry gets no growth or turns line, since the page
 *                                  cannot know whether the game counted. o = { today, left } as cardOf. */
import { readLog, cardOf } from './friendly_log.js';

export function endEntry(search, stored) {
  const s = String(search || ''), q = new URLSearchParams(s);
  if (!q.get('x') || !q.get('m')) return null;
  const link = 'play.html' + (s.startsWith('?') ? s : '?' + s);
  for (const text of Array.isArray(stored) ? stored : []) {
    const hit = readLog(text).find(e => e.link === link);
    if (hit) return { ...hit, known: true };
  }
  return { link, opp: '', label: '', day: '', n: 0, of: 0, lead: false, known: false };
}

export function endCard(entry, result, o = {}) {
  const c = cardOf(entry, result, o);
  if (entry.known) return { ...c, title: `友誼賽結果${entry.opp ? `　對 ${entry.opp}` : ''}` };
  return { ...c, title: '友誼賽結果', gain: '', turns: '', pick: result.pick ? c.pick : '' };
}
