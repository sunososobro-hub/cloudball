/* 預測 inside the 友誼賽 box (#1207 part 2, #1216). Turns the box's game link into the odds input of ui/odds_client.js and the
 * pick box's `who`. Pure: no DOM, network, clock, storage or randomness; the caller hands in the link and the guild page view.
 * Display only (rule 10): the pick never reaches the engine; the payout uses the nightly recompute's own table (#1208).
 *
 *   matchupOf(link, base, ctx)  the play.html link of the box (practiceLink / versusLink: my 球團 is HOME) -> the oddsFor input
 *                               { rosters: [mine, opp], starters: [mySP, oppSP], date, guildId, oppId } (league/odds.js: my side is
 *                               index 0), or null when the link does not parse. base = the engine's ROSTERS (league/players.js);
 *                               ctx = { date, guildId, oppId }. The rosters are built exactly as play.html builds them (guildPlay).
 *   whoOf(g, matchup)           { slot: 1..9 | null, isSP, roles } of the viewer: his member row (`me`), his seat in my lineup by
 *                               roster name (a renamed duplicate `name·k` counts), his roles 領隊 / 總教練 from the row's flags. */
import { guildPlay } from '../league/practice_guild.js';
import { parseFriendly } from '../league/friendly.js';
import { LEAD_ROLE } from '../league/predict.js';

export const COACH_ROLE = '總教練';
const BAT_SLOTS = 9;

export function matchupOf(link, base, ctx = {}) {
  const q = new URLSearchParams(String(link || '').split('?')[1] || '');
  const x = q.get('x'), a = parseFriendly(x);
  if (!a) return null;
  const gp = guildPlay(x, q.get('m'), base, q.get('n'));
  if (gp.status !== 'ok') return null;
  return { rosters: [gp.rosters[a.home], gp.rosters[a.away]], starters: [a.sp[1], a.sp[0]], date: ctx.date, guildId: ctx.guildId, oppId: ctx.oppId };
}

const sameName = (rosterName, name) => rosterName === name || String(rosterName).startsWith(`${name}·`);

export function whoOf(g, matchup) {
  const me = ((g && g.members) || []).find(m => m && m.me);
  const roles = [];
  if (me && me.leader) roles.push(LEAD_ROLE);
  if (me && me.coach) roles.push(COACH_ROLE);
  const name = me && me.player && me.player.name, mine = matchup && matchup.rosters[0];
  if (!name || !mine) return { slot: null, isSP: false, roles };
  const i = (mine.bat || []).slice(0, BAT_SLOTS).findIndex(p => p && sameName(p.name, name));
  const sp = (mine.pit || [])[matchup.starters[0]];
  return { slot: i >= 0 ? i + 1 : null, isSP: !!(sp && sameName(sp.name, name)), roles };
}
