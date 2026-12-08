/* #627 part 3b: 認領 box on agent.html (under 建立你的球員). A fan without a player may take over an existing 系統 二軍 player instead of creating one.
 * GET /api/player/claimable lists them (the server runs league/claim.js `refusal`, so list and POST /api/player/claim cannot disagree);
 * 認領 POSTs /api/player/claim {id}. A 自由市場 player of the day-1 snapshot is listed too (#627 part 5, `player.place` 'free', tagged 自由市場). A 一軍 player is never listed (a 一軍 seat comes only by call-up on ability, #500). Display only: the
 * claimed player keeps his name, ratings, age and seat (rule 10). Phone first: one column, 44 px taps. `claimMeta` / `claimWhy` are pure,
 * exported for tests/claimbox.check.mjs. A closed server (no D1, production, offline) leaves the box empty and hidden. */
import { TEAMS } from '../league/teams.js';
import { rollsLeft } from '../league/training.js';
export const POS = { C: '捕手', '1B': '一壘手', '2B': '二壘手', '3B': '三壘手', SS: '游擊手', LF: '左外野', CF: '中外野', RF: '右外野', DH: '指定打擊' };
export const ROLE = { SP: '先發投手', MR: '中繼投手', RP: '後援投手', CL: '終結投手' };
export const HAND = { L: '左', R: '右' };
/* server reasons of POST /api/player/claim (league/claim.js REFUSED + the page's own), in the page's words */
export const CLAIM_WHY = {
  taken: '他剛被別人簽走了，換一位吧。', owned: '你已經有一位球員了。', first: '一軍球員不能認領，要靠表現被升上一軍。',
  retired: '他已經退休了，不能認領。', unknown: '找不到這位球員。', key: '帳號資料不對。', invalid: '選項有誤，請重新選。', full: '這支球隊的二軍位置滿了。', team: '球隊選擇有誤，請重新選。',
};
/* #1093 part 3: 最多還剩 N 抽 beside the age (league/training.js rollsLeft), so taking a 30+ player is a choice, not a discovery */
export const claimWhy = body => (body && CLAIM_WHY[body.why]) || '認領失敗，等一下再試。';
export const claimMeta = row => {
  const p = row.player || {}, pit = row.kind === 'pit';
  return pit ? `${ROLE[p.role] || p.role || ''}・${HAND[p.throws] || ''}投` : `${POS[p.pos] || p.pos || ''}・${HAND[p.hand] || ''}打`;
};

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* api(path, opts) -> { status, body } as ui/agent.js; isClosed(r) as there; onClaimed(row) gets the claimed player row; onPick(row) previews a row (optional) */
export function claimBox({ api, key, isClosed, onClaimed, onPick }) {
  const s = el('section', 'claimbox'), list = el('ul', 'roster claim-list'), msg = el('p', 'status'), head = el('h2', null, '或是認領一位現成的球員');
  msg.setAttribute('role', 'status'); msg.hidden = true;
  s.append(head, el('p', 'left', '這些是球隊二軍或自由市場的現成球員，名字、能力、年齡都不變，認領後從今天起算成長。一軍球員不能認領。'), list, msg);
  const say = (t, err) => { msg.textContent = t; msg.hidden = !t; msg.classList.toggle('err', !!err); };
  async function take(row, pick) {
    for (const b of list.querySelectorAll('button')) b.disabled = true; say('');
    const r = await api('/api/player/claim', { method: 'POST', body: pick && pick.value ? { id: row.id, team: pick.value } : { id: row.id }, key });
    if (r.body && r.body.ok && r.body.player) { onClaimed(r.body.player); return; }
    for (const b of list.querySelectorAll('button')) b.disabled = false;
    say(isClosed(r) ? '還沒開放。' : claimWhy(r.body), true);
  }
  function rowItem(row) {
    const p = row.player, li = el('li', 'p claim-row'), who = el('div', 'who'), take1 = el('button', 'btn claim-take', '認領');
    take1.type = 'button'; take1.setAttribute('aria-label', `認領 ${p.name}`); let pick = null;
    if (p.place === 'free') {   /* #627 part 7: a 自由市場 player may join a team's 二軍 (POST team); no choice = he stays on the 自由市場 */
      pick = el('select', 'claim-team'); pick.setAttribute('aria-label', `${p.name} 加入哪支球隊二軍`);
      for (const [v, t] of [['', '留在自由市場'], ...TEAMS.map(x => [x.id, `加入${x.name}二軍`])]) { const o = el('option', null, t); o.value = v; pick.appendChild(o); }
      pick.onclick = ev => ev.stopPropagation();
    }
    take1.onclick = ev => { ev.stopPropagation(); return take(row, pick); };
    who.append(el('b', null, p.name), el('span', 'no num', `#${p.num}`), el('span', null, claimMeta(row)), el('span', null, `${p.age} 歲`), ...(rollsLeft(p.age) !== null ? [el('span', 'rolls-left', `最多還剩 ${rollsLeft(p.age)} 抽`)] : []), ...(p.place === 'free' ? [el('span', 'tag', '自由市場')] : []), el('span', 'ovr num', `綜合 ${row.ovr}`), ...(pick ? [pick] : []), take1);
    li.appendChild(who); if (onPick) li.onclick = () => onPick(row);
    return li;
  }
  /* load once; no list (closed, error, nobody to claim) = the box stays hidden */
  s.hidden = true;
  s.load = async () => {
    const r = await api('/api/player/claimable');
    list.replaceChildren();
    if (!r.body || !r.body.ok || !Array.isArray(r.body.players) || !r.body.players.length) { s.hidden = true; return r; }
    for (const row of r.body.players) list.appendChild(rowItem(row));
    s.hidden = false; return r;
  };
  return s;
}
