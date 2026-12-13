/* Guild member season line (#804 part 4). Pure: no DOM, network, clock or randomness. Never official (rule 24).
 * The rows are the engine's own box lines of the scheduled guild games (league/guild_night.js writes them, rule 10); this file only adds them up.
 * Shard file league/site/guilds/lines/<season>/<NNN>.json = { <guild id>:<player name>: [ [night, ...LINE_COLS], ... ] }.
 *   memberKey(guildId, name)        the shard key of a member
 *   shardUrl(season, key)           'league/site/guilds/lines/<season>/<NNN>.json' of that key
 *   memberLine(shard, key)          player_stats tally of his rows (batters), or null when there is none or the shard is bad
 *   pitchLine(shard, key)           pitchTally of his pitching rows (#804 part 5: [night, ...PIT_COLS]), or null
 *   memberText(shard, key)          his line as text (pitching rows first, else batting), or GUILD_NONE
 *   nightLineText(shard, key, night) #1633 part 5: his line of ONE night as text (pitching row first, then batting, joined by a full-width space), '' when he has no row that night */
import { LINE_COLS, PIT_COLS, GUILD_DIR, shardOf } from './guild_night.js';
import { tally, lineText, pitchTally, pitchText, batGameText, pitGameText } from './player_stats.js';

export const GUILD_NONE = '球團賽：還沒出賽。';
export const memberKey = (guildId, name) => `${guildId}:${name}`;
export const shardUrl = (season, key) => `${GUILD_DIR}/lines/${season}/${String(shardOf(key)).padStart(3, '0')}.json`;
export function memberLine(shard, key) {
  const rows = shard && typeof shard === 'object' && Array.isArray(shard[key]) ? shard[key] : [];
  const ok = rows.filter(r => Array.isArray(r) && r.length === LINE_COLS.length + 1 && r.every(Number.isInteger));
  /* player_stats rows are [season, day, pa, ab, h, d, t, hr, bb, hbp, sf]; a shard row is [night, pa, ab, h, d, t, hr, bb, hbp, sf] */
  return ok.length ? tally(ok.map(r => [0, ...r])) : null;
}
export function pitchLine(shard, key) {
  const rows = shard && typeof shard === 'object' && Array.isArray(shard[key]) ? shard[key] : [];
  const ok = rows.filter(r => Array.isArray(r) && r.length === PIT_COLS.length + 1 && r.every(Number.isInteger));
  /* player_stats pitcher rows are [season, day, bf, outs, k, bb, r] */
  return ok.length ? pitchTally(ok.map(r => [0, ...r])) : null;
}
export const memberText = (shard, key) => { const p = pitchLine(shard, key); if (p) return pitchText(p); const l = memberLine(shard, key); return l ? lineText(l) : GUILD_NONE; };
export function nightLineText(shard, key, night) {
  const rows = shard && typeof shard === 'object' && Array.isArray(shard[key]) ? shard[key] : [];
  const mine = rows.filter(r => Array.isArray(r) && r[0] === night && r.every(Number.isInteger));
  const pit = mine.find(r => r.length === PIT_COLS.length + 1), bat = mine.find(r => r.length === LINE_COLS.length + 1);
  /* a shard row is [night, ...cols]; the player_stats texts read [season, day, ...cols] */
  return [pit && pitGameText([0, ...pit]), bat && batGameText([0, ...bat])].filter(Boolean).join('　');
}
