/* 預測 end-of-game line (#1207 part 4, #1200 T5). Pure: no DOM, network, clock or randomness. Display only (rule 10): the engine
 * decides the game and the nightly recompute (#1208) decides the payout; this only words what the viewer sees at the end.
 *
 *   pickParam(choice)       `<id>.<p>` for the play.html link (`pk=`), or '' for no pick / a choice without id and p.
 *   parsePick(text)         { id, p } from that text, or null (bad id characters, p outside 0..1).
 *   judge(id, score)        score = { mine, theirs } final runs. true / false for the team picks (win, lose, runs-over-L, runs-under-L),
 *                           null for the picks about one player (the nightly recompute reads those; this page does not guess).
 *   endLine(pick, score)    the one line shown after the game: hit / miss (team picks) or just the pick (player picks), then 「今晚結算入帳」.
 *                           No pick = ''. A tie on win / lose = a miss (no winner to match); the game itself has no ties in the league.
 *   sideOf(m)               the guild's side of the play.html `m=` param (league/practice_guild.js `<side>~<member>...`): 0 away, 1 home, or null.
 *   lastRecord(pick, score) / lastText(rec)   (#1449 part 2, F3) what play.html keeps at 終 under LAST_PICK_KEY and the one line 我的 shows on return.
 *   finalOf(ev, side)       { mine, theirs } final runs from the game's END frame (engine sc = [away, home]), or null without an END frame / side. (#1207 part 5)
 *   pickEntry(search)       (#1449 part 4, F4) the entry buttons of a 預測 game (`x=` + a valid `pk=` + a guild side `m=`): highlights first, so the
 *                           result does not wait behind an hour of game; null for any other link (the page keeps its usual buttons).
 *   resultShown(bin, hlDone) the end line shows once the scorebug says 終 or the highlights reel reached its end card. */
const ID = /^[a-z][a-z0-9-]{0,31}(\.[0-9]{1,2})?$/;

export const pickParam = c => (c && typeof c.id === 'string' && ID.test(c.id) && typeof c.p === 'number' && Number.isFinite(c.p) && c.p > 0 && c.p < 1 ? `${c.id}.${Math.round(c.p * 1e4) / 1e4}` : '');

export function parsePick(text) {
  const m = /^([a-z][a-z0-9-]*(?:\.[0-9]+)?)\.(0?\.[0-9]+|0|1)$/.exec(String(text || ''));
  if (!m) return null;
  const p = Number(m[2]);
  return p > 0 && p < 1 ? { id: m[1], p } : null;
}

export function judge(id, score) {
  const a = score && score.mine, b = score && score.theirs;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (id === 'win') return a > b;
  if (id === 'lose') return a < b;
  const m = /^runs-(over|under)-(\d+(?:\.\d+)?)$/.exec(id);
  if (m) return m[1] === 'over' ? a + b > Number(m[2]) : a + b < Number(m[2]);
  return null;
}

const LABEL = { win: '勝', lose: '敗' };
export function endLine(pick, score) {
  if (!pick) return '';
  const hit = judge(pick.id, score), what = LABEL[pick.id] || (/^runs-/.test(pick.id) ? '總分' : '你的預測');
  return `${hit === true ? `預測${what}：猜中了。` : hit === false ? `預測${what}：這場沒猜中。` : `你的預測：${what}，看你的球員今晚的表現。`}今晚結算入帳。`;
}

export function sideOf(m) {
  const x = /^([01])~/.exec(String(m || ''));
  return x ? Number(x[1]) : null;
}

export function finalOf(ev, side) {
  if (!Array.isArray(ev) || (side !== 0 && side !== 1)) return null;
  const end = ev.findLast(e => e && e.k === 'END'), sc = end && end.s1 && end.s1.sc;
  if (!Array.isArray(sc) || !Number.isFinite(sc[0]) || !Number.isFinite(sc[1])) return null;
  return { mine: sc[side], theirs: sc[1 - side] };
}

/* #1449 part 2 (F3): the last finished pick, kept by this browser so 我的 can answer 「猜中了嗎」 on return. Display only (rule 10): the payout and the
 * growth are the nightly recompute's, so the line says 今晚結算 and never a number it does not know. */
export const LAST_PICK_KEY = 'cloudball.lastPick';
export function lastRecord(pick, score) {
  if (!pick || !score || !Number.isFinite(score.mine) || !Number.isFinite(score.theirs)) return null;
  return { id: pick.id, hit: judge(pick.id, score), mine: score.mine, theirs: score.theirs };
}
export function lastText(rec) {
  if (!rec || typeof rec.id !== 'string' || !Number.isFinite(rec.mine) || !Number.isFinite(rec.theirs)) return '';
  const what = LABEL[rec.id] || (/^runs-/.test(rec.id) ? '總分' : '你的預測');
  return `上一場友誼賽 ${rec.mine} : ${rec.theirs}　${rec.hit === true ? `預測${what}：猜中了` : rec.hit === false ? `預測${what}：沒猜中` : `${what}：看你的球員的表現`}，成長今晚結算。`;
}

/* #1449 part 4 (F4): a pick game opens on the highlights with the result at their end; the full game is the second button. */
export function pickEntry(search) {
  const q = new URLSearchParams(String(search || ''));
  if (!q.get('x') || q.get('hl') || !parsePick(q.get('pk')) || sideOf(q.get('m')) === null) return null;
  return { hl: '看精華和結果', full: '看完整比賽' };
}
export const resultShown = (bin, hlDone) => bin === '終' || hlDone === true;
