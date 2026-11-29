/* 開打 opponents (#800 part 8, #918 part 9). Pure: no DOM, network, clock or randomness. Never official (rule 24).
 * Reads the published lock of the last nightly run (league/site/guilds/lock-<date>.json, the date comes from standings.json) and lists the guilds
 * a guild may play a friendly against. The lock carries each guild's saved starter `sp` (#918 part 10; missing or bad = slot 0).
 *   lockUrl(standings)              the lock file of the newest night, or null (no file, bad file, bad date)
 *   versusOpponents(lock, mine)     [{ id, name, base, members, sp, bo }] (bo = saved batting order #918 part 11, missing or bad = 0..8) guilds of the lock that are not `mine` ({ id, base: { id } }), sit on another base team,
 *                                   and have 1..MEMBERS_MAX members who fit a link; sorted by name (then id) */
import { GUILD_DIR } from './guild_night.js';
import { practiceMembers } from './practice_guild.js';
import { isOrder } from './guild_roster.js';

const SP_SLOTS = 5;   /* rotation slots, as functions/lib/guild.js ROTATION_SLOTS */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const BAT_SLOTS = 9;
const IDENTITY = Array.from({ length: BAT_SLOTS }, (_, i) => i);

export const lockUrl = st => (st && typeof st === 'object' && typeof st.date === 'string' && DATE_RE.test(st.date) ? `${GUILD_DIR}/lock-${st.date}.json` : null);

export function versusOpponents(lock, mine) {
  if (!lock || !Array.isArray(lock.guilds) || !mine || !mine.base) return [];
  const out = [];
  for (const g of lock.guilds) {
    if (!g || typeof g.id !== 'string' || typeof g.name !== 'string' || typeof g.base !== 'string' || g.id === mine.id || g.base === mine.base.id) continue;
    const members = practiceMembers({ members: Array.isArray(g.members) ? g.members : [] });
    if (members.length) out.push({ id: g.id, name: g.name, base: g.base, members, sp: Number.isInteger(g.sp) && g.sp >= 0 && g.sp < SP_SLOTS ? g.sp : 0, bo: isOrder(g.bo, BAT_SLOTS) ? g.bo.slice() : IDENTITY.slice() });
  }
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
