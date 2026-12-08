/* Sample answers for the GitHub Pages mirror (#1141): the mirror rebuilds on every dev merge but has no /api, so a page that
 * needs the backend draws with these few hand-written rows. Used ONLY when SITE.name === 'mirror' (`sampleOr` below); on every
 * other host the page's own api() runs as before. No network call, no state kept between page loads. Shapes follow functions/lib/agents.js
 * (publicRow, list, draw, register) and functions/lib/guild.js (mine). A GET with no sample answers like a closed API (404, no body); a write is refused with
 * why 'preview'. The one exception is the silent sign-up (POST /api/agent): the maker only shows after it, and it saves nothing. */
import { GUILD_SEATS } from '../league/guild_seats.js';
import { defaultSet, pointsUsed, AGENT_POOL } from '../league/agentset.js';
import { ODDS_SIMS, RUNS_LINES, K_LINES, RA_MAX } from '../league/odds.js';
import { freeExport } from '../league/friendly_free.js';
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
  if (p === '/api/player/claimable') return { status: 200, body: { ok: true, players: SAMPLE_CLAIMABLE } };
  if (p === '/api/player/agentset') { const set = defaultSet(SAMPLE_PLAYERS[0].kind); return { status: 200, body: { ok: true, kind: set.kind, set, pool: AGENT_POOL[set.kind], used: pointsUsed(set) } }; }
  if (p === '/api/guild' && url.searchParams.get('sample') === SAMPLE_FREE_Q) return { status: 200, body: SAMPLE_FREE_BODY() };
  if (p === '/api/guild') return { status: 200, body: { ok: true, guild: SAMPLE_GUILD, market: null, invite: null, systemGuilds: [], seats: GUILD_SEATS, nameMax: 12, colors: SAMPLE_COLORS } };
  return { status: 404, body: null };
}
/* #1141 part 2: 我的球員 (index.html#me) on the mirror shows this sample player when the browser remembers none (no sign-up is saved there) */
export const SAMPLE_ME_ID = SAMPLE_PLAYERS[0].id;
export const mirrorMyId = (site, stored) => site && site.name === 'mirror' ? stored || SAMPLE_ME_ID : stored;
/* the page's api() asks here first: a sample answer on the mirror, null everywhere else */
export const sampleOr = (site, path, opts) => site && site.name === 'mirror' ? sampleApi(path, opts) : null;
/* #1141 part 3: guild.html on the mirror shows this sample guild (shape of viewOf in functions/lib/guild.js): the sample player leads and coaches it,
 * one more sample fan and three 系統 fillers sit in it, the other seats are open, so the 領隊 tools (招募, 團名顏色, 休團, 打序) all draw.
 * Its writes (sign, autofill, style, rest, lineup, leave, ...) are refused like every other write here. */
const SAMPLE_COLORS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad'];
const member = (ref, sp, extra = {}) => ({ ref, me: false, leader: false, coach: false, ...extra, player: { name: sp.name, kind: sp.kind, ovr: sp.ovr, pos: sp.player.pos || sp.player.role } });
const filler = (ref, name, kind, ovr, pos) => ({ ref, me: false, leader: false, coach: false, npc: true, player: { name, kind, ovr, pos } });
export const SAMPLE_GUILD = {
  id: 'sample0guild', name: '樣本球團', system: false, seats: GUILD_SEATS, color: SAMPLE_COLORS[1], rest: false, base: null, created: 0,
  lineup: { batting: [0, 1, 2, 3, 4, 5, 6, 7, 8], sp: 0, saved: false },
  members: [
    member('s1', SAMPLE_PLAYERS[0], { me: true, leader: true, coach: true }),
    member('s2', SAMPLE_PLAYERS[1]),
    filler('s3', '系統・趙一壘', 'bat', 52, '1B'),
    filler('s4', '系統・錢捕手', 'bat', 50, 'C'),
    filler('s5', '系統・孫中繼', 'pit', 49, 'MR'),
  ],
};
/* #1141 part 4: the 認領 box (ui/claimbox.js) and the 經紀人 box (ui/agentset-box.js) on the mirror: two claimable sample rows (one 二軍, one 自由市場) and the
 * default 經紀人 set of the sample player (shapes of GET /api/player/claimable and /api/player/agentset). Their writes are refused like every other write. */
export const SAMPLE_CLAIMABLE = [
  { ...bat('sample-c1', '樣本・周小星', 31, '2B', { con: 50, pow: 44, eye: 51, spd: 57, arm: 49, def: 53, ovr: 50 }), free: false },
  { ...pit('sample-c2', '樣本・鄭小浪', 41, 'RP', { stuff: 52, ctrl: 50, arm: 53, ovr: 52 }) },
];
/* #1207 part 4: 預測 on the mirror. The 友誼賽 pick box shows this hand-written table (league/odds.js computeOdds shape, lines from its
 * constants) at once instead of running ODDS_SIMS engine games in a worker; nothing is locked or paid there (creditPlay skips the mirror). */
const keyed = (lines, ps) => Object.fromEntries(lines.map((l, i) => [String(l), ps[i]]));
const sampleBat = [[0.66, 0.27, 0.06], [0.63, 0.25, 0.05], [0.68, 0.36, 0.13], [0.65, 0.38, 0.16], [0.61, 0.31, 0.11], [0.58, 0.24, 0.07], [0.55, 0.2, 0.05], [0.52, 0.17, 0.04], [0.5, 0.15, 0.03]];
export const SAMPLE_ODDS = {
  sims: ODDS_SIMS, seed: 0, hash: '00000000',
  team: { win: 0.47, runsOver: keyed(RUNS_LINES, [0.56, 0.45, 0.35]) },
  bat: sampleBat.map(([hit, tb2, hr]) => ({ hit, tb2, hr })),
  sp: { kOver: keyed(K_LINES, [0.51, 0.36]), raMax: keyed(RA_MAX, [0.42, 0.58]) },
};
export const mirrorOdds = site => site && site.name === 'mirror' ? SAMPLE_ODDS : null;
/* #1307: guild.html?sample=free on the mirror shows a guildless player (自由市場, shape of GET /api/guild for an account with a player and no
 * guild seat): no guild, the 成立球團 view with his 友誼賽 box built from the `free` entry (league/friendly_free.js freeExport of the sample player). */
export const SAMPLE_FREE_Q = 'free';
const SAMPLE_FREE_BODY = () => {
  const sp = SAMPLE_PLAYERS[0];
  return { ok: true, guild: null, market: null, invite: null, systemGuilds: [], hasPlayer: true, leadGames: 0, seats: GUILD_SEATS, nameMax: 12, colors: SAMPLE_COLORS,
    free: freeExport(sp.id, { name: sp.name, kind: sp.kind, ovr: sp.ovr, pos: sp.player.pos }) };
};
