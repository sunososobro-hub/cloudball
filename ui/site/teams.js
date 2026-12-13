/* 球團 tab (#335, split in #344, cards in #343): four team cards at a glance (logo, record, 王牌, 主砲, strength); tap a card to open its 一軍 roster below, tap again to close.
 * Pure: data in, HTML string out. The open team comes from the URL hash (#teams/<id>), so a card is a plain link and no state lives here.
 * Ace, top bat and strength are display summaries of the published ratings (best `overall`, mean `overall`); nothing here decides a game (rule 10). */
import { esc, safeUrl, empty, byOverall, SORTS, teamName, rivalsNow, grudgeLine, nemesisLine, leagueOveralls, statOf, statValOf } from './shared.js';
import { row, parseSeg, segOf, lineOf, isPit, inKind, pct } from './minors.js';
const BAT_FILTERS = [['b', '全部野手'], ['c', '捕手'], ['if', '內野手'], ['of', '外野手']];
const rosterOf = (d, t) => byOverall((t.roster || []).filter(id => d.players[id]).map(id => [id, d.players[id]]));
const star = (rows, role, label) => {
  const top = rows.find(([, p]) => p.role === role);
  return `<div><dt>${label}</dt><dd>${top ? `${esc(top[1].name)}${top[1].num != null ? ` <span class="no">#${esc(top[1].num)}</span>` : ''}` : '—'}</dd></div>`;
};
const strength = rows => (rows.length ? esc((rows.reduce((s, [, p]) => s + (Number(p.overall) || 0), 0) / rows.length).toFixed(1)) : '—');
function card(d, t, open, rv) {
  const rows = rosterOf(d, t);
  const rec = t.record ? `${esc(t.record.w)} 勝 ${esc(t.record.l)} 敗` : '';
  const logo = safeUrl(t.logo) ? `<img class="lg" src="${esc(safeUrl(t.logo))}" alt="" width="48" height="48">` : '';
  /* the open card links back to #teams (tap again closes); the others link to their own roster */
  return `<a class="tc" href="#teams${open ? '' : '/' + encodeURIComponent(t.id)}" aria-expanded="${open}" data-team="${esc(t.id)}"><header>${logo}<span class="nm"><b>${esc(t.name)}</b><small>${esc(t.city || '')}</small></span></header><p class="rec num">${rec}</p><dl>${star(rows, 'P', '王牌')}${star(rows, 'B', '主砲')}<div><dt>戰力</dt><dd class="num">${strength(rows)}</dd></div></dl>${nemesisLine(d, rv, t.id)}</a>`;
}
/* hash: #teams/<team id>/<filter>/<player id>; the filter and the open card belong to the open team's roster */
export function view(d, myId, openId, filter, cardId) {
  if (!d.teams.length) return empty('還沒有球團資料。');
  const open = d.teams.find(t => t.id === openId), rv = rivalsNow(d);
  let roster = '';
  if (open) {
    const all = rosterOf(d, open), base = '#teams/' + encodeURIComponent(open.id);
    const sg = parseSeg(filter), myP = cardId != null && all.some(([id]) => id === cardId) ? d.players[cardId] : null;
    /* a link to one player (old `all` links, a shared link) opens him even when the filter would hide him: the filter follows his kind */
    const f = myP && !inKind(myP, sg.f) ? (isPit(myP) ? 'p' : 'b') : sg.f, role = f === 'p' ? 'p' : 'b';
    const pits = all.filter(([, p]) => isPit(p)).length, bats = all.length - pits;
    let shown = all.filter(([, p]) => inKind(p, f));
    const stat = statOf(d), val = statValOf(d);
    if (sg.sort) { const v = ([id, p]) => val(id, p, sg.sort); shown = shown.slice().sort((a, b) => { const x = v(a), y = v(b); return (x == null) - (y == null) || (x == null ? 0 : sg.sort === 'ra9' ? x - y : y - x); }); }
    else if (f === 'p') shown = shown.slice().sort((a, b) => (a[1].pos === 'SP' ? 0 : 1) - (b[1].pos === 'SP' ? 0 : 1));
    const o = { base, seg: segOf(f, sg.sort, ''), openId: cardId, myId, overalls: leagueOveralls(d), stat, grudge: grudgeLine(d, rv, cardId) };
    const sorts = SORTS.filter(([k]) => k === 'ovr' || (role === 'p' ? ['ip', 'ra9', 'k'] : ['avg', 'h', 'hr']).includes(k));
    const active = (f !== 'p' && f !== 'b' ? 1 : 0) + (sg.sort ? 1 : 0);
    const panel = `<details class="fl2"${active ? ' open' : ''}><summary>篩選${active ? `<i class="num">${active}</i>` : ''}</summary>`
      + (role === 'b' ? `<nav class="flt" aria-label="位置篩選">${BAT_FILTERS.map(([k, label]) => `<a href="${base}/${esc(segOf(k, sg.sort, ''))}" aria-current="${k === f}">${label}</a>`).join('')}</nav>` : '')
      + `<nav class="flt srt" aria-label="排序">${sorts.map(([k, label]) => `<a href="${base}/${esc(segOf(f, k === 'ovr' ? '' : k, ''))}" aria-current="${k === (sg.sort || 'ovr')}">${k === 'ovr' ? '綜合' : label}</a>`).join('')}</nav></details>`;
    const ctl = `<div class="mn-ctl"><nav class="seg" aria-label="投手或野手"><a href="${base}/${esc(segOf('p', role === 'p' ? sg.sort : '', ''))}" aria-current="${role === 'p'}">投手<i class="num">${pits}</i></a><a href="${base}/${esc(segOf('b', role === 'b' ? sg.sort : '', ''))}" aria-current="${role === 'b'}">野手<i class="num">${bats}</i></a></nav>${panel}</div>`;
    const lines = new Set(shown.map(([, p]) => lineOf(d, p)).filter(x => x != null));
    const ax = lines.size === 1 ? `<b style="--line:${pct([...lines][0]).toFixed(1)}%">一軍線 ${[...lines][0]}</b>` : lines.size ? '<b class="all">黑線 = 他那個位置的一軍線</b>' : '';
    const list = shown.length ? `<div class="mn-scale"><span>綜合</span><span class="ax">${ax}</span></div><ul class="mn-list">${shown.map(([id, p], i) => row(d, id, p, i, o)).join('')}</ul><p class="mn-foot">點一列看球卡</p>` : empty('這個位置沒有人。');
    roster = `<section class="team mn" aria-label="${esc(teamName(d, open.id))}一軍"><h2>${esc(open.name)} 一軍<small>${all.length} 人</small></h2>${all.length ? ctl + list : empty('一軍名單是空的。')}</section>`;
  }
  return `<div class="cards">${d.teams.map(t => card(d, t, t === open, rv)).join('')}</div>${roster}`;
}
