/* 友誼賽 on return (#1634 part 3): this browser keeps each started 友誼賽 (its link and what the page knew at 開始), and the guild page draws
 * the newest one as a result card and the few before it as rows. The card data is league/friendly_result.js friendlyResultAt(link): the link
 * alone gives the game (rule 11), so a game he left early reads exactly like one he watched to the end. Display only (rules 10, 24): the
 * nightly recompute decides the payout; a 友誼賽 is never sent anywhere, so another browser has no list.
 *
 *   LOG_KEY                  localStorage key prefix + guild id: the JSON list, newest first
 *   LOG_KEEP                 games kept (the card + the rows under it)
 *   readLog(text)            the stored list, cleaned ([] for missing or bad text; a bad entry is dropped)
 *   keepGame(log, entry)     a new list with entry first (same link = replaced), cut to LOG_KEEP. entry = { link, opp, label, day, n, of, lead }:
 *                            link = the 開始 link, opp = opponent name, label = the picked 預測's label ('' = none), day = ui/day_key.js dayKey,
 *                            n = his counted game number that day (0 = this game did not count), of = counted games a day, lead = a playerless 領隊
 *   batText(b) / pitText(p)  his line in words, from friendlyResultAt's bat / pit
 *   cardOf(entry, result, o) the card's texts { title, score, verdict, line, pick, gain, turns }. o = { today, left }: today = dayKey now,
 *                            left = counted games left today as the server says (null = not known: then the entry's own of - n, same day only)
 *   rowText(entry, result)   one line of an older game
 *   resultCard(doc, card, href) / logList(doc, rows)   the DOM: div.fr-card, ul.fr-log (rows = [{ text, href }])
 *   LAST_KEY                 localStorage key of the newest 友誼賽 this browser read back (#1634 part 5): the guild page on return and
 *                            play.html at 終 write it, 我的's 上一場 tile reads it (ui/site/me_summary.js), so a game with no pick or one left
 *                            early is not 「尚無出賽」.
 *   lastFriendly(entry, r)   that record { link, mine, theirs, day, opp, line } from a kept entry and friendlyResultAt's result (null if bad)
 *   readLast(text)           the stored record, cleaned (null for missing or bad text) */
export const LOG_KEY = 'cloudball.friendlyLog.';
export const LOG_KEEP = 5;
const HREF_RE = /^play\.html\?[A-Za-z0-9_.~:%&=,+-]{1,1500}$/;   /* as ui/roll_clip.js: only a play.html link is ever stored or linked */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TEXT_MAX = 24, TURNS_MAX = 9, LINE_MAX = 80, SCORE_MAX = 99;
const text = s => (typeof s === 'string' ? s.slice(0, TEXT_MAX) : '');
const turn = (n, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : 0);

function clean(e) {
  if (!e || typeof e !== 'object' || !HREF_RE.test(String(e.link || ''))) return null;
  const of = turn(e.of, TURNS_MAX);
  return { link: e.link, opp: text(e.opp), label: text(e.label), day: DAY_RE.test(e.day) ? e.day : '', n: turn(e.n, of), of, lead: e.lead === true };
}

export function readLog(stored) {
  try { const a = JSON.parse(stored); return Array.isArray(a) ? a.map(clean).filter(Boolean).slice(0, LOG_KEEP) : []; } catch (e) { return []; }
}

export function keepGame(log, entry) {
  const e = clean(entry), rest = (Array.isArray(log) ? log : []).map(clean).filter(Boolean);
  return e ? [e, ...rest.filter(x => x.link !== e.link)].slice(0, LOG_KEEP) : rest.slice(0, LOG_KEEP);
}

const part = (n, word) => (n > 0 ? [`${n} ${word}`] : []);
export const batText = b => [`${b.ab} 打數 ${b.h} 安打`, ...part(b.hr, '全壘打'), ...part(b.rbi, '打點'), ...part(b.bb, '保送'), ...part(b.k, '三振')].join('・');
export const pitText = p => [`投 ${Math.floor(p.outs / 3)}${p.outs % 3 ? `.${p.outs % 3}` : ''} 局`, `被安打 ${p.h}`, `失 ${p.r} 分`, `三振 ${p.k}`, ...part(p.bb, '保送')].join('・');

const verdictOf = r => (r.won === true ? '勝' : r.won === false ? '敗' : '平手');
const scoreOf = r => `${r.score.mine} : ${r.score.theirs}`;
const pickWord = (e, r) => {
  if (!r.pick) return '';
  const name = e.label || r.pick.id;
  return `預測「${name}」${r.pick.hit === true ? '猜中了' : r.pick.hit === false ? '沒猜中' : '這場判定不了'}`;
};
const gainWord = r => `成長 +${r.gain.toFixed(1)}`;

export function cardOf(entry, r, { today = '', left = null } = {}) {
  const counted = entry.n > 0, sameDay = !!entry.day && entry.day === today;
  const turns = !sameDay ? null : Number.isInteger(left) && left >= 0 ? left : counted ? Math.max(0, entry.of - entry.n) : null;
  return {
    title: `上一場友誼賽${entry.opp ? `　對 ${entry.opp}` : ''}`,
    score: scoreOf(r),
    verdict: verdictOf(r),
    line: r.name ? `${r.name}　${r.pit ? pitText(r.pit) : r.bat ? batText(r.bat) : '這場沒上場'}` : '',
    pick: pickWord(entry, r) || (entry.lead ? '沒選預測，這場不算數' : '沒選預測'),
    gain: entry.lead ? (counted && r.pick && r.pick.hit === true ? '猜中：全隊加成今晚結算入帳' : '')
      : counted ? `${gainWord(r)}，今晚結算入帳` : `這場不算數${entry.of ? `（每天前 ${entry.of} 場算數）` : ''}`,
    turns: turns === null ? '' : turns > 0 ? `今天還有 ${turns} 場算數` : '今天算數的場次打完了，再打是好玩的',
  };
}

export function rowText(entry, r) {
  const pick = pickWord(entry, r);
  return [`${entry.opp ? `對 ${entry.opp}　` : ''}${scoreOf(r)} ${verdictOf(r)}`, ...(pick ? [pick] : []), ...(entry.lead ? [] : [entry.n > 0 ? gainWord(r) : '不算數'])].join('・');
}

const make = doc => (tag, cls, t) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; };
const replay = (el, href) => { const a = el('a', 'fr-replay', '看重播'); a.setAttribute('href', href); return a; };

export function resultCard(doc, card, href) {
  const el = make(doc), box = el('div', 'fr-card'), score = el('p', 'fr-score');
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', '上一場友誼賽的結果');
  score.append(el('span', 'fr-num', card.score), el('span', 'fr-verdict', card.verdict));
  box.append(el('p', 'fr-title', card.title), score, ...[card.line, card.pick, card.gain, card.turns].filter(Boolean).map(t => el('p', 'left', t)), replay(el, href));
  return box;
}

export function logList(doc, rows) {
  const el = make(doc), ul = el('ul', 'fr-log');
  for (const r of rows) { const li = el('li', null, `${r.text}　`); li.append(replay(el, r.href)); ul.append(li); }
  return ul;
}

export const LAST_KEY = 'cloudball.lastFriendly';
const runs = v => (Number.isInteger(v) && v >= 0 && v <= SCORE_MAX ? v : null);
function cleanLast(x) {
  if (!x || typeof x !== 'object' || !HREF_RE.test(String(x.link || ''))) return null;
  const mine = runs(x.mine), theirs = runs(x.theirs);
  if (mine === null || theirs === null) return null;
  return { link: x.link, mine, theirs, day: DAY_RE.test(x.day) ? x.day : '', opp: text(x.opp), line: typeof x.line === 'string' ? x.line.slice(0, LINE_MAX) : '' };
}
export function lastFriendly(entry, r) {
  if (!entry || !r || !r.score) return null;
  const line = r.name ? (r.pit ? pitText(r.pit) : r.bat ? batText(r.bat) : '') : '';
  return cleanLast({ link: entry.link, mine: r.score.mine, theirs: r.score.theirs, day: entry.day, opp: entry.opp, line });
}
export function readLast(stored) {
  try { return cleanLast(JSON.parse(stored)); } catch (e) { return null; }
}
