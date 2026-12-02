/* #1226 part 2: the created-players list for the league site. The nightly run (#1060) may publish it as a static file
   (`{ ok: true, players: [...] }`, same shape as one /api/freeagents page); that costs no Functions request. No usable
   file (not written yet, offline, bad shape) = the API pages, as before. `get` returns parsed JSON or null. */
export const CREATED_FILE = 'league/site/created.json';
export const FA_PAGES = 5;
const usable = r => !!r && r.ok === true && Array.isArray(r.players);
export async function loadCreated(get) {
  const flat = await get(CREATED_FILE);
  if (usable(flat)) return flat.players;
  const rows = [];
  for (let pg = 0; pg < FA_PAGES; pg++) { const r = await get(`/api/freeagents?sort=new&page=${pg}`); if (!usable(r)) break; rows.push(...r.players); if (!r.more) break; }
  return rows;
}
