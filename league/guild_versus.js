/* 友誼賽 opponents (#800 part 8, #918 part 9). Pure: no DOM, network, clock or randomness. Never official (rule 24).
 * Reads the published lock of the last nightly run (league/site/guilds/lock-<date>.json, the date comes from standings.json) and lists the guilds
 * a guild may play a friendly against. The lock carries each guild's saved starter `sp` (#918 part 10; missing or bad = slot 0).
 *   lockUrl(standings)              the lock file of the newest night, or null (no file, bad file, bad date)
 *   versusOpponents(lock, mine)     [{ id, name, base, members, sp, bo }] (bo = saved batting order #918 part 11, missing or bad = 0..8) guilds of the lock that are not `mine` ({ id, base: { id } or null }), sit on another base team,
 *                                   and have 1..MEMBERS_MAX members who fit a link; sorted by name (then id). #1001 part 9: a guild with no base team (`base` '') may meet any guild
 *                                   and may have 0 members (its seats are stand-ins); two guilds on the same base team still never meet
 *   versusTeams(mineBase, theirsBase, teamIds)   #1001 part 9: { mine, theirs } team indexes for a 友誼賽 link: a real base keeps its own index, a guild with no base takes any other index (it only names the side), null when the two bases are one team */
import { GUILD_DIR } from './guild_night.js';
import { practiceMembers } from './practice_guild.js';
import { isOrder } from './guild_roster.js';

const SP_SLOTS = 5;   /* rotation slots, as functions/lib/guild.js ROTATION_SLOTS */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const BAT_SLOTS = 9;
const IDENTITY = Array.from({ length: BAT_SLOTS }, (_, i) => i);

export const lockUrl = st => (st && typeof st === 'object' && typeof st.date === 'string' && DATE_RE.test(st.date) ? `${GUILD_DIR}/lock-${st.date}.json` : null);

export function versusOpponents(lock, mine) {
  if (!lock || !Array.isArray(lock.guilds) || !mine) return [];
  const mineBase = mine.base && typeof mine.base.id === 'string' ? mine.base.id : '';
  const out = [];
  for (const g of lock.guilds) {
    if (!g || typeof g.id !== 'string' || typeof g.name !== 'string' || typeof g.base !== 'string' || g.id === mine.id || (g.base !== '' && g.base === mineBase)) continue;
    const members = practiceMembers({ members: Array.isArray(g.members) ? g.members : [] });
    if (members.length || g.base === '') out.push({ id: g.id, name: g.name, base: g.base, members, sp: Number.isInteger(g.sp) && g.sp >= 0 && g.sp < SP_SLOTS ? g.sp : 0, bo: isOrder(g.bo, BAT_SLOTS) ? g.bo.slice() : IDENTITY.slice() });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function versusTeams(mineBase, theirsBase, teamIds) {
  const at = id => (id ? teamIds.indexOf(id) : -1), m = at(mineBase), t = at(theirsBase);
  if ((mineBase && m < 0) || (theirsBase && t < 0) || (m >= 0 && m === t) || teamIds.length < 2) return null;
  const other = i => (i === 0 ? 1 : 0);
  return { mine: m >= 0 ? m : other(t), theirs: t >= 0 ? t : other(m >= 0 ? m : other(t)) };
}
