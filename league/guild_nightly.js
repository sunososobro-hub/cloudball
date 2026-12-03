/* The nightly 公會賽 runner's clock and export paging (#1060). Pure: no clock (`nowSec` is passed in), no randomness, no DOM, no engine;
 * `fetch` is injected. Never official (rule 24). scripts/guild_nightly.sh drives it through league/tools/guild_nightly.mjs.
 *
 *   KICKOFF_UTC_HOUR      12 = 20:00 Asia/Taipei, the named kickoff of every guild night
 *   kickoffOf(nowSec)     { date, kickoff, round }: today's 20:00 (Taipei) when it is between LEAD_SEC and MAX_WAIT_SEC ahead, else now + LEAD_SEC
 *                         (a late or hand run plays at once); `date` = the Taipei day of the kickoff, `round` = the drand round of it (kickoff_seed.roundAt)
 *   nextNight(st, date)   { season, night } of the night of `date` after the published standings `st`; null when `st` already holds `date`.
 *                         No (valid) standings = season 1, night 0; after GUILD_SEASON_NIGHTS nights a new season starts at night 0
 *   isLastNight(night)    true on the last night of a season (night GUILD_SEASON_NIGHTS - 1): that night's run also closes the season (#1310 part 1)
 *   fetchExport(base, fetch)   async: every page of GET <base>/api/guilds/export (keyset `?after=`), as the array of pages guild_night.mjs readExport reads */
import { roundAt } from './kickoff_seed.js';

export const KICKOFF_UTC_HOUR = 12;
export const TAIPEI_OFFSET_SEC = 8 * 3600;
export const LEAD_SEC = 120;             /* the lock is pushed (public) at least this long before the kickoff beacon exists */
export const MAX_WAIT_SEC = 45 * 60;     /* a run further ahead of the named kickoff than this does not wait for it */
export const GUILD_SEASON_NIGHTS = 14;   /* the 14-day season clock of #1035 (first guess) */
export const MAX_EXPORT_PAGES = 400;     /* 400 pages x EXPORT_PAGE 50 = 20,000 guilds; more = a paging bug */
const DAY_SEC = 86400;

const dayOf = sec => new Date((sec + TAIPEI_OFFSET_SEC) * 1000).toISOString().slice(0, 10);

export function kickoffOf(nowSec) {
  if (!Number.isFinite(nowSec)) throw new Error('kickoffOf: nowSec must be a number');
  const day0 = Math.floor((nowSec + TAIPEI_OFFSET_SEC) / DAY_SEC) * DAY_SEC - TAIPEI_OFFSET_SEC;   /* 00:00 Taipei of today, in UTC seconds */
  const named = day0 + KICKOFF_UTC_HOUR * 3600 + TAIPEI_OFFSET_SEC;
  const kickoff = named - nowSec >= LEAD_SEC && named - nowSec <= MAX_WAIT_SEC ? named : Math.ceil(nowSec + LEAD_SEC);
  return { date: dayOf(kickoff), kickoff, round: roundAt(kickoff) };
}

const whole = v => Number.isInteger(v) && v >= 0;
export const isLastNight = night => whole(night) && night + 1 >= GUILD_SEASON_NIGHTS;
export function nextNight(st, date) {
  if (!st || typeof st !== 'object' || !whole(st.season) || st.season < 1 || !whole(st.night)) return { season: 1, night: 0 };
  if (st.date === date) return null;
  return isLastNight(st.night) ? { season: st.season + 1, night: 0 } : { season: st.season, night: st.night + 1 };
}

export async function fetchExport(base, fetch) {
  const pages = [];
  let after = '';
  for (let k = 0; k < MAX_EXPORT_PAGES; k++) {
    const url = `${base.replace(/\/$/, '')}/api/guilds/export${after ? `?after=${encodeURIComponent(after)}` : ''}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetchExport: ${url} answered ${res.status}`);
    const page = await res.json();
    if (!page || page.ok !== true || !Array.isArray(page.guilds)) throw new Error(`fetchExport: ${url} is not an export page`);
    pages.push({ guilds: page.guilds, ...(Array.isArray(page.preds) ? { preds: page.preds } : {}), next: page.next });   /* preds: #1208 */
    if (!page.next) return pages;
    if (page.next <= after) throw new Error(`fetchExport: next ${page.next} does not move past ${after}`);
    after = page.next;
  }
  throw new Error(`fetchExport: more than ${MAX_EXPORT_PAGES} pages`);
}
