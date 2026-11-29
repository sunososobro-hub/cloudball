/* 系統工會 (#800 part 5, #916): the league teams are the founding guilds (#798 "ONE system"), run by an NPC 領隊 and an NPC 總教練
 * (no fan can rename, remove, hand over or save a lineup there, so the automatic lineup plays) and placed in the top division (part 6 builds divisions).
 * A fan with no guild is placed in the one with the most open seats. Pure: no clock, no randomness, no DOM, no network, no engine. */
import { TEAMS } from './teams.js';

export const SYSTEM_PREFIX = 'sys-';
export const TOP_DIVISION = 0;                    /* division 0 = the top one; fans' own guilds start in the lowest (part 6) */
export const NPC_PREFIX = 'npc:';                 /* leader / coach of a 系統工會: never a 64-hex agent id */
export const SYSTEM_GUILDS = TEAMS.map(t => ({ id: SYSTEM_PREFIX + t.id, name: t.name, base: t.id, leader: NPC_PREFIX + t.id, coach: NPC_PREFIX + t.id, division: TOP_DIVISION }));
export const isSystemId = id => typeof id === 'string' && SYSTEM_GUILDS.some(g => g.id === id);
/* a fan guild may not take a league team's name (the 系統工會 carry them) */
export const isSystemName = name => typeof name === 'string' && SYSTEM_GUILDS.some(g => g.name === name.trim());

const fnv = s => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
/* placeFan(taken, seats, who): the 系統工會 a guildless fan joins. taken = { <guild id>: fans seated }, seats = seats per guild, who = any stable
 * text of the fan (his agent id). Most open seats first; a tie goes by an FNV hash of who + id, so fans spread and the same input gives the same guild.
 * null when every 系統工會 is full. */
export const placeFan = (taken, seats, who) => {
  let best = null, bestOpen = 0, bestH = 0;
  for (const g of SYSTEM_GUILDS) {
    const open = seats - (taken[g.id] || 0), h = fnv(`${who}:${g.id}`);
    if (open > 0 && (open > bestOpen || (open === bestOpen && h < bestH))) { best = g.id; bestOpen = open; bestH = h; }
  }
  return best;
};

/* the guild page text of a 系統工會 (#916 part 3): the roles are the NPC leader / coach (no member holds them), and what a member may not do. Pure text. */
export const SYSTEM_ROLE_NAME = '電腦（系統）';
export const systemGuildNote = '系統工會：領隊和總教練都是電腦，沒有人能改團名、移除隊員或排打序，打序由電腦自動排。你是一般隊員，隨時可以離團。';
/* name shown beside 領隊 / 總教練: a member holding the role, else the NPC (system guild) or the viewer himself (his own new guild has no player yet) */
export const roleName = (m, system, meName = '你') => (m ? (m.player ? m.player.name : meName) : (system ? SYSTEM_ROLE_NAME : meName));
