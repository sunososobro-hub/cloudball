/* #1226 part 2: the front page's newest-players list reads a static file first (no Functions request, so a viral link does not spend the daily quota);
   the nightly run (#1060) writes it in the same shape as GET /api/freeagents?sort=new. Missing or malformed file = the API call, as before. */
export const NEWEST_FILE = 'league/site/newest_players.json';
const ok = r => !!r && r.ok !== false && Array.isArray(r.players);
export async function newestRows(getStatic, getApi) {
  const s = await getStatic(NEWEST_FILE).catch(() => null);
  if (ok(s)) return s.players;
  const r = await getApi('/api/freeagents?sort=new').catch(() => null);
  return r && r.ok && Array.isArray(r.players) ? r.players : [];
}
