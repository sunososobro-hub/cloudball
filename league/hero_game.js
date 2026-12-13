/* The game the front-page ticket sells, and what the game page does with it (#1632). Pure: no DOM, network, clock or randomness
 * (the page passes today's Taipei date). 試跑 only (rule 24): it reads league/site/season.json, never the ledger.
 * One source for both pages: the 首頁 ticket and its 進球場 button (ui/site/home.js) and the play.html entry card resolve a day to the
 * same game id here. A night is played when its calendar day has ended (season_site.js: only nights before today count).
 *
 *   heroGame(file, today)       null (no file, no date, no pairing tonight, run over) or tonight's first pairing:
 *                               { id: '<day>-<slot>', day, slot, date: 'MM-DD', away, home }   (ids as in trial_games.js `t`)
 *   heroHref(file, today)       'play.html?t=<id>' of that game, '' when there is no ticket
 *   entryGate(file, t, today)   what play.html does with `t`:
 *     { state: 'unknown' }                            no file, bad `t` or date, no such game: as before (trial_games.json decides)
 *     { state: 'played', date, away, home }           the night is over: play its replay
 *     { state: 'tonight' | 'later', date, away, home, the night is not over: no replay yet (no spoiler);
 *       opens: 'MM-DD', last: '<day>-0' | '' }        `opens` = the day its replay opens, `last` = the newest played night's first game */
import { seasonAt, nightDate } from './season_site.js';
import { trialParam, trialUrl, parseTrial } from './trial_games.js';

export const HERO_SLOT = 0;

export function heroGame(file, today) {
  const s = file && today ? seasonAt(file, today) : null, g = s && s.state !== 'over' && s.tonight.length ? s.tonight[HERO_SLOT] : null;
  return g ? { id: trialParam(s.day, HERO_SLOT), day: s.day, slot: HERO_SLOT, date: nightDate(file.start, s.day), away: g.away, home: g.home } : null;
}

export const heroHref = (file, today) => { const g = heroGame(file, today); return g ? trialUrl(g.day, g.slot) : ''; };

export function entryGate(file, t, today) {
  const p = parseTrial(t), s = p && file && today ? seasonAt(file, today) : null;
  const night = s ? file.nights.find(n => n.day === p.day) : null, g = night ? night.games[p.slot] : null;
  if (!g) return { state: 'unknown' };
  const who = { date: nightDate(file.start, p.day), away: g.away, home: g.home };
  if (p.day < s.day) return { state: 'played', ...who };
  const newest = file.nights.reduce((m, n) => (n.day < s.day && n.games.length ? Math.max(m, n.day) : m), -1);
  return { state: p.day === s.day ? 'tonight' : 'later', ...who, opens: nightDate(file.start, p.day + 1), last: newest < 0 ? '' : trialParam(newest, HERO_SLOT) };
}
