/* 自由市場 tab (#335, split in #344, cards in #353, two layers in #1455 part 5): every tier-3 player as the same rows as 二軍 / 球團. Pure: data in, HTML string out.
 * Layer one = rank, name, bar with the 一軍 line, 綜合; layer two opens in place on a tap. Hash: #fa/<filter>[~<sort>][/<player id>] (filter p | b | c | if | of; old `all` reads as 投手). */
import { esc, empty, tierRows, SORTS, rivalsNow, grudgeLine, leagueOveralls, statOf, statValOf } from './shared.js';
import { row, parseSeg, segOf, lineOf, isPit, inKind, pct, BAT_FILTERS } from './minors.js';
export function view(d, myId, filter, cardId) {
  const all = tierRows(d, 3);
  if (!all.length) return empty('自由市場目前沒有人。');
  const base = '#fa', sg = parseSeg(filter), myP = cardId != null && d.players[cardId] && d.players[cardId].tier === 3 ? d.players[cardId] : null;
  /* a link to one player opens him even when the filter would hide him: the filter follows his kind */
  const f = myP && !inKind(myP, sg.f) ? (isPit(myP) ? 'p' : 'b') : sg.f, role = f === 'p' ? 'p' : 'b';
  const pits = all.filter(([, p]) => isPit(p)).length, bats = all.length - pits, val = statValOf(d);
  let shown = all.filter(([, p]) => inKind(p, f));
  if (sg.sort) { const v = ([id, p]) => val(id, p, sg.sort); shown = shown.slice().sort((a, b) => { const x = v(a), y = v(b); return (x == null) - (y == null) || (x == null ? 0 : sg.sort === 'ra9' ? x - y : y - x); }); }
  const o = { base, seg: segOf(f, sg.sort, ''), openId: cardId, myId, overalls: leagueOveralls(d), stat: statOf(d), grudge: grudgeLine(d, rivalsNow(d), cardId) };
  const sorts = SORTS.filter(([k]) => k === 'ovr' || (role === 'p' ? ['ip', 'ra9', 'k'] : ['avg', 'h', 'hr']).includes(k));
  const active = (f !== 'p' && f !== 'b' ? 1 : 0) + (sg.sort ? 1 : 0);
  const panel = `<details class="fl2"${active ? ' open' : ''}><summary>篩選${active ? `<i class="num">${active}</i>` : ''}</summary>`
    + (role === 'b' ? `<nav class="flt" aria-label="位置篩選">${BAT_FILTERS.map(([k, label]) => `<a href="${base}/${esc(segOf(k, sg.sort, ''))}" aria-current="${k === f}">${label}</a>`).join('')}</nav>` : '')
    + `<nav class="flt srt" aria-label="排序">${sorts.map(([k, label]) => `<a href="${base}/${esc(segOf(f, k === 'ovr' ? '' : k, ''))}" aria-current="${k === (sg.sort || 'ovr')}">${k === 'ovr' ? '綜合' : label}</a>`).join('')}</nav></details>`;
  const ctl = `<div class="mn-ctl"><nav class="seg" aria-label="投手或野手"><a href="${base}/${esc(segOf('p', role === 'p' ? sg.sort : '', ''))}" aria-current="${role === 'p'}">投手<i class="num">${pits}</i></a><a href="${base}/${esc(segOf('b', role === 'b' ? sg.sort : '', ''))}" aria-current="${role === 'b'}">野手<i class="num">${bats}</i></a></nav>${panel}</div>`;
  const lines = new Set(shown.map(([, p]) => lineOf(d, p)).filter(x => x != null));
  const ax = lines.size === 1 ? `<b style="--line:${pct([...lines][0]).toFixed(1)}%">一軍線 ${[...lines][0]}</b>` : lines.size ? '<b class="all">黑線 = 他那個位置的一軍線</b>' : '';
  const list = shown.length ? `<div class="mn-scale"><span>綜合</span><span class="ax">${ax}</span></div><ul class="mn-list">${shown.map(([id, p], i) => row(d, id, p, i, o)).join('')}</ul><p class="mn-foot">點一列看球卡</p>` : empty('這個位置沒有人。');
  return `<section class="mn" aria-label="自由市場">${ctl}${list}</section>`;
}
