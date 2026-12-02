/* #1226 part 2: the front page's newest-players list comes from a static file written by the nightly run (#1060), not from
 * GET /api/freeagents?sort=new (every visit spent one Functions request). No file, a broken file or an empty list = the caller
 * falls back to the API call. Pure: no fetch here. */
export const NEWEST_FILE = 'league/site/freeagents_new.json';
export const NEWEST_MAX_AGE_MS = 3 * 86400000; /* older than this = the nightly run stopped: use the API */
/* body = parsed JSON of NEWEST_FILE ({ made: ISO time, players: [rows as /api/freeagents] }); returns rows or null */
export function newestRows(body, now = Date.now()) {
  if (!body || !Array.isArray(body.players) || !body.players.length) return null;
  const made = Date.parse(body.made);
  if (!Number.isFinite(made) || now - made > NEWEST_MAX_AGE_MS || made - now > 86400000) return null;
  return body.players.filter(p => p && typeof p.id === 'string' && p.player && p.ratings);
}
