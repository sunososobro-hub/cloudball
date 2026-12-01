/* 練習賽 (#810 part 1): a practice game is computed in the browser at $0 and never touches the server.
 * Pure: no imports of the network, no clock, no randomness, no DOM. The caller hands in the engine.
 * Never official (rule 24): nothing here reads or writes the ledger, standings or any player's stats.
 *
 *   practiceLink(a, commit, base)  share link: everything is in the URL (arrangement + engine pin), no server row (same format as 友誼賽, league/friendly.js)
 *   practiceOpening(a, engine, rosters)  plays one game: { status, reason, opening }. No daily game limit (#1171): the growth bonus caps at EFFORT_GAMES_FULL (league/effort.js), the games do not. */
import { friendlyShare, friendlyProblem, friendlyParam, friendlyOpening } from './friendly.js';

export const practiceLink = (a, commit, base = 'play.html') => friendlyShare(a, commit, base);

export function practiceOpening(a, engine, rosters) {
  const why = friendlyProblem(a);
  if (why) return { status: 'invalid', reason: why, opening: null };
  const r = friendlyOpening(friendlyParam(a), engine, rosters);
  return { status: r.status, reason: r.reason, opening: r.opening };
}
