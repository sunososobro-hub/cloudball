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
 *   finalOf(ev, side)       { mine, theirs } final runs from the game's END frame (engine sc = [away, home]), or null without an END frame / side. (#1207 part 5) */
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
