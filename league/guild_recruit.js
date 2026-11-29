/* Guild recruiting view (#800 part 8, #918). Pure: no DOM, network, clock or randomness. Never official (rule 24), no chat, no new login.
 * The 領隊 browses the public player list (GET /api/freeagents, the same answer the free-agent page reads) and "invites" by copying a LINE
 * message that carries the guild's invite link; the player's own fan then taps the link and joins (POST /api/guild/join judges it again).
 *   RECRUIT_SHOW                 the most rows shown
 *   recruitRows(players, g, kind) up to RECRUIT_SHOW rows { id, name, kind, ovr, pos, free, sys } of players not yet in guild `g`, best overall first;
 *                                kind 'bat' | 'pit' | anything else = both; bad rows and 系統 fillers already in a guild (`seated`) are skipped;
 *                                sys = a 系統 filler (player.system): the 領隊 signs him (POST /api/guild/sign, #1040), nobody can invite him
 *   inviteText(g, row, url)      the message to paste in LINE */
export const RECRUIT_SHOW = 20;
const POS_OF = p => (p && (p.pos || p.role)) || '';

export function recruitRows(players, g, kind) {
  if (!Array.isArray(players)) return [];
  const taken = new Set(((g && g.members) || []).map(m => m && m.player && m.player.name).filter(Boolean));
  const rows = [];
  for (const r of players) {
    if (!r || typeof r !== 'object' || typeof r.name !== 'string' || !r.name || !Number.isFinite(r.ovr)) continue;
    if (r.kind !== 'bat' && r.kind !== 'pit') continue;
    if (kind && (kind === 'bat' || kind === 'pit') && r.kind !== kind) continue;
    if (taken.has(r.name) || r.seated) continue;
    rows.push({ id: String(r.id == null ? r.name : r.id), name: r.name, kind: r.kind, ovr: r.ovr, pos: POS_OF(r.player), free: !!r.free, sys: !!(r.player && r.player.system) });
  }
  return rows.sort((a, b) => b.ovr - a.ovr).slice(0, RECRUIT_SHOW);
}

export const inviteText = (g, row, url) => `${row.name}，來我們的球團「${g.name}」吧！打開連結用你的球員加入：${url}`;
