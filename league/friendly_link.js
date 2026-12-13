/* The 友誼賽 game link of a 球團 against its drawn opponent (#1208 part 4), shared by the browser box (ui/guild.js friendlyBox) and the nightly
 * 預測 recompute, so both rebuild the SAME game from the same inputs. Pure: no DOM, network, clock or randomness. Display only (rule 10).
 *
 *   friendlyLink({ g, pick, opps, median, seed, commit, teamIds })
 *       g = the guild as the page shows it (functions/lib/guild.js viewOf: base { id } or null, lineup { batting, sp, saved }, members),
 *       pick = the drawn opponent { kind: 'team' | 'guild', id } (league/friendly_slate.js opponentForGame), opps = league/guild_versus.js
 *       versusOpponents of the lock file the page read, median = tierMedian of 一軍 (stand-ins of a guild with no base team).
 *       -> practiceLink / versusLink result ({ link, ... }) or null (guild opponent not in opps, or no legal pair of base teams).
 *   exportView(e)   one guild of GET /api/guilds/export (base string, sp, bo only when saved, members) -> the viewOf shape friendlyLink reads.
 *   oppPick(oppId)  'team:3' / 'guild:<id>' (league/pred_hits.js lock pick.game.opp, ui/guild.js predictBox) -> { kind, id } or null.
 */
import { practiceMembers, practiceLink, versusLink } from './practice_guild.js';
import { versusTeams } from './guild_versus.js';

const savedOrder = g => (g.lineup && g.lineup.saved ? g.lineup.batting : undefined);   /* #918 part 12: nothing saved = the automatic order */

export function friendlyLink({ g, pick, opps = [], median, seed, commit, teamIds }) {
  if (!g || !pick || !Array.isArray(teamIds)) return null;
  const sp = (g.lineup && g.lineup.sp) || 0, standin = g.base ? undefined : median;
  if (pick.kind === 'guild') {
    const o = opps.find(x => x.id === pick.id);
    const t = o && versusTeams(g.base ? g.base.id : '', o.base, teamIds);
    return t ? versusLink({ mine: practiceMembers(g), theirs: o.members, baseMine: t.mine, baseTheirs: t.theirs, spMine: sp, spTheirs: o.sp, boMine: savedOrder(g), boTheirs: o.bo, standinMine: standin, standinTheirs: o.base ? undefined : median, seed, commit }) : null;
  }
  const opp = Number(pick.id);
  if (!Number.isInteger(opp) || opp < 0 || opp >= teamIds.length) return null;
  const mineBase = g.base ? teamIds.indexOf(g.base.id) : -1;
  const home = mineBase >= 0 ? mineBase : teamIds.findIndex((t, i) => i !== opp);
  return practiceLink({ members: practiceMembers(g), base: home, opp, sp, bo: savedOrder(g), seed, commit, standin });
}

export const exportView = e => (e && typeof e.id === 'string' ? {
  id: e.id, base: e.base ? { id: e.base } : null, members: Array.isArray(e.members) ? e.members : [],
  lineup: { batting: Array.isArray(e.bo) ? e.bo : [0, 1, 2, 3, 4, 5, 6, 7, 8], sp: Number.isInteger(e.sp) ? e.sp : 0, saved: Array.isArray(e.bo) },
} : null);

export function oppPick(oppId) {
  const m = /^(team|guild):(.+)$/.exec(String(oppId || ''));
  if (!m) return null;
  return m[1] === 'team' ? (/^\d+$/.test(m[2]) ? { kind: 'team', id: Number(m[2]) } : null) : { kind: 'guild', id: m[2] };
}
