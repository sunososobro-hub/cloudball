/* The engine as a guild night's `play` and `rosterOf` without Node (#979 part 3): the browser page loads the engine of the lock's commit and
 * hands it in, so nothing here imports the engine (rule 10: the engine decides every score). Score only: no player lines (the page shows the score).
 * Never official (rule 24). The tool (league/tools/guild_night.mjs makePlay) plays the same games and adds the member lines; a check holds both equal.
 *   gameAgents(rosters, sides)   one game's simGame opts.agents from both sides' seated members (moved here from the tool, #795 part 4b)
 *   enginePlay(eng, players)     { play, rosterOf } for league/night_replay.js; eng = { simGame, boxFromStream, TEAMS }, players = league/site/players.json */
import { guildRoster } from './guild_roster.js';
import { siteRoster } from './site_roster.js';

const TEAM_ONE = 1;   /* tier 1 = 一軍 */

/* the engine keys sets by name, so a member name that also plays on the other side gets none (neutral) rather than lending his set to that player. null = no set. */
export function gameAgents(rosters, sides) {
  const onSide = rosters.map(r => new Set([...r.bat, ...r.pit, ...(r.bench || [])].map(p => p.name))), out = {};
  (sides || []).forEach((a, k) => { for (const [name, set] of Object.entries(a || {})) if (!onSide[1 - k].has(name)) out[name] = set; });
  return Object.keys(out).length ? out : null;
}

export function enginePlay(eng, players) {
  const ids = eng.TEAMS.map(t => t.id), sets = new WeakMap();
  const rosterOf = g => {
    const ix = ids.indexOf(g.base);
    if (ix < 0) throw new Error(`guild ${g.id}: unknown base team ${g.base}`);
    const { roster, agents } = guildRoster(g, siteRoster(players, g.base, TEAM_ONE));
    sets.set(roster, agents);
    return roster;
  };
  const play = (seed, { home, away }) => {
    const rosters = [away, home], sp = rosters.map((r, k) => ((seed >>> (3 + 4 * k)) >>> 0) % Math.max(1, r.pit.filter(p => p.role === 'SP').length));
    const agents = gameAgents(rosters, rosters.map(r => sets.get(r)));
    const box = eng.boxFromStream(eng.simGame(seed, {}, { teams: [0, 1], rosters, starters: sp, ...(agents ? { agents } : {}) }).stream);
    return { score: box.score.slice(), players: [{}, {}], pitchers: [{}, {}] };
  };
  return { play, rosterOf };
}
