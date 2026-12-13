/* #1633 part 2 / part 4: the browser copy of the visitor's 球團 (`cloudball.myGuild`), kept for one player id, so the 首頁 summary names his 球團
 * without a Functions call. Written after a real GET /api/guild by 我的 (ui/site-page.js) and by guild.html (ui/guild.js); dropped on an answer
 * that says the account has no 球團. No imports: guild.html loads it without the data site's view modules. */
export const GUILD_COPY_KEY = 'cloudball.myGuild';
export const PLAYER_ID_KEY = 'cloudball.myPlayerId';   /* = MY_PLAYER_KEY of ui/site/shared.js (tests/me_summary.check.mjs holds them equal) */
const idText = v => (v == null ? '' : String(v));
export const packGuild = (g, pid) => (g && typeof g.id === 'string' && g.id && typeof g.name === 'string' && g.name && idText(pid) ? JSON.stringify({ id: g.id, name: g.name, lead: g.lead === true, pid: idText(pid) }) : '');
export function readGuild(text, pid) {
  let g = null; try { g = JSON.parse(text || 'null'); } catch (e) { g = null; }
  return g && typeof g === 'object' && typeof g.id === 'string' && g.id && typeof g.name === 'string' && g.name && idText(pid) && g.pid === idText(pid) ? { id: g.id, name: g.name, lead: g.lead === true } : null;
}
/* the server's guild object (GET /api/guild `guild`) -> { id, name, lead }; null when it has no name */
export const guildOfAnswer = g => (g && g.name ? { id: g.id, name: g.name, lead: Array.isArray(g.members) && g.members.some(m => m && m.me && m.leader) } : null);
/* what a GET /api/guild answer does to the copy: { save: text } (a 球團), { drop: true } (ok, no 球團), null (no answer, or no player id to keep it for) */
export function copyStep(body, pid) {
  if (!body || body.ok !== true) return null;
  const g = guildOfAnswer(body.guild);
  if (!g) return body.guild ? null : { drop: true };
  const t = packGuild(g, pid);
  return t ? { save: t } : null;
}
