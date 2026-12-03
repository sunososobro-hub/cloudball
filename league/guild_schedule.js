/* Who plays whom on a guild night (#917 part 1, #800 part 6). Pure: no DOM, network, clock, randomness or engine; never official (rule 24).
 * The caller (the nightly Node run) hands in the guilds with today's power; the files are written by league/guild_night.js, not here.
 *   guild = { id, power, rest?, idleDays? }   power = guild_power.js `all`; rest = the 領隊 pressed 休賽; idleDays = days since a member last did anything
 *   isDormant(g)                  idleDays >= DORMANT_DAYS: the guild is skipped (no game, nothing to publish), it counts as a night played-nothing
 *   divisionsOf(guilds)           active guilds (not 休賽, not dormant) sorted by power (high first, then id), cut into ceil(n / DIVISION_SIZE) divisions of
 *                                 balanced size (never above DIVISION_SIZE, never a lone guild unless it is the only one): [[id, ...], ...]
 *   seasonNights(size)            nights of one division's season: round robin (size - 1 nights, size when odd: each guild sits out one) + 1 final
 *   nightPlan({ guilds, night, rank })
 *       -> { divisions: [{ ids, kind: 'round' | 'final', games: [{ home, away }], byes: [id] }], rest: [id], dormant: [id] }
 *     night = whole number counted from the season start; a division of its own length L plays round `night % L`; the last night of it is the final
 *     between the top two of that division. rank(ids) -> ids best first (the standings); missing = the power order. A division of one has no game.
 *   #1308 part 1: with `teams` (league team ids, the 一軍 NPC rosters of the 友誼賽 pool) every active guild plays exactly one game a night: a guild the
 *     plan leaves without an opponent (bye, lone division, non-finalist on the final night) gets `npcGames: [{ guild, team }]` (sorted by guild).
 *     team = cpuTeamFor(teams, season, night, id): drawn from FNV of (season, night, guild id), never chosen; the next team in the list when the draw
 *     equals last night's, so a guild never meets one computer team twice in a row. No `teams` = no key (an old plan stays byte for byte).
 *   #1310 part 6: with `last` (the season's last night, guild_nightly.isLastNight) every division of two or more plays its final (top two by `rank`)
 *     whatever its round, so the season always ends on finals; the top division's final decides the champion (guild_night.js championOf).
 *     No `last` = the old plan byte for byte. */
import { fixtures } from './guild_night.js';

export const DIVISION_SIZE = 8;   /* #800: divisions of 8 by power */
export const DORMANT_DAYS = 14;   /* first guess: two weeks without any member action = dormant (the owner can change it) */

export const isDormant = g => Number.isFinite(g.idleDays) && g.idleDays >= DORMANT_DAYS;
const byPower = (a, b) => (b.power - a.power) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function divisionsOf(guilds) {
  const act = guilds.filter(g => !g.rest && !isDormant(g)).sort(byPower).map(g => g.id);
  const k = Math.ceil(act.length / DIVISION_SIZE), out = [];
  for (let i = 0, at = 0; i < k; i++) {
    const size = Math.floor(act.length / k) + (i < act.length % k ? 1 : 0);   /* the first `act % k` divisions take one more */
    out.push(act.slice(at, at += size));
  }
  return out;
}

const fnv = t => { let h = 0x811c9dc5; for (const c of String(t)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const drawTeam = (teams, season, night, id) => fnv(`${season}|${night}|${id}`) % teams.length;
export function cpuTeamFor(teams, season, night, id) {
  const i = drawTeam(teams, season, night, id);
  if (night > 0 && teams.length > 1 && i === drawTeam(teams, season, night - 1, id)) return teams[(i + 1) % teams.length];
  return teams[i];
}

export const seasonNights = size => (size < 2 ? 0 : (size % 2 ? size : size - 1) + 1);

export function nightPlan({ guilds, night, rank, teams, season = 0, last = false }) {
  if (!Number.isInteger(night) || night < 0) throw new Error('nightPlan: night must be a whole number >= 0');
  const power = Object.fromEntries(guilds.map(g => [g.id, g.power]));
  const divisions = divisionsOf(guilds).map(ids => {
    const L = seasonNights(ids.length);
    if (!L) return { ids, kind: 'round', games: [], byes: ids.slice() };
    const k = night % L;
    if (k === L - 1 || last === true) {
      const order = (rank ? rank(ids.slice()) : ids).filter(id => ids.includes(id)), top = order.slice(0, 2);
      return { ids, kind: 'final', games: [{ home: top[0], away: top[1] }], byes: ids.filter(id => !top.includes(id)) };
    }
    const games = fixtures(ids, k), used = new Set(games.flatMap(g => [g.home, g.away]));
    return { ids, kind: 'round', games, byes: ids.filter(id => !used.has(id)).sort() };
  });
  const cpu = Array.isArray(teams) && teams.length
    ? { npcGames: divisions.flatMap(d => d.byes).sort().map(guild => ({ guild, team: cpuTeamFor(teams, season, night, guild) })) } : {};
  return {
    divisions, ...cpu,
    rest: guilds.filter(g => g.rest && !isDormant(g)).map(g => g.id).sort(),
    dormant: guilds.filter(isDormant).map(g => g.id).sort(),
  };
}
