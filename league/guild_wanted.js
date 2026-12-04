/* Free market = waiting room (#1062 part 1). Pure: no DOM, network, clock or randomness; the caller says how many whole days
 * the player has been on the 自由市場. Display only (rule 10): it reads guild seat counts and never seats anyone; a join is
 * always the player's own tap (POST /api/guild/join judges the seat again).
 *
 *   A guild here = { id, name, system, members: [{ kind: 'bat' | 'pit', pos }] } (pos = fielding position or pitcher role);
 *   the player = { kind, pos }. Seats follow league/guild_seats.js (26-man roster, #1046).
 *   seatFor(guild, me)               the seat a guild has open for him: STARTER (先發) when nobody holds his position
 *                                    (a fielding position, DH among the nine starters, or his pitcher role group), BENCH (板凳)
 *                                    when his kind still has room but his spot is held, null when the guild or his kind is full.
 *   wantedBy(guilds, me)             [{ guild, seat }] of every guild with a seat for him: STARTER first, then fan guilds before
 *                                    系統工會, then 人氣 (guild.pop, whole number, missing = 0; league/guild_pop.js), then the most open
 *                                    seats of his kind, then id.
 *   recommendFor(guilds, me, days)   the 推薦球團 list: [] before RECOMMEND_AFTER_DAYS days; then up to RECOMMEND_MAX real-fan guilds
 *                                    (never a 系統工會), not full, in wantedBy order. Nothing joins without his tap. */
import { STARTER_SEATS, FIELDER_SEATS, PITCHER_SEATS, GUILD_SEATS, PITCHER_GROUPS } from './guild_seats.js';
import { BAT_POSITIONS } from './needs.js';

export const STARTER = '先發';
export const BENCH = '板凳';
export const RECOMMEND_AFTER_DAYS = 3;   /* first guess (owner: "after N days", named constant): a player still free after 3 days sees 推薦球團 */
export const RECOMMEND_MAX = 3;          /* owner: up to 3 guilds */
const DH = 'DH';

const membersOf = g => (g && Array.isArray(g.members) ? g.members.filter(m => m && (m.kind === 'bat' || m.kind === 'pit')) : []);
const roomOf = (g, kind) => { const ms = membersOf(g); return ms.length >= GUILD_SEATS ? 0 : Math.max(0, (kind === 'bat' ? FIELDER_SEATS : PITCHER_SEATS) - ms.filter(m => m.kind === kind).length); };

export function seatFor(g, me) {
  if (!me || (me.kind !== 'bat' && me.kind !== 'pit') || roomOf(g, me.kind) <= 0) return null;
  const ms = membersOf(g);
  if (me.kind === 'bat') {
    const bats = ms.filter(m => m.kind === 'bat'), field = BAT_POSITIONS.filter(p => p !== DH);
    if (field.includes(me.pos)) return bats.some(m => m.pos === me.pos) ? BENCH : STARTER;
    /* DH or no listed position: a starter when the nine are not all taken by distinct lineup spots */
    const spots = new Set(bats.map(m => m.pos).filter(p => BAT_POSITIONS.includes(p)));
    return spots.has(DH) || spots.size >= STARTER_SEATS ? BENCH : STARTER;
  }
  const group = PITCHER_GROUPS.find(x => x.roles.includes(me.pos));
  if (!group) return BENCH;
  return ms.filter(m => m.kind === 'pit' && group.roles.includes(m.pos)).length < group.seats ? STARTER : BENCH;
}

export function wantedBy(guilds, me) {
  const out = [];
  for (const g of Array.isArray(guilds) ? guilds : []) {
    if (!g || typeof g.id !== 'string') continue;
    const seat = seatFor(g, me);
    if (seat) out.push({ guild: g, seat, room: roomOf(g, me.kind) });
  }
  out.sort((a, b) => (a.seat === STARTER ? 0 : 1) - (b.seat === STARTER ? 0 : 1) || (a.guild.system ? 1 : 0) - (b.guild.system ? 1 : 0)
    || (Number(b.guild.pop) || 0) - (Number(a.guild.pop) || 0) || b.room - a.room || (a.guild.id < b.guild.id ? -1 : a.guild.id > b.guild.id ? 1 : 0));
  return out.map(({ guild, seat }) => ({ guild, seat }));
}

export const recommendFor = (guilds, me, days) => (Number.isFinite(days) && days >= RECOMMEND_AFTER_DAYS
  ? wantedBy(guilds, me).filter(w => !w.guild.system).slice(0, RECOMMEND_MAX) : []);
