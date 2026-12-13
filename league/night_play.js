/* The engine as the browser replay's `play` and `rosterOf` (#979 part 3). Pure: the engine functions are injected (rule 10: the engine decides every
 * score, nothing here edits one), no clock, no randomness, no DOM, no network. The same seating and starter rule as league/tools/guild_night.mjs
 * makePlay, so the same lock + beacon gives the same games there and in the browser (rule 11); this one keeps no batting / pitching lines.
 *
 *   gameAgents(rosters, sides)           one game's simGame opts.agents from both sides' seated members (null = factory game)
 *   makeNightPlay(engine, players, tier?)   { play, rosterOf }; play(...) -> { score, rec: { seed, teams, opts } }; engine = { simGame, boxFromStream, TEAMS }, players = league/site/players.json */
import { guildRoster } from './guild_roster.js';
import { baseFor } from './guild_base.js';

const TEAM_ONE = 1;   /* tier 1 = 一軍 */

/* #795 part 4b: a member name that also plays on the other side gets no set (neutral), so he cannot lend it to that player */
export function gameAgents(rosters, sides) {
  const onSide = rosters.map(r => new Set([...r.bat, ...r.pit, ...(r.bench || [])].map(p => p.name))), out = {};
  (sides || []).forEach((a, k) => { for (const [name, set] of Object.entries(a || {})) if (!onSide[1 - k].has(name)) out[name] = set; });
  return Object.keys(out).length ? out : null;
}

export function makeNightPlay({ simGame, boxFromStream, TEAMS }, players, tier = TEAM_ONE) {
  const ids = TEAMS.map(t => t.id), sets = new WeakMap();
  const rosterOf = (g, seed = '') => {
    const { roster, agents } = guildRoster(g, baseFor(g, { players, tier, teamIds: ids, seed }));
    sets.set(roster, agents);
    return roster;
  };
  const play = (seed, { home, away }) => {
    const rosters = [away, home], sp = rosters.map((r, k) => ((seed >>> (3 + 4 * k)) >>> 0) % Math.max(1, r.pit.filter(p => p.role === 'SP').length));
    const agents = gameAgents(rosters, rosters.map(r => sets.get(r)));
    const opts = { teams: [0, 1], rosters, starters: sp, ...(agents ? { agents } : {}) };
    const stream = simGame(seed, {}, opts).stream;
    /* #1636: `rec` = what play.html?ng= simulates again for the picture (league/night_game.js) */
    return { score: boxFromStream(stream).score.slice(), rec: { seed, teams: [0, 1], opts } };
  };
  return { play, rosterOf };
}
