/* The roster a guild plays on (#1001 part 4). Pure: no clock, no randomness of its own, no engine, no network, no storage (rules 10, 11).
 * Old guilds (made before the owner's 2026-11-29 decision) carry a league team id as `base`: that team's 一軍 roster. A new guild carries no base
 * (`base` empty or missing): every seat is a generated stand-in (league/guild_standin.js), made from the given seed (the lock hash of the night),
 * so the same lock gives the same roster in the tool and in the browser, and a guild with 0 members still plays a full game.
 * baseFor(guild, { players, tier, teamIds, seed }) -> { bat, pit, bench } for league/guild_roster.js; an unknown non-empty base throws.
 * tierMedian(players, tier) -> the median overall of that tier (50 when it is empty): the stand-ins' level (#1001 part 7: also frozen into a 友誼賽 link). */
import { siteRoster } from './site_roster.js';
import { standinBase } from './guild_standin.js';

export const hasBase = g => typeof g.base === 'string' && g.base !== '';

export function baseFor(g, { players, tier, teamIds, seed }) {
  if (hasBase(g)) {
    if (teamIds.indexOf(g.base) < 0) throw new Error(`guild ${g.id}: unknown base team ${g.base}`);
    return siteRoster(players, g.base, tier);
  }
  return standinBase({ guildId: g.id, seed: String(seed), median: tierMedian(players, tier) });
}

export function tierMedian(players, tier) {
  const ovrs = Object.values(players || {}).filter(p => p.tier === tier).map(p => p.overall).sort((a, b) => a - b);
  return ovrs.length ? ovrs[ovrs.length >> 1] : 50;
}
