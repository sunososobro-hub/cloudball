/* #1216 part 7: 試試看 of the 經紀人 box plays a 友誼賽 at once, no picker. His own player (ui/friendly_me.js) sits in his own team's lineup
 * (home side, batter in the 4th slot, pitcher as starter 1) against the next team; the link carries his draft (`t=`, league/friendly_agent.js).
 * Browser-only game, never official (rule 24). Pure: no storage, no network, no clock; the caller gives the seed and the pinned commit. */
import { TEAMS } from '../league/teams.js';
import { friendlyShare, friendlyProblem } from '../league/friendly.js';
import { withAgent } from '../league/friendly_agent.js';
import { ownOf, ownOfPitcher } from './friendly_me.js';

export const TRY_BAT_SLOT = 3;

/* me = { team, row } from myBatter / myPitcher, set = his draft, seed = whole number, commit = ENGINE_PIN.commit; the game link, or null */
export function tryGame(set, me, seed, commit) {
  if (!me || !set || !(me.team >= 0 && me.team < TEAMS.length)) return null;
  const pit = set.kind === 'pit', away = (me.team + 1) % TEAMS.length;
  const a = { away, home: me.team, sp: [0, 0], seed };
  a.own = pit ? ownOfPitcher(me.row, 1, 0) : ownOf(me.row, 1, TRY_BAT_SLOT);
  if (friendlyProblem(a)) return null;
  return withAgent(friendlyShare(a, commit), a.own, set);
}
