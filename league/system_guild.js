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

/* guildRoles(g): the guild page's 領隊 / 總教練 lines and the note under them, from a guild view (functions/lib/guild.js viewOf).
 * A 系統工會 has no member row for its NPC 領隊 / 總教練, so the page must not read the missing row as "you". `nameOf(member)` names a fan member. */
export const NPC_LEADER_TEXT = '電腦領隊';
export const NPC_COACH_TEXT = '電腦總教練';
/* #1303 part 3 (owner 2026-12-03): a 領隊 is never 總教練. A fan guild with no real person in the seat stores this marker in guilds.coach (no unique key
 * on coach, so one value serves every guild); it is never a 64-hex agent id, so no account is paid a 總教練 role for it, and it plays the automatic lineup. */
export const NPC_COACH = NPC_PREFIX + 'coach';
/* POST /api/guild/coach { ref: NPC_REF }: the 領隊 gives the seat back to the NPC (a member ref is 10 hex, so this never matches one) */
export const NPC_REF = 'npc';
export const isNpcRole = id => typeof id === 'string' && id.startsWith(NPC_PREFIX);
/* #1303 part 4: a fan guild whose 領隊 left while fans were in is led by the NPC. guilds.leader is UNIQUE, so the marker names the guild */
export const npcLeaderOf = gid => `${NPC_PREFIX}lead:${gid}`;
export const SYSTEM_NOTE = '這是系統球團：領隊和總教練由電腦擔任，打序自動排，不能改名、移除隊員或存打序。你隨時可以離團，再創自己的球團。';
export const guildRoles = (g, nameOf) => {
  if (g && g.system) return { leader: NPC_LEADER_TEXT, coach: NPC_COACH_TEXT, note: SYSTEM_NOTE };
  const who = role => g.members.find(m => m[role]);
  return { leader: g.npcLeader ? NPC_LEADER_TEXT : nameOf(who('leader')), coach: g.npcCoach ? NPC_COACH_TEXT : nameOf(who('coach')), note: '' };
};
