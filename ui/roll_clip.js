/* #1299 part d2: 「看覺醒」 = the clip of the 友誼賽 that crossed a 覺醒 roll. Pure: no DOM, network or clock (callers pass them in).
 * A 友誼賽 is computed in the browser from its link and never sent (league/effort.js), so only the browser that started it can replay it:
 * at 開始 the 友誼賽 box (ui/guild.js) keeps the game's clip link under his growth day and counted-game number, the same `{ day, n }` that
 * league/growth.js rollGame stores on each roll as `game`. The reveal / 覺醒紀錄 rows of 我的球員 (ui/site/me.js) then link a roll to it.
 * No stored link (another browser, an old roll, a game past the day's count) = no button. Display only (rule 10): the clip shows the game,
 * the roll, its k and its odds are the server's.
 *
 *   CLIPS_KEY                     localStorage key prefix + player id: the book { "<growth day>": { "<n>": "<clip href>" } }
 *   CLIPS_KEEP_DAYS               growth days kept in the book (older days are dropped on the next write)
 *   growthDayAt(createdMs, nowMs) whole days since creation (the server's growthDay, functions/lib/agents.js), or null for bad input
 *   gameClip(link, me)            the play.html link of the game + `hl=<his seat id>` (render/pa_start.js clipLink), '' when he has no seat
 *   keepClip(book, day, n, href)  a new book with day/n = href and days older than day - CLIPS_KEEP_DAYS dropped (bad input: the book unchanged)
 *   rollClip(book, roll)          the kept href of roll.game, or '' (no game key, nothing kept, not a play.html link)
 *   readBook(text)                a book from the stored JSON text ({} for missing or bad text) */
import { clipLink } from '../render/pa_start.js';
import { memberSeatId } from '../league/practice_guild.js';

export const CLIPS_KEY = 'cloudball.rollClips.';
export const CLIPS_KEEP_DAYS = 30;   /* about two seasons of 14 days: a 覺醒 win is shown again in 覺醒紀錄, an older clip is not worth the storage */
const DAY_MS = 86400000;
const HREF_RE = /^play\.html\?[A-Za-z0-9_.~:%&=,+-]{1,1500}$/;
const okDay = d => Number.isInteger(d) && d >= 0, okN = n => Number.isInteger(n) && n >= 1;

export const growthDayAt = (createdMs, nowMs) => (Number.isFinite(createdMs) && Number.isFinite(nowMs) ? Math.max(0, Math.floor((nowMs - createdMs) / DAY_MS)) : null);

export function gameClip(link, me) {
  const q = String(link || '').split('?')[1];
  if (!q) return '';
  const p = new URLSearchParams(q), id = memberSeatId(p.get('x'), p.get('m'), me);
  return id ? clipLink(String(link), id) : '';
}

export function readBook(text) {
  try { const b = JSON.parse(text); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; } catch (e) { return {}; }
}

export function keepClip(book, day, n, href) {
  if (!okDay(day) || !okN(n) || !HREF_RE.test(String(href || ''))) return book || {};
  const out = {};
  for (const [d, cell] of Object.entries(book || {})) if (Number(d) >= day - CLIPS_KEEP_DAYS && cell && typeof cell === 'object') out[d] = { ...cell };
  out[day] = { ...(out[day] || {}), [n]: href };
  return out;
}

export function rollClip(book, roll) {
  const g = roll && roll.game;
  if (!g || !okDay(g.day) || !okN(g.n)) return '';
  const href = book && book[g.day] && book[g.day][g.n];
  return typeof href === 'string' && HREF_RE.test(href) ? href : '';
}
