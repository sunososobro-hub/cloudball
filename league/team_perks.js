/* Team perks (#1307 part 1): what each state of a player unlocks. Pure: no DOM, network, clock or randomness; nothing in engine/
 * (rule 10: growth is not a game outcome). Owner direction 2026-12-03: 自由市場 (no team) keeps 友誼賽 and growth; joining a team is the
 * pull. Two independent dimensions: 二軍 (`place: 'second'`, a system team farm) and a guild (any guild_members row, 系統工會 included);
 * one player may hold both (owner comment 2026-12-03 10:38).
 *
 *   perksOf({ place, inGuild, realLeader })  { friendly, growth, sweat, farmGames, report, callup, guildWar, expBonus, awaken, leaderBonus }:
 *                                  true where the state unlocks the perk. `realLeader` = his guild has a real (not NPC) 領隊; it counts
 *                                  only inside a guild. A 系統工會 seat is a guild (公會戰, 覺醒) without 領隊加成.
 *   isFree(state)                  neither 二軍 nor a guild: 自由市場.
 *   offTeamNow(player)             part 4b: true when his last credited game day (newest `bonus` cell) was off a team (growth.js teamOn
 *                                  false): the server saw no guild seat then. Old rows (no teamDays / teamSince) and players with no
 *                                  credited game stay false. Display only: it reads what the server recorded, never live membership.
 *   leaderOnNow(player)            part 4c: true when his last credited game day is a team day the server marked `leadDay` (his guild had
 *                                  a real 領隊 then, effort.js creditGame realLeader). No `leadDay` = false (a 系統工會 seat has no 領隊加成).
 *
 * Sizes (named, no raw rating boost anywhere: #1297, rules W16):
 *   FREE_GROWTH_SHARE   友誼賽 growth for a free agent, as a share of a team player's (ACTIVE_BONUS * n / EFFORT_GAMES_FULL): 1, no cut.
 *   GUILD_EXP_BONUS     the guild growth edge = league/experience.js EXP_BONUS (half a base day per nightly guild game played).
 *   AWAKEN_EVERY        覺醒 cadence = league/training.js ROLL_EVERY effort days. A crossing on an off-team day is skipped, not banked
 *                       (training.js trainDay `rollOk`, growth.js teamOn).
 *   LEADER_SMALL_FULL   領隊加成 team 小覺醒 at a full share = league/predict.js TEAM_SMALL_FULL, paid at LEADER_SHARE (#1210 rows). */
import { ROLL_EVERY } from './training.js';
import { EXP_BONUS } from './experience.js';
import { TEAM_SMALL_FULL } from './predict.js';
import { teamOn } from './growth.js';

export const FREE_GROWTH_SHARE = 1;
export const GUILD_EXP_BONUS = EXP_BONUS;
export const AWAKEN_EVERY = ROLL_EVERY;
export const LEADER_SMALL_FULL = TEAM_SMALL_FULL;
export const LEADER_SHARE = 0.5;
export const FARM_PLACE = 'second';

export const PERKS = ['friendly', 'growth', 'sweat', 'farmGames', 'report', 'callup', 'guildWar', 'expBonus', 'awaken', 'leaderBonus'];

export function perksOf({ place, inGuild, realLeader } = {}) {
  const farm = place === FARM_PLACE, guild = inGuild === true, leader = guild && realLeader === true;
  return {
    friendly: true, growth: true, sweat: true,               /* everyone with a player */
    farmGames: farm, report: farm, callup: farm,             /* 二軍: nightly games, 成績單, the only path to 一軍 */
    guildWar: guild, expBonus: guild, awaken: guild,         /* any guild seat, 系統工會 included */
    leaderBonus: leader,                                      /* only a real 領隊 pays role rows */
  };
}
export const isFree = state => { const p = perksOf(state); return !p.farmGames && !p.guildWar; };
export const lastGameDay = player => { const b = player && player.bonus && typeof player.bonus === 'object' ? player.bonus : {};
  const days = Object.keys(b).map(Number).filter(Number.isInteger); return days.length ? Math.max(...days) : null; };
export const offTeamNow = player => { if (!player || !Number.isInteger(player.teamSince)) return false; const day = lastGameDay(player);
  return day !== null && !teamOn(player, day); };
export const leaderOnNow = player => { if (!player || !Number.isInteger(player.leadDay)) return false;
  return player.leadDay === lastGameDay(player) && !offTeamNow(player); };
