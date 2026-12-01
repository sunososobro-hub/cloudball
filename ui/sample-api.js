/* Sample answers for the GitHub Pages mirror (#1141): the mirror rebuilds on every dev merge but has no /api, so a page that
 * needs the backend draws with these few hand-written rows. Used ONLY when SITE.name === 'mirror' (`sampleOr` below); on every
 * other host the page's own api() runs as before. No network call, no state kept between page loads. Shapes follow functions/lib/agents.js
 * (publicRow, list, draw, register). A GET with no sample answers like a closed API (404, no body); a write is refused with
 * why 'preview'. The one exception is the silent sign-up (POST /api/agent): the maker only shows after it, and it saves nothing. */
export const PREVIEW_WHY = 'preview';
export const PREVIEW_NOTE = '預覽站只能看畫面，不能存。';

const bat = (id, name, num, pos, ratings) => ({ id, name, kind: 'bat', ovr: ratings.ovr, free: true, created: 0, player: { id, name, num, pos, hand: 'R', age: 21, place: 'free' }, ratings });
const pit = (id, name, num, role, ratings) => ({ id, name, kind: 'pit', ovr: ratings.ovr, free: true, created: 0, player: { id, name, num, role, throws: 'R', age: 23, place: 'free' }, ratings });
export const SAMPLE_PLAYERS = [
  bat('sample-1', '樣本・林小風', 7, 'SS', { con: 62, pow: 48, eye: 55, spd: 66, arm: 58, def: 60, ovr: 58 }),
  pit('sample-2', '樣本・陳大雲', 18, 'SP', { stuff: 64, ctrl: 57, arm: 61, ovr: 61 }),
  bat('sample-3', '樣本・王小雷', 24, 'CF', { con: 54, pow: 63, eye: 47, spd: 59, arm: 52, def: 56, ovr: 54 }),
];
const NAMES = ['樣本・張小雨', '樣本・李小雲', '樣本・黃小風', '樣本・吳小雷'];

/* (path, { method, body, key }) -> { status, body } like ui/agent.js api() */
export function sampleApi(path, { method = 'GET' } = {}) {
  const url = new URL(path, 'http://sample.invalid'), p = url.pathname;
  if (method !== 'GET') {
    if (method === 'POST' && p === '/api/agent') return { status: 200, body: { ok: true, new: false } };
    return { status: 403, body: { ok: false, why: PREVIEW_WHY } };
  }
  if (p === '/api/freeagents') return { status: 200, body: { ok: true, page: 0, sort: url.searchParams.get('sort') || 'ovr', more: false, players: SAMPLE_PLAYERS } };
  if (p === '/api/agent/draw') { const n = Math.max(0, Number(url.searchParams.get('n')) || 0); return { status: 200, body: { ok: true, n, name: NAMES[n % NAMES.length], taken: false } }; }
  if (p === '/api/player') return { status: 200, body: { ok: true, player: null } };
  return { status: 404, body: null };
}
/* #1141 part 2: 我的球員 (index.html#me) on the mirror shows this sample player when the browser remembers none (no sign-up is saved there) */
export const SAMPLE_ME_ID = SAMPLE_PLAYERS[0].id;
export const mirrorMyId = (site, stored) => site && site.name === 'mirror' ? stored || SAMPLE_ME_ID : stored;
/* the page's api() asks here first: a sample answer on the mirror, null everywhere else */
export const sampleOr = (site, path, opts) => site && site.name === 'mirror' ? sampleApi(path, opts) : null;
