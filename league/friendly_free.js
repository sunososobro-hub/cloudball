/* 友誼賽 of a guildless player (#1307 part 3a, 自由市場 keeps 友誼賽 + growth). Pure: no DOM, network, clock or randomness. Display only (rule 10).
 * A player with no guild seat plays his 友誼賽 as a one-member 球團 on stand-ins (league/guild_standin.js, `base: null`), keyed by
 * FREE_GUILD_PREFIX + his pid. That id is the `guildId` of league/friendly_slate.js (same UTC+8 day + same pid = same slate), the `guild`
 * of his 預測 lock (functions/lib/agents.js GAME_SHAPE) and the key the nightly recompute (league/tools/pred_hits.mjs) finds his export
 * row under, so the browser box and the night rebuild the same game from the same inputs (rule 11).
 *
 *   freeGuildId(pid)          'free-<pid>' or null for a pid that cannot be one (the shape FREE_GUILD_RE accepts).
 *   isFreeGuildId(id)         true for a 'free-<pid>' id.
 *   freeExport(pid, player)   his one-member entry in the export shape (functions/lib/guild.js exportPage guilds[]): no base, no saved
 *                             order, starter slot 0; player = { name, kind, ovr, pos }. league/friendly_link.js exportView reads it.
 *   freeView(pid, player)     exportView(freeExport(...)): the viewOf shape friendlyLink takes, as the browser box builds it.
 *   freeMine(entry)           #1307 part 3b: GET /api/guild `free` (his freeExport entry, the same bytes the export carries) -> freeView with his one
 *                             member marked `me` (ui/guild.js 友誼賽 box: myMemberIndex 0, 汗水 credit); null for anything that is not a free entry. */
import { exportView } from './friendly_link.js';

export const FREE_GUILD_PREFIX = 'free-';
export const FREE_GUILD_RE = /^free-[a-z0-9][a-z0-9-]{0,39}$/;   /* pids are 'fa-<base36>' (league/freeagents.js); 40 chars is ample */

export const isFreeGuildId = id => typeof id === 'string' && FREE_GUILD_RE.test(id);
export const freeGuildId = pid => (isFreeGuildId(FREE_GUILD_PREFIX + pid) ? FREE_GUILD_PREFIX + pid : null);

export function freeExport(pid, player) {
  const id = freeGuildId(pid);
  if (!id || !player || typeof player.name !== 'string') return null;
  const { name, kind, ovr, pos } = player;
  return { id, name, base: null, settings: null, sp: 0, members: [{ leader: false, coach: false, player: { name, kind, ovr, pos: pos || null } }] };
}

export const freeView = (pid, player) => exportView(freeExport(pid, player));

export function freeMine(entry) {
  const v = entry && isFreeGuildId(entry.id) ? exportView(entry) : null;
  if (!v || v.members.length !== 1 || !v.members[0] || !v.members[0].player) return null;
  return { ...v, members: [{ ...v.members[0], me: true }] };
}
