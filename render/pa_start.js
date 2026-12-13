/* render/pa_start.js: where one player's turns start in a replayed game (#804 part 8, 看他的打席). Pure, no three.js, no DOM.
 * Content only (rule 10): it reads the recorded frames and the record's own rosters, never changes the game.
 * A batter's plate appearance starts at a pitch frame whose batter is him and whose previous pitch frame ended a PA (`pa`),
 * belonged to another lineup slot, or does not exist. Pinch hitters count (render/lineup.js follows the substitutions).
 * A pitcher's turn is the first pitch he throws in each half inning.
 *
 * `rosters` is the record's `opts.rosters` (indexed by team, null = engine default) and `teams` the record's two teams (away, home).
 *   paStarts(game, rosters, id, teams) -> [{ i, t }]  frame index and seek time (PA_LEAD_S before the pitch), in game order
 *   paJump(game, rosters, id, teams)   -> { i, t, n, note } for the first one, or null (bad id, not in the game) */
import { lineupsByFrame } from './lineup.js';

export const PA_LEAD_S = 1.5;            /* s of the batter walking up before the first pitch */
export const PA_ID_RE = /^[A-Za-z0-9_:-]{1,40}$/;   /* `:` = a guild member's seat id, `practice-<team>:<n>` (#1299 part c) */
export const PA_PARAM = 'p';
export const paLink = (href, id) => `${href}${href.includes('?') ? '&' : '?'}${PA_PARAM}=${encodeURIComponent(id)}`;

const pitcherOf = (rosters, e) => { const R = rosters && rosters[e.pit[0]]; return R && Array.isArray(R.pit) ? R.pit[e.pit[1]] : undefined; };

const sides = (rosters, teams) => (Array.isArray(teams) && teams.length === 2 ? teams : [0, 1]).map(t => rosters[t] || null);

export function paStarts(game, all, id, teams) {
  if (!game || !Array.isArray(game.ev) || !Array.isArray(all) || !PA_ID_RE.test(String(id || ''))) return [];
  const rosters = sides(all, teams), L = lineupsByFrame(game.ev, game.stream, rosters), out = [];
  let prev = null;
  game.ev.forEach((e, i) => {
    if (e.k !== 'P' || !e.bat || !e.pit) return;
    const b = L.batterOf(e), p = pitcherOf(rosters, e), half = e.s0 ? `${e.s0.inn}-${e.s0.half}` : '';
    const newPa = !prev || prev.e.pa || prev.e.bat[0] !== e.bat[0] || prev.e.bat[1] !== e.bat[1];
    const newHalf = !prev || prev.half !== half || pitcherOf(rosters, prev.e) !== p;
    if ((b && b.id === id && newPa) || (p && p.id === id && newHalf)) out.push({ i, t: Math.max(0, e.t - PA_LEAD_S) });
    prev = { e, half };
  });
  return out;
}

export function paJump(game, all, id, teams) {
  const s = paStarts(game, all, id, teams);
  if (!s.length) return null;
  const pit = sides(all, teams).some(R => R && Array.isArray(R.pit) && R.pit.some(q => q && q.id === id));
  return { ...s[0], n: s.length, note: pit ? `從他上場投球開始（${s.length} 個半局）` : `從他的第 1 個打席開始（共 ${s.length} 個）` };
}

/* #1299 part c: his highlight clip (友誼賽 result card, play.html `&hl=<id>`). Content only (rule 10, rule 12): the recorded
 * events decide what is shown. One segment per plate appearance he ended as the batter, or per batter he faced as the pitcher:
 * the pitch that ended it (`pa`), CLIP_LEAD_S before it to CLIP_TAIL_S after the play (a long play is followed at most
 * CLIP_PLAY_MAX). The clip is capped at HL_MAX_SEC: over the cap the plays that scored or struck out go first, then game order;
 * the kept segments play in game order (overlapping ones merge). Same shape as render/highlights.js segments, so render/game.js plays both.
 *   paClipSegments(game, rosters, id, teams) -> [{ start, end, plays: [i], first: i }]  ([] for a bad id or a player not in the game) */
export const HL_MAX_SEC = 60;            /* s: the whole clip, at most (#1299: a 30-60 s extra after the instant result) */
export const CLIP_LEAD_S = 2;            /* s before the deciding pitch (pitcher set, batter in the box) */
export const CLIP_TAIL_S = 1.5;          /* s after the play ends */
export const CLIP_PLAY_MAX = 12;         /* s: a long play (a home-run trot) is followed at most this long */
export const HL_CLIP_PARAM = 'hl';
export const clipLink = (href, id) => `${href}${href.includes('?') ? '&' : '?'}${HL_CLIP_PARAM}=${encodeURIComponent(id)}`;
/* the result card's 「看他的精華」 link (#1299 part c): the page's own query (location.search) with any earlier `hl=` / `p=` dropped and
 * `hl=<id>` added, the other params kept as written (same game, rule 11). '' for a bad id. */
export function clipSearch(search, id) {
  if (!PA_ID_RE.test(String(id || ''))) return '';
  const drop = new RegExp(`^(${HL_CLIP_PARAM}|${PA_PARAM})(=|$)`);
  const keep = String(search || '').replace(/^\?/, '').split('&').filter(s => s && !drop.test(s));
  return `?${[...keep, `${HL_CLIP_PARAM}=${encodeURIComponent(id)}`].join('&')}`;
}

const struckOut = e => /三振/.test(e.desc || '');
const rank = e => (e.runs > 0 || struckOut(e) ? 0 : 1);

export function paClipSegments(game, all, id, teams) {
  if (!game || !Array.isArray(game.ev) || !Array.isArray(all) || !PA_ID_RE.test(String(id || ''))) return [];
  const rosters = sides(all, teams), L = lineupsByFrame(game.ev, game.stream, rosters), dur = game.dur || Infinity, segs = [];
  game.ev.forEach((e, i) => {
    if (e.k !== 'P' || !e.pa || !e.bat || !e.pit) return;
    const b = L.batterOf(e), p = pitcherOf(rosters, e);
    if (!((b && b.id === id) || (p && p.id === id))) return;
    const start = Math.max(0, e.t - CLIP_LEAD_S), end = Math.min(dur, e.t + Math.min(e.d || 0, CLIP_PLAY_MAX) + CLIP_TAIL_S);
    segs.push({ start, end, plays: [i], first: i, r: rank(e) });
  });
  let left = HL_MAX_SEC;
  const keep = new Set();
  for (const s of segs.slice().sort((a, b) => a.r - b.r || a.first - b.first)) {
    const len = s.end - s.start;
    if (len <= left) { keep.add(s); left -= len; }
  }
  const out = [];
  for (const s of segs) {
    if (!keep.has(s)) continue;
    const prev = out[out.length - 1];
    if (prev && s.start <= prev.end) { prev.end = Math.max(prev.end, s.end); prev.plays.push(s.first); }
    else out.push({ start: s.start, end: s.end, plays: [s.first], first: s.first });
  }
  return out;
}
