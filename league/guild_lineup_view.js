/* Who sits in each lineup spot and rotation slot of a guild (#1121). Pure: no clock, no randomness, no DOM, no network, no storage, no engine (rules 10, 11).
 * The saved lineup (`batting`) and the starter (`sp`) are seat numbers of the roster the guild plays on (league/guild_roster.js); a fan only knows names,
 * so this reads the same seating rule and says which member holds each seat.
 * lineupSeats(guild, base) -> { bat: [{ pos, member }] x lineup spots, sp: [{ member }] x rotation slots }, `member` = { name, ovr, pos } or null
 * (an empty seat: a stand-in or the base team's own player plays). Nothing is edited: guild and base come back unchanged. */
import { guildRoster, MEMBER_NUM_FROM } from './guild_roster.js';

export const ROTATION_SLOTS = 5;   /* as functions/lib/guild.js ROTATION_SLOTS */

export function lineupSeats(guild, base) {
  const members = (guild && guild.members) || [];
  const { roster } = guildRoster({ id: guild && guild.id, members }, base);
  const who = (now, before) => {
    if (now === before) return null;
    const m = members[now.num - MEMBER_NUM_FROM], p = m && m.player;
    return p ? { name: p.name, ovr: p.ovr, pos: p.pos } : null;
  };
  return {
    bat: roster.bat.map((p, k) => ({ pos: p.pos, member: who(p, base.bat[k]) })),
    sp: roster.pit.slice(0, ROTATION_SLOTS).map((p, k) => ({ member: who(p, base.pit[k]) })),
  };
}
