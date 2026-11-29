/* Guild recruiting view (#800 part 8, #918). Pure: no DOM, network, clock or randomness. Never official (rule 24), no chat, no new login.
 * The 領隊 browses the public player list (GET /api/freeagents, the same answer the free-agent page reads) and "invites" by copying a LINE
 * message that carries the guild's invite link; the player's own fan then taps the link and joins (POST /api/guild/join judges it again).
 *   RECRUIT_SHOW                 the most rows shown
 *   recruitRows(players, g, kind, opts) RECRUIT_SHOW rows { id, name, kind, ovr, pos, free, sys } of players not yet in guild `g`, best overall first;
 *                                kind 'bat' | 'pit' | anything else = both; bad rows and 系統 fillers already in a guild (`seated`) are skipped.
 *                                opts (#1001 item 5): `pos` keeps one position, `page` (0 = the first RECRUIT_SHOW) walks the rest.
 *                                free = on the 自由市場, sys = a 系統 filler (player.system): the 領隊 signs either (POST /api/guild/sign, 簽下); nobody invites them
 *   recruitPages(players, g, kind, pos)  how many pages recruitRows has for that filter (0 when nothing is left)
 *   positionsOf(players)         the positions the loaded list holds, sorted (for the position filter)
 *   inviteText(g, row, url)      the message to paste in LINE */
export const RECRUIT_SHOW = 20;
const POS_OF = p => (p && (p.pos || p.role)) || '';

const keep = (players, g, kind, pos) => {
  if (!Array.isArray(players)) return [];
  const taken = new Set(((g && g.members) || []).map(m => m && m.player && m.player.name).filter(Boolean));
  const rows = [];
  for (const r of players) {
    if (!r || typeof r !== 'object' || typeof r.name !== 'string' || !r.name || !Number.isFinite(r.ovr)) continue;
    if (r.kind !== 'bat' && r.kind !== 'pit') continue;
    if (kind && (kind === 'bat' || kind === 'pit') && r.kind !== kind) continue;
    if (taken.has(r.name) || r.seated) continue;
    const row = { id: String(r.id == null ? r.name : r.id), name: r.name, kind: r.kind, ovr: r.ovr, pos: POS_OF(r.player), free: !!r.free, sys: !!(r.player && r.player.system) };
    if (pos && row.pos !== pos) continue;
    rows.push(row);
  }
  return rows.sort((a, b) => b.ovr - a.ovr);
};
export const recruitRows = (players, g, kind, opts) => {
  const page = opts && Number.isInteger(opts.page) && opts.page > 0 ? opts.page : 0;
  return keep(players, g, kind, opts && opts.pos).slice(page * RECRUIT_SHOW, (page + 1) * RECRUIT_SHOW);
};
export const recruitPages = (players, g, kind, pos) => Math.ceil(keep(players, g, kind, pos).length / RECRUIT_SHOW);
export const positionsOf = players => [...new Set((Array.isArray(players) ? players : []).map(r => r && POS_OF(r.player)).filter(Boolean))].sort();

export const inviteText = (g, row, url) => `${row.name}，來我們的球團「${g.name}」吧！打開連結用你的球員加入：${url}`;
