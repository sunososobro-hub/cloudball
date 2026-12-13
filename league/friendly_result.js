/* 友誼賽 result from its link alone (#1634 part 2). Pure: no DOM, network, clock, storage or randomness; the caller hands in the engine
 * loader and the base rosters. Display only (rules 10, 24): the engine decides the game, the nightly recompute (league/pred_hits.js) decides
 * the payout; this only reads back the game the link plays, so a finished and an abandoned friendly give the same card (rule 11).
 *
 *   friendlyResultAt(link, { load, base, turn })   link = the 開始 link (ui/guild.js: `play.html?x=..&e=..&m=..[&n=..][&pk=..][&me=..][&c=..]`)
 *       load(commit | null) -> engine (as league/friendly.js friendlyOpeningAt), base = the engine's ROSTERS, turn = { n, of } (optional:
 *       this game is turn n of `of` today). Plays the link exactly as play.html does (guildPlay, linkChoice, friendlyOpeningAt) and returns
 *       { status: 'ok' | 'none' | 'invalid' | 'unavailable', reason, result } (result null unless ok; 'none' = not a guild 友誼賽 link).
 *   resultOf(game, s)   the card data of one engine game. s = { side (0 away, 1 home: the guild), rosters (the played rosters by team
 *       index), teams ([away, home] team indices), seat (his engine id, league/practice_guild.js memberSeatId, or null), pick ({ id, p } or
 *       null), turn } -> { score: { mine, theirs }, won (true / false / null on a tie), name, bat, pit, pick, gain, turnsLeft }:
 *         name     his roster name in this game, or null (no `me=`, or no seat);
 *         bat      his batting line { ab, h, d, t, hr, rbi, bb, k } summed over every row he had (pinch hitter included), or null;
 *         pit      his pitching line { outs, h, r, bb, k, hr, bf } when he faced a batter, or null;
 *         pick     { id, p, hit } with hit as pickHit judges it on this game (null = cannot be judged: void), or null for no pick;
 *         gain     growth this game adds, in the pick cards' unit (ui/pick_box.js gain = league/predict.js oddsOf, a hit's growth over the
 *                  floor): a hit oddsOf(pay(p)), a miss 0, no pick or a void pick NO_PICK_GAIN's number (an average game's share);
 *         turnsLeft  of - n from `turn`, or null when the caller gave none.
 *   GAIN_VOID       that no-pick number (1.0). */
import { parseFriendly, friendlyOpeningAt } from './friendly.js';
import { guildPlay, memberSeatId } from './practice_guild.js';
import { linkChoice } from './friendly_choice.js';
import { gameOutcome, pickHit } from './pred_hits.js';
import { pay, oddsOf, PRED_VOID, PRED_FLOOR, PRED_GAMES } from './predict.js';

export const GAIN_VOID = oddsOf(PRED_VOID - PRED_FLOOR / PRED_GAMES);
const LINE_KEYS = ['ab', 'h', 'd', 't', 'hr', 'rbi', 'bb', 'k'];
const PIT_KEYS = ['outs', 'h', 'r', 'bb', 'k', 'hr', 'bf'];
const PICK_RE = /^([a-z][a-z0-9-]*(?:\.[0-9]+)?)\.(0?\.[0-9]+)$/;

/* `pk=` text -> { id, p } or null (same shape as ui/pick_end.js parsePick; league/ does not import ui/) */
export function pickOf(text) {
  const m = PICK_RE.exec(String(text || ''));
  if (!m) return null;
  const p = Number(m[2]);
  return p > 0 && p < 1 ? { id: m[1], p } : null;
}

const findSeat = (r, id) => (id && r ? [...(r.bat || []), ...(r.pit || []), ...(r.bench || [])].find(x => x && x.id === id) : null);

/* the game seen from the guild's side at index 0, as league/odds.js computeOdds plays it (gameOutcome's frame) */
const fromSide = (g, side) => (side === 0 ? g : {
  ...g,
  final: { ...g.final, sc: [g.final.sc[1], g.final.sc[0]] },
  stream: (g.stream || []).map(x => (x && (x.team === 0 || x.team === 1) ? { ...x, team: 1 - x.team } : x)),
  pst: g.pst ? [g.pst[1], g.pst[0]] : g.pst,
});

function gainOf(pick) {
  if (!pick || pick.hit === null) return GAIN_VOID;
  if (!pick.hit) return 0;
  try { return oddsOf(pay(pick.p)); } catch { return GAIN_VOID; }   /* a p with no fair pay is never offered: treat it as void */
}

export function resultOf(game, { side, rosters, teams, seat = null, pick = null, turn = null } = {}) {
  if (!game || !game.final || !Array.isArray(game.final.sc) || (side !== 0 && side !== 1)) throw new Error('resultOf: not an engine game or no side');
  const mine = game.final.sc[side], theirs = game.final.sc[1 - side];
  const team = Array.isArray(teams) ? teams[side] : -1, me = findSeat(rosters && rosters[team], seat), name = me ? me.name : null;
  let bat = null, pit = null;
  if (name) {
    (game.batters && game.batters[side] || []).forEach((n, i) => {
      if (n !== name) return;
      const s = game.stats[side][i];
      bat = bat || Object.fromEntries(LINE_KEYS.map(k => [k, 0]));
      for (const k of LINE_KEYS) bat[k] += s[k] || 0;
    });
    const i = (game.staff && game.staff[side] || []).findIndex(p => p && p.name === name), s = i >= 0 && game.pst && game.pst[side][i];
    if (s && s.bf > 0) pit = Object.fromEntries(PIT_KEYS.map(k => [k, s[k] || 0]));
  }
  let pk = null;
  if (pick) {
    const nine = (rosters && rosters[team] && rosters[team].bat || []).slice(0, 9), k = me ? nine.indexOf(me) : -1;
    pk = { id: pick.id, p: pick.p, hit: pickHit(pick.id, gameOutcome(fromSide(game, side)), k >= 0 ? k + 1 : null) };
  }
  const left = turn && Number.isInteger(turn.n) && Number.isInteger(turn.of) ? Math.max(0, turn.of - turn.n) : null;
  return { score: { mine, theirs }, won: mine === theirs ? null : mine > theirs, name, bat, pit, pick: pk, gain: gainOf(pk), turnsLeft: left };
}

export async function friendlyResultAt(link, { load, base, turn = null } = {}) {
  const q = new URLSearchParams(String(link || '').replace(/^[^?]*\?/, '')), x = q.get('x'), m = q.get('m');
  const no = (status, reason) => ({ status, reason, result: null });
  if (!x || !m) return no('none', 'not a guild 友誼賽 link (x= and m=)');
  const a = parseFriendly(x), gp = guildPlay(x, m, base, q.get('n'));
  if (gp.status !== 'ok') return no('invalid', gp.reason);
  const ch = q.get('c') ? linkChoice(gp.rosters, a, q.get('c')) : null, rosters = ch ? ch.rosters : gp.rosters;
  const r = await friendlyOpeningAt(x, q.get('e'), load, rosters, (ch && ch.agents) || undefined);
  if (!r.opening) return no(r.status, r.reason);
  const side = Number(/^([01])~/.exec(m)[1]);
  const result = resultOf(r.opening.game, { side, rosters, teams: [a.away, a.home], seat: memberSeatId(x, m, q.get('me')), pick: pickOf(q.get('pk')), turn });
  return { status: 'ok', reason: '', result };
}
