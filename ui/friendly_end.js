/* 友誼賽 result card on play.html at 終 (#1634 part 4): the same card the guild page draws on return (ui/friendly_log.js cardOf / resultCard),
 * from the game the page just played. Pure: no DOM, network, clock or randomness; the caller hands in the played game, the page's rosters and
 * what localStorage holds. Display only (rules 10, 24): the engine decided the game, the nightly recompute pays.
 *
 *   endResult(game, { search, rosters })   the card data (league/friendly_result.js resultOf) of a guild 友誼賽 link (`x=` + a guild side `m=`,
 *       no own-player `o=`), or null for any other link. rosters = the rosters the page played, by team index (play.html window.ENGINE.ROSTERS
 *       after the friendly loader put the guild teams in), so the card reads the same game friendlyResultAt(link) replays.
 *   logPairs(storage)   [[key, text]] of every LOG_KEY list in a Storage-like object ([] when it throws or is missing)
 *   findEntry(pairs, search)   the entry the guild page kept at 開始 for this game (same x, m, n, me, pk, c, e), or null (another browser, storage
 *       off, a shared link)
 *   endCard(entry, result, today)   cardOf texts. No entry = the page does not know the opponent, the pick's label or whether the game counted:
 *       no title name, the pick without its label, the growth with 「算數的場次」 and no turns line (never a guess). */
import { LOG_KEY, readLog, cardOf } from './friendly_log.js';
import { resultOf, pickOf } from '../league/friendly_result.js';
import { parseFriendly } from '../league/friendly.js';
import { memberSeatId } from '../league/practice_guild.js';

const SIDE_RE = /^([01])~/;
const KEYS = ['x', 'm', 'n', 'me', 'pk', 'c', 'e'];
const qOf = s => new URLSearchParams(String(s || '').replace(/^[^?]*\?/, ''));
const keyOf = s => { const q = qOf(s); return KEYS.map(k => q.get(k) || '').join('|'); };

export function endResult(game, { search, rosters } = {}) {
  const q = qOf(search), x = q.get('x'), m = q.get('m'), side = SIDE_RE.exec(String(m || ''));
  if (!x || !side || q.get('o') || !game || !game.final || !rosters) return null;
  const a = parseFriendly(x);
  if (!a) return null;
  return resultOf(game, { side: Number(side[1]), rosters, teams: [a.away, a.home], seat: memberSeatId(x, m, q.get('me')), pick: pickOf(q.get('pk')) });
}

export function logPairs(storage) {
  const out = [];
  try {
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (typeof k === 'string' && k.startsWith(LOG_KEY)) out.push([k, storage.getItem(k)]); }
  } catch (e) { return []; }
  return out;
}

export function findEntry(pairs, search) {
  const want = keyOf(search);
  if (!qOf(search).get('x')) return null;
  for (const [, text] of Array.isArray(pairs) ? pairs : []) { const e = readLog(text).find(x => keyOf(x.link) === want); if (e) return e; }
  return null;
}

export function endCard(entry, r, today = '') {
  if (entry) return cardOf(entry, r, { today, left: null });
  const card = cardOf({ link: '', opp: '', label: '', day: '', n: 1, of: 0, lead: false }, r, { today });
  const pick = !r.pick ? '沒選預測' : `你的預測${r.pick.hit === true ? '猜中了' : r.pick.hit === false ? '沒猜中' : '這場判定不了'}`;
  return { ...card, pick, gain: `成長 +${r.gain.toFixed(1)}，算數的場次今晚結算入帳`, turns: '' };
}
