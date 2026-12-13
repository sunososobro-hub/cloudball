/* #1450 part 12: the 今晚 digits on play.html's entry card (A2 夜間球場). Pure: no DOM, network or clock (rules 10, 11).
 * The site has no clock time for a game, so the digits are tonight's date as the 首頁 ticket shows it ('MM/DD').
 * Shown only when the poster's two teams are really tonight's pairing in the 熱身賽季 file; otherwise '' (the card stays without it). */
import { seasonAt, nightDate } from '../league/season_site.js';

export function tonightDigits(file, today, awayId, homeId) {
  const s = file && today ? seasonAt(file, today) : null;
  if (!s || s.state === 'over' || !Array.isArray(s.tonight)) return '';
  return s.tonight.some(g => g.away === awayId && g.home === homeId) ? nightDate(file.start, s.day).replace('-', '/') : '';
}
