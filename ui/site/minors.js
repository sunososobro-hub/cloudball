/* 二軍 tab (#335, split in #344, cards in #353, two layers in #1455): the tier-2 players of ONE team at a time as rows. Pure: data in, HTML string out.
 * Layer one = rank, name, a bar on one 40-80 scale with a mark at the 一軍 line, the 綜合 number. Layer two opens in place on a tap (one at a time): ball card, facts, season numbers.
 * Hash: #minors/<filter>[~<sort>][@<team id>][/<player id>]. filter: p 投手 | b 野手 | c 捕手 | if 內野手 | of 外野手 (all = old link, reads as 投手). `@-` = the players with no team.
 * The 一軍 line is the call-up rule's own number (league/callup.js weakestAt: the lowest 綜合 among the 一軍 starters at his position), so every row has the line of his position. */
import { esc, empty, teamOf, tierRows, logoImg, teamCss, pos, filterOf, sortOf, SORTS, ABILITY_LABEL, PITCH_TAG, rivalsNow, grudgeLine, leagueOveralls, badgeOf, statOf, statValOf } from './shared.js';
import { weakestAt, slotPos } from '../../league/callup.js'; /* rule 9: display only */
import { temperOf } from '../../league/temper.js';

export const BAR_LO = 40, BAR_HI = 80;   /* one scale for the whole page */
export const pct = v => Math.max(0, Math.min(100, ((Number(v) || 0) - BAR_LO) / (BAR_HI - BAR_LO) * 100));
export const BAT_FILTERS = [['b', '全部野手'], ['c', '捕手'], ['if', '內野手'], ['of', '外野手']];
const POS_GROUP = { C: 'c', '1B': 'if', '2B': 'if', '3B': 'if', SS: 'if', LF: 'of', CF: 'of', RF: 'of' };
const KEYS = { P: ['stuff', 'ctrl', 'arm'], B: ['con', 'pow', 'eye', 'spd', 'arm'] };
const labelOf = (p, k) => (p.role === 'P' && k === 'arm' ? '體力' : ABILITY_LABEL[k] || k);
const SIDE = { L: '左', R: '右', S: '左右' };
/* `p`, `b`, `c`, `if`, `of`; anything else (the old `all`, junk) = 投手 */
const kindOf = f => (['p', 'b', 'c', 'if', 'of'].includes(f) ? f : 'p');
export const isPit = p => p.role === 'P' || (!p.role && !!PITCH_TAG[p.pos]);
export const inKind = (p, k) => (k === 'p' ? isPit(p) : !isPit(p) && (k === 'b' || POS_GROUP[p.pos] === k));
/* the hash segment `<filter>[~<sort>][@<team>]` -> its three parts */
export function parseSeg(raw) {
  const m = /^([^~@]*)(?:~([^@]*))?(?:@(.*))?$/.exec(String(raw ?? ''));
  const f = m[1] === 'b' ? 'b' : kindOf(filterOf(m[1]));
  return { f, sort: sortOf(`${f === 'b' ? 'all' : f}~${m[2] ?? ''}`), team: m[3] ?? '' };
}
export const segOf = (f, sort, team) => f + (sort ? '~' + sort : '') + (team !== '' && team != null ? '@' + team : '');

export const lineOf = (d, p) => { const w = weakestAt(d.players, slotPos(p)); return Number.isFinite(w) ? w : null; };
/* `o.base` = the tab's hash prefix (default #minors; 球團 passes #teams/<team>), so 球團 (一軍) shares these rows (#1455 part 3) */
export function row(d, id, p, i, o) {
  const line = lineOf(d, p), open = id === o.openId, href = `${o.base || '#minors'}/${o.seg}${open ? '' : '/' + encodeURIComponent(id)}`;
  const tags = (p.system !== true && 'place' in p ? '<em>真人</em>' : '') + (id === o.myId ? '<em>你的</em>' : '');
  const style = `--w:${pct(p.overall).toFixed(1)}%${line == null ? '' : `;--line:${pct(line).toFixed(1)}%`}`;
  return `<li class="mr${open ? ' open' : ''}" data-id="${esc(id)}"><a class="r" href="${esc(href)}" aria-expanded="${open}"><span class="k num">${i + 1}</span><span class="n"><b class="nm">${esc(p.name)}</b>${badgeOf(p, o.overalls)}${tags}</span><span class="bar${line == null ? ' nl' : ''}" style="${style}"><u></u></span><span class="v num">${esc(p.overall)}</span></a>${open ? more(d, id, p, line, o) : ''}</li>`;
}
export function more(d, id, p, line, o) {
  const abil = KEYS[isPit(p) ? 'P' : 'B'].filter(k => p.abilities && p.abilities[k] != null);
  const gap = line == null ? '該位置一軍沒有人' : p.overall >= line ? '已過一軍線' : `離一軍線還差 ${line - p.overall}`;
  const facts = [pos(p), SIDE[p.hand] ? SIDE[p.hand] + (isPit(p) ? '投' : '打') : '', p.age != null ? `${esc(p.age)} 歲` : '', gap].filter(Boolean);
  return `<div class="more"><div class="bc"><div class="pic" style="--tc:${teamCss(p.team)}">${p.num != null ? `<b class="no num">#${esc(p.num)}</b>` : ''}<span class="ov num">${esc(p.overall)}</span><small>綜合</small></div>`
    + `<dl class="ab2">${abil.map(k => `<dt>${esc(labelOf(p, k))}</dt><dd class="b" style="--w:${Math.max(0, Math.min(100, Number(p.abilities[k]) || 0))}%"></dd><dd class="n num">${esc(p.abilities[k])}</dd>`).join('') || '<dt>能力</dt><dd class="n">—</dd>'}</dl></div>`
    + `<p class="facts">${facts.map(x => `<span>${x}</span>`).join('')}</p>${o.stat ? o.stat(id, p) : ''}<p class="tmp">脾氣 <b>${esc(temperOf({ id, temper: p.temper }))}</b></p>${o.grudge}</div>`;
}
export function view(d, myId, filter, cardId) {
  const withPlayers = d.teams.map(t => [t, tierRows(d, 2, t.id)]).filter(([, r]) => r.length);
  const orphans = tierRows(d, 2).filter(([, p]) => !teamOf(d, p.team));
  if (!withPlayers.length && !orphans.length) return empty('二軍目前沒有人。球員被安排進二軍後會出現在這裡。') + d.teams.map(t => `<section class="team"><h2><span>${esc(t.name)}</span></h2>${empty('二軍沒有人。')}</section>`).join('');
  const sg = parseSeg(filter), f = sg.f, openP = cardId != null ? d.players[cardId] : null;
  /* the team shown: the hash, else the open player's team, else the first team with 二軍 players, else the players with no team */
  const keys = [...withPlayers.map(([t]) => t.id), ...(orphans.length ? ['-'] : [])];
  const team = [sg.team, openP && openP.tier === 2 ? (teamOf(d, openP.team) ? openP.team : '-') : '', keys[0]].find(k => keys.includes(k));
  const rows = team === '-' ? orphans : tierRows(d, 2, team);
  const pits = rows.filter(([, p]) => isPit(p)).length, bats = rows.length - pits;
  const stat = statOf(d), val = statValOf(d), grudge = grudgeLine(d, rivalsNow(d), cardId);
  let shown = rows.filter(([, p]) => inKind(p, f));
  if (sg.sort) { const v = ([id, p]) => val(id, p, sg.sort); shown = shown.slice().sort((a, b) => { const x = v(a), y = v(b); return (x == null) - (y == null) || (x == null ? 0 : sg.sort === 'ra9' ? x - y : y - x); }); }
  else if (f === 'p') shown = shown.slice().sort((a, b) => (a[1].pos === 'SP' ? 0 : 1) - (b[1].pos === 'SP' ? 0 : 1));   /* byOverall is stable: 先發 first, each by 綜合 */
  const o = { seg: segOf(f, sg.sort, team), openId: cardId, myId, overalls: leagueOveralls(d), stat, grudge };
  const role = f === 'p' ? 'p' : 'b';
  const T = t => (t === '-' ? { id: '-', name: '未分配' } : teamOf(d, t));
  const cur = T(team), others = keys.filter(k => k !== team);
  const head = `<section class="mn-team" aria-label="球隊">${team === '-' ? '' : logoImg(team, 128, 'lg', cur.name, true)}<h2>${esc(cur.name)}${team === '-' ? '' : '二軍'}</h2><nav aria-label="換球隊">${others.map(k => k === '-' ? `<a class="pl" href="#minors/${esc(segOf(f, sg.sort, '-'))}">未分配</a>` : `<a href="#minors/${esc(segOf(f, sg.sort, k))}" aria-label="${esc(T(k).name)}二軍">${logoImg(k, 128, 'sw', T(k).name)}</a>`).join('')}</nav></section>`;
  const sorts = SORTS.filter(([k]) => k === 'ovr' || (role === 'p' ? ['ip', 'ra9', 'k'] : ['avg', 'h', 'hr']).includes(k));
  const active = (f !== 'p' && f !== 'b' ? 1 : 0) + (sg.sort ? 1 : 0);
  const panel = `<details class="fl2"${active ? ' open' : ''}><summary>篩選${active ? `<i class="num">${active}</i>` : ''}</summary>`
    + (role === 'b' ? `<nav class="flt" aria-label="位置篩選">${BAT_FILTERS.map(([k, label]) => `<a href="#minors/${esc(segOf(k, sg.sort, team))}" aria-current="${k === f}">${label}</a>`).join('')}</nav>` : '')
    + `<nav class="flt srt" aria-label="排序">${sorts.map(([k, label]) => `<a href="#minors/${esc(segOf(f, k === 'ovr' ? '' : k, team))}" aria-current="${k === (sg.sort || 'ovr')}">${k === 'ovr' ? '綜合' : label}</a>`).join('')}</nav></details>`;
  const ctl = `<div class="mn-ctl"><nav class="seg" aria-label="投手或野手"><a href="#minors/${esc(segOf('p', role === 'p' ? sg.sort : '', team))}" aria-current="${role === 'p'}">投手<i class="num">${pits}</i></a><a href="#minors/${esc(segOf('b', role === 'b' ? sg.sort : '', team))}" aria-current="${role === 'b'}">野手<i class="num">${bats}</i></a></nav>${panel}</div>`;
  const lines = new Set(shown.map(([, p]) => lineOf(d, p)).filter(x => x != null));
  const ax = lines.size === 1 ? `<b style="--line:${pct([...lines][0]).toFixed(1)}%">一軍線 ${[...lines][0]}</b>` : lines.size ? '<b class="all">黑線 = 他那個位置的一軍線</b>' : '';
  const body = shown.length ? `<div class="mn-scale"><span>綜合</span><span class="ax">${ax}</span></div><ul class="mn-list">${shown.map(([id, p], i) => row(d, id, p, i, o)).join('')}</ul><p class="mn-foot">點一列看球卡</p>` : empty('這個位置沒有人。');
  return `<div class="mn">${head}${ctl}${body}</div>`;
}
