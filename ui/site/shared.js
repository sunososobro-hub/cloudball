/* Text-first data site (#335, split by tab in #344; roster cards in #353): the helpers every tab file uses. Pure: no DOM, no network, no game maths (rule 10).
 * A tab file (ui/site/<tab>.js) imports this file and nothing else from ui/, so two windows can edit two tabs without touching one file. */
import { TEAMS } from '../../league/teams.js'; /* rule 9: ui/ may read league/; only the team colour is taken from it */
import { placeOf } from '../../league/freeagents.js'; /* #438: where a created player starts (display only) */
import { temperOf, isTemper } from '../../league/temper.js'; /* #379: the temperament shown on the open card (display only) */
import { nemesisLabel } from '../../league/rivals.js'; /* #379: 宿敵 text (display only; the engine decided every grudge) */
import { seasonAt } from '../../league/season_site.js';
import { seasonLine, pitchLine, inningsText, rate, dec } from '../../league/player_stats.js'; /* #1380: season numbers on the cards (display only) */
import { titleOf, TITLE_REST } from '../../league/titles.js'; /* #1297: rank title icon (display only) */
import { offTeamNow, leaderOnNow } from '../../league/team_perks.js'; /* #1307 part 4b/4c: off a team / 領隊加成 at his last game (display only) */
export const MY_PLAYER_KEY = 'cloudball.myPlayerId';
export const TIER_LABEL = { 1: '一軍', 2: '二軍', 3: '自由市場' };
export const ABILITY_LABEL = { con: '打擊', pow: '長打', eye: '選球', spd: '速度', arm: '傳球', stuff: '球威', ctrl: '控球', pot: '潛力' };
export const ROLE_LABEL = { P: '投手', B: '野手' };
/* #1313: the four pitcher roles (league/freeagents.js) keep their own tag; an unknown or missing role is 後援 (RP) as before */
export const PITCH_TAG = { SP: '先發', MR: '中繼', RP: '後援', CL: '終結' };
export const pitchPos = r => (Object.hasOwn(PITCH_TAG, r) ? r : 'RP');

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* a link target from a data file: only relative paths and http(s) are allowed, anything else (javascript:, data:) is dropped */
export const safeUrl = u => { const s = String(u ?? '').trim(); return /^(https?:\/\/|\.{0,2}\/|[\w.-]+(\/|\?|#|$))/i.test(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s.replace(/^https?:/i, '')) ? s : ''; };

/* teams.json is an array, or { season, teams } (the contract adds a top-level season); both are read */
export function normalize(raw) {
  const teams = Array.isArray(raw) ? raw : raw && Array.isArray(raw.teams) ? raw.teams : [];
  return { season: raw && !Array.isArray(raw) && raw.season != null ? String(raw.season) : '', teams };
}
/* `trial` = league/site/season.json, the 試跑 season-0 run (#743; null when missing or bad: the 首頁 says 賽季尚未開始) */
export function combine({ teams, players, games, farm, trial, stats } = {}) {
  const n = normalize(teams);
  return { season: n.season, teams: n.teams, players: players && typeof players === 'object' && !Array.isArray(players) ? players : {}, games: Array.isArray(games) ? games : [], farm: Array.isArray(farm) ? farm : [], trial: trial && typeof trial === 'object' && !Array.isArray(trial) ? trial : null, stats: stats && typeof stats === 'object' && !Array.isArray(stats) ? stats : null };
}
/* season "0" is the pre-season: on screen it reads 熱身賽 (#343); the data key stays "0". Later seasons read 第 N 季. */
export const seasonLabel = d => (d.season === '' || d.season == null ? '' : String(d.season) === '0' ? '熱身賽' : `第 ${esc(d.season)} 季`);

/* Created players (#399): rows of /api/freeagents ({ id, kind, player, ratings }) become free agents (tier 3, no team) in `data.players`, next to the published
 * ones. A published id is never replaced; a bad row is skipped. Potential stays hidden for created players (#384). Display only (rule 10). */
export function mergeCreated(d, rows) {
  const players = { ...d.players };
  for (const r of Array.isArray(rows) ? rows : []) {
    const p = r && r.player, R = r && r.ratings, id = r && (r.id ?? (p && p.id));
    if (!p || !R || typeof p !== 'object' || id == null || id === '' || players[id]) continue;
    const pit = r.kind === 'pit';
    /* #437: a real fan (not a 系統 row) takes the place of the first 系統 二軍 player of his kind published in the site files, never a 一軍 player (display only, rule 10) */
    if (p.system !== true) { const at = Object.keys(players).find(k => players[k].system === true && players[k].tier === 2 && (players[k].role === 'P') === pit); if (at !== undefined) delete players[at]; }
    const keys = pit ? ['stuff', 'ctrl', 'arm'] : ['con', 'pow', 'eye', 'spd', 'arm'];
    players[id] = { name: p.name, num: p.num, age: p.age, role: pit ? 'P' : 'B', pos: pit ? pitchPos(p.role) : p.pos, hand: pit ? p.throws : p.hand,
      overall: R.ovr, abilities: Object.fromEntries(keys.filter(k => R[k] != null).map(k => [k, R[k]])), team: null, tier: p.system !== true && placeOf(p) === 'second' ? 2 : 3, ...(p.system === true ? { system: true } : { place: placeOf(p) }), ...(isTemper(p.temper) ? { temper: p.temper } : {}), ...(Number.isFinite(p.lift) ? { lift: p.lift } : {}), ...(Number.isFinite(p.effort) ? { effort: p.effort } : {}), ...(p.system !== true && offTeamNow(p) ? { offTeam: true } : {}), ...(p.system !== true && leaderOnNow(p) ? { leaderOn: true } : {}), ...(Array.isArray(p.rolls) ? { rolls: p.rolls.map(x => ({ k: x.k, won: x.won, jack: x.jack === true, name: x.name, ...(x.game && Number.isInteger(x.game.day) && Number.isInteger(x.game.n) ? { game: { day: x.game.day, n: x.game.n } } : {}) })) } : {}) };   /* #1093 part 4: the 覺醒 wins (k, step, jackpot, ability label), never the potential; #1299 part d2: + the roll's game { day, n } for 看覺醒 */
  }
  return { ...d, players };
}
/* #978 part 6: NPC leavers sent to the 自由市場 by the nightly run (league/npc_leave.js freeLeavers over the public night files) show as tier-3 系統 players,
 * id `left:<name>`, after the created ones. A name already on the site is skipped (never two cards for one player). Display only (rule 10). */
export function mergeLeavers(d, leavers) {
  const players = { ...d.players }, names = new Set(Object.values(players).map(p => p && p.name));
  for (const l of Array.isArray(leavers) ? leavers : []) {
    if (!l || typeof l.name !== 'string' || !l.name || names.has(l.name)) continue;
    const pit = l.kind === 'pit';
    names.add(l.name);
    players['left:' + l.name] = { name: l.name, role: pit ? 'P' : 'B', pos: pit ? pitchPos(l.pos) : l.pos || null, overall: l.ovr, abilities: {}, team: null, tier: 3, system: true, left: l.from };
  }
  return { ...d, players };
}

export const empty = msg => `<p class="empty">${esc(msg)}</p>`;
export const teamOf = (d, id) => d.teams.find(t => t.id === id);
export const teamName = (d, id) => (teamOf(d, id) || {}).name || (id == null ? '—' : String(id));
const abil = (p, k) => (p.abilities && p.abilities[k] != null ? esc(p.abilities[k]) : '–');
export const pos = p => esc((p.role ? ROLE_LABEL[p.role] || p.role : '') + (p.pos ? '・' + (PITCH_TAG[p.pos] || p.pos) : ''));
export const abilityText = p => Object.entries(p.abilities || {}).map(([k, v]) => `${esc(ABILITY_LABEL[k] || k)} ${esc(v)}`).join('　');

/* Roster cards (#353): one builder for 球團 (一軍), 二軍 and 自由市場. A filter row (全部, 投手, 捕手, 內野手, 外野手), then a grid of cards, grouped in 全部.
 * The chosen filter and the open card live in the URL hash next to the tab: `<base>/<filter>[/<player id>]`, so every filter and every card is a plain link.
 * The big number on a card is the 綜合 (`overall`), the jersey number is small in the tile corner. No photo: the tile is a flat colour from the team (code-made). */
export const FILTERS = [['all', '全部'], ['p', '投手'], ['c', '捕手'], ['if', '內野手'], ['of', '外野手']];
/* 全部 lists these groups in this order; a position in none of them (DH, for one) is listed last under 其他 and has no filter of its own */
const GROUPS = [['p', '投手', ['SP', 'MR', 'RP', 'CL']], ['c', '捕手', ['C']], ['if', '內野手', ['1B', '2B', '3B', 'SS']], ['of', '外野手', ['LF', 'CF', 'RF']]];
const OTHER = '其他';
/* #1380 part 2: the filter hash segment may carry a sort key, `<filter>~<key>` (e.g. #minors/p~k); no key = by 綜合. */
export const SORTS = [['ovr', '綜合'], ['avg', '打擊率'], ['h', '安打'], ['hr', '全壘打'], ['ip', '局'], ['ra9', 'RA9'], ['k', '三振']];
export const filterOf = f => { const k = String(f ?? '').split('~')[0]; return FILTERS.some(x => x[0] === k) ? k : 'all'; };
export const sortOf = f => { const k = String(f ?? '').split('~')[1]; return SORTS.some(x => x[0] === k && k !== 'ovr') ? k : ''; };
const seg = (f, s) => f + (s ? '~' + s : '');
const groupKey = p => { const g = GROUPS.find(([, , ps]) => ps.includes(p.pos)) || (!p.pos && p.role === 'P' ? GROUPS[0] : null); return g ? g[0] : ''; };
/* Team mark (#361): the owner's own files assets/logos/<team id>_<px>.webp (128 small, 512 big), found by team id. A plain <img> with the team name as alt and a fixed size;
 * a team with no file shows nothing (the broken image removes itself). `eager` only for what is above the fold, the rest loads lazily. */
export const logoImg = (id, px, cls, name, eager) => (/^[\w-]+$/.test(String(id ?? ''))
  ? `<img class="${cls}" src="assets/logos/${esc(id)}_${px}.webp" alt="${esc(name)}" width="${px === 512 ? 72 : 28}" height="${px === 512 ? 72 : 28}"${eager ? '' : ' loading="lazy"'} onerror="this.remove()">` : '');
export const teamCss = id => { const t = TEAMS.find(x => x.id === id); return t && /^#[0-9a-f]{6}$/i.test(t.css) ? t.css : '#5b6479'; };
const SIDE = { L: '左', R: '右', S: '左右' };
const handText = p => (SIDE[p.hand] ? SIDE[p.hand] + (p.role === 'P' ? '投' : '打') : '');
export function filterRow(base, filter, sortable = false) {
  const f = filterOf(filter), s = sortOf(filter);
  const sorts = sortable ? `<nav class="flt srt" aria-label="排序">${SORTS.map(([k, label]) => `<a href="${esc(base)}/${seg(f, k === 'ovr' ? '' : k)}" aria-current="${k === (s || 'ovr')}">${label}</a>`).join('')}</nav>` : '';
  return `<nav class="flt" aria-label="位置篩選">${FILTERS.map(([k, label]) => `<a href="${esc(base)}/${seg(k, s)}" aria-current="${k === f}">${label}</a>`).join('')}</nav>${sorts}`;
}
/* #379 part 15: rivalries from season.json `rivals` (league/rivals.js siteRivals). The file holds whole seasons computed ahead, so only a
 * finished season is shown (the one before today's, or the last when the run is over): no spoiler of nights not yet revealed.
 *   rivalsNow(d)  { season, nemesis: { <team id>: <team id> }, top: { <player id>: [{ id, points }] } } or null (no file, no date, no finished season with rivals) */
export function rivalsNow(d) {
  if (!d || !d.trial || !d.today || !Array.isArray(d.trial.seasons)) return null;
  const s = seasonAt(d.trial, d.today);
  if (!s || s.state === 'before') return null;
  const n = s.state === 'over' ? s.season : s.season - 1, row = d.trial.seasons.find(x => x && x.n === n);
  const r = row && row.rivals;
  return r && typeof r === 'object' ? { season: n, nemesis: r.nemesis && typeof r.nemesis === 'object' ? r.nemesis : {}, top: r.top && typeof r.top === 'object' ? r.top : {} } : null;
}
const pts = v => esc(Math.round((Number(v) || 0) * 10) / 10);
/* the open card's line: whom he holds the most grudge against last season (names of players on the site only; nobody -> no line) */
export function grudgeLine(d, rv, id) {
  const rows = (rv && Array.isArray(rv.top[id]) ? rv.top[id] : []).filter(r => r && d.players[r.id]);
  return rows.length ? `<p class="riv">第 ${esc(rv.season)} 季記仇 ${rows.map(r => `<b>${esc(d.players[r.id].name)}</b> <span class="num">${pts(r.points)}</span>`).join('、')}</p>` : '';
}
/* a team card's 宿敵 line (league/rivals.js nemesisLabel of the opponent's name); none -> '' */
export function nemesisLine(d, rv, teamId) {
  const o = rv && rv.nemesis[teamId];
  return o && d.teams.some(t => t.id === o) ? `<p class="nem">${esc(nemesisLabel(teamName(d, o)))}</p>` : '';
}
/* #1297 part 3: rank title as an icon badge (傳奇 / 明星; 主力 none). `overalls` = every player's overall in the site data. */
export const leagueOveralls = d => Object.values((d && d.players) || {}).map(q => q && q.overall).filter(Number.isFinite);
export const badgeOf = (p, overalls) => { const t = titleOf(p.overall, overalls);
  return t === TITLE_REST ? '' : ` <span class="title-badge" role="img" aria-label="${esc(t.name)}" title="${esc(t.name)}">${t.icon}</span>`; };
function card(id, p, base, f, open, grudge = '', overalls = null, stat = null) {
  const meta = [pos(p), handText(p), p.age != null ? `${esc(p.age)} 歲` : ''].filter(Boolean).join('　');
  const abilities = Object.entries(p.abilities || {}).filter(([, v]) => v != null);
  const panel = open ? `<dl class="ab">${abilities.map(([k, v]) => `<div><dt>${esc(ABILITY_LABEL[k] || k)}</dt><dd class="num">${esc(v)}</dd><span class="bar"><i style="width:${Math.max(0, Math.min(100, Number(v) || 0))}%"></i></span></div>`).join('') || `<div><dt>能力</dt><dd>—</dd></div>`}</dl>` : '';
  /* #379: the temperament (火爆 / 平穩 / 溫和): a stored one, else the fixed default of the player id (league/temper.js); no effect on ratings */
  const temper = open ? `<p class="tmp">脾氣 <b>${esc(temperOf({ id, temper: p.temper }))}</b></p>` : '';
  /* the open card links back to the list without it (tap again closes); the others link to themselves */
  return `<div class="pc${open ? ' open' : ''}" data-id="${esc(id)}"><a class="pt" href="${esc(base)}/${f}${open ? '' : '/' + encodeURIComponent(id)}" aria-expanded="${open}"><span class="tile" style="--tc:${teamCss(p.team)}">${p.num != null ? `<span class="no">#${esc(p.num)}</span>` : ''}<b class="ov num">${esc(p.overall)}</b><small>綜合</small></span><span class="info"><b class="nm">${esc(p.name)}${overalls ? badgeOf(p, overalls) : ''}${p.system === true ? '<i class="sys">系統</i>' : ''}</b><span class="meta">${meta}</span></span></a>${stat ? stat(id, p) : ''}${panel}${temper}${open ? grudge : ''}</div>`;
}
/* Two layers (#1455): one row per player (rank, name, a bar on ONE 40-80 scale, 綜合), his ball card opens in place on a tap (one at a time). Used by 二軍 and 球團.
 * o = { href(id, open), openId, myId, overalls, stat, grudge, lineOf(p) -> the 一軍 line or null (no mark), farm (the 一軍 gap fact is shown) } */
export const BAR_LO = 40, BAR_HI = 80;
const barPct = v => Math.max(0, Math.min(100, ((Number(v) || 0) - BAR_LO) / (BAR_HI - BAR_LO) * 100));
const KEYS = { P: ['stuff', 'ctrl', 'arm'], B: ['con', 'pow', 'eye', 'spd', 'arm'] };
const labelOf = (p, k) => (p.role === 'P' && k === 'arm' ? '體力' : ABILITY_LABEL[k] || k);
export const isPit = p => p.role === 'P' || (!p.role && !!PITCH_TAG[p.pos]);
export function listRow(id, p, i, o) {
  const line = o.lineOf ? o.lineOf(p) : null, open = id === o.openId;
  const tags = (p.system !== true && 'place' in p ? '<em>真人</em>' : '') + (id === o.myId ? '<em>你的</em>' : '');
  const style = `--w:${barPct(p.overall).toFixed(1)}%${line == null ? '' : `;--line:${barPct(line).toFixed(1)}%`}`;
  return `<li class="mr${open ? ' open' : ''}" data-id="${esc(id)}"><a class="r" href="${esc(o.href(id, open))}" aria-expanded="${open}"><span class="k num">${i + 1}</span><span class="n"><b class="nm">${esc(p.name)}</b>${badgeOf(p, o.overalls)}${tags}</span><span class="bar${line == null ? ' nl' : ''}" style="${style}"><u></u></span><span class="v num">${esc(p.overall)}</span></a>${open ? listMore(id, p, line, o) : ''}</li>`;
}
function listMore(id, p, line, o) {
  const abil = KEYS[isPit(p) ? 'P' : 'B'].filter(k => p.abilities && p.abilities[k] != null);
  const gap = !o.farm ? '' : line == null ? '該位置一軍沒有人' : p.overall >= line ? '已過一軍線' : `離一軍線還差 ${line - p.overall}`;
  const facts = [pos(p), SIDE[p.hand] ? SIDE[p.hand] + (isPit(p) ? '投' : '打') : '', p.age != null ? `${esc(p.age)} 歲` : '', gap].filter(Boolean);
  return `<div class="more"><div class="bc"><div class="pic" style="--tc:${teamCss(p.team)}">${p.num != null ? `<b class="no num">#${esc(p.num)}</b>` : ''}<span class="ov num">${esc(p.overall)}</span><small>綜合</small></div>`
    + `<dl class="ab2">${abil.map(k => `<dt>${esc(labelOf(p, k))}</dt><dd class="b" style="--w:${Math.max(0, Math.min(100, Number(p.abilities[k]) || 0))}%"></dd><dd class="n num">${esc(p.abilities[k])}</dd>`).join('') || '<dt>能力</dt><dd class="n">—</dd>'}</dl></div>`
    + `<p class="facts">${facts.map(x => `<span>${x}</span>`).join('')}</p>${o.stat ? o.stat(id, p) : ''}<p class="tmp">脾氣 <b>${esc(temperOf({ id, temper: p.temper }))}</b></p>${o.grudge || ''}</div>`;
}
/* rows: [id, player] pairs; `filter` and `openId` come from the hash. Returns the groups (or the one filtered list); '' when nobody shows. */
/* `grudge` (#379): the open card's grudgeLine, built by the tab (it has the data) */
export function rosterCards(rows, { base, filter, openId, grudge = '', overalls = null, stat = null, statVal = null, asRows = false, myId = null } = {}) {
  const f = filterOf(filter), s = sortOf(filter), fs = seg(f, s), ro = { href: (id, open) => `${base}/${fs}${open ? '' : '/' + encodeURIComponent(id)}`, openId, myId, overalls, stat, grudge };
  const grid = list => !list.length ? '' : asRows ? `<ul class="mn-list">${list.map(([id, p], i) => listRow(id, p, i, ro)).join('')}</ul>` : `<div class="pgrid">${list.map(([id, p]) => card(id, p, base, fs, id === openId, grudge, overalls, stat)).join('')}</div>`;
  /* #1380 part 2: a stat sort puts those with a number first (best first), the rest after, each tie by 綜合 */
  const order = list => { if (!s || !statVal) return byOverall(list); const v = ([id, p]) => statVal(id, p, s);
    return list.slice().sort((a, b) => { const x = v(a), y = v(b); return (x == null) - (y == null) || (x == null ? 0 : (s === 'ra9' ? x - y : y - x)) || byOverallCmp(a, b); }); };
  if (f !== 'all') return grid(order(rows.filter(([, p]) => groupKey(p) === f)));
  const sp = ([, p]) => (p.pos === 'SP' ? 0 : 1);
  const out = GROUPS.map(([k, label]) => { const g = rows.filter(([, p]) => groupKey(p) === k); return [label, k === 'p' && !s ? g.sort((a, b) => sp(a) - sp(b) || byOverallCmp(a, b)) : order(g)]; });
  out.push([OTHER, order(rows.filter(([, p]) => !groupKey(p)))]);
  return out.filter(([, g]) => g.length).map(([label, g]) => `<section class="grp" aria-label="${label}"><h3>${label}<small class="num">${g.length}</small></h3>${grid(g)}</section>`).join('');
}
const byOverallCmp = (a, b) => (b[1].overall || 0) - (a[1].overall || 0) || String(a[1].name).localeCompare(String(b[1].name));
export const byOverall = rows => rows.slice().sort(byOverallCmp);
export const tierRows = (d, tier, team) => byOverall(Object.entries(d.players).filter(([, p]) => p && p.tier === tier && (team === undefined || p.team === team)));
/* Front page summaries (#358): display only, read from the published ratings, nothing here decides a game (rule 10). */
export const tierOneRows = (d, t) => byOverall((t.roster || []).filter(id => d.players[id]).map(id => [id, d.players[id]]));
export const meanOverall = rows => (rows.length ? rows.reduce((s, [, p]) => s + (Number(p.overall) || 0), 0) / rows.length : null);
export const bestOf = (rows, role) => (rows.find(([, p]) => p.role === role) || [])[1] || null;

/* #1380: the season numbers under a card, for 一軍 and 二軍 alike (warm-up rows included; league/site/player_stats.json, same reveal as 我的球員).
 * Numbers only (text-light, #1296): batter 打擊率 / 安打 / 全壘打, pitcher 局 / RA9 / 三振 (the file has no RBI and no earned runs, so none is shown).
 *   statOf(d)  (id, player) => '<p class="st">…</p>', '' when the file, the date or his games are missing */
export function statOf(d) {
  const s = d && d.trial && d.stats && d.today ? seasonAt(d.trial, d.today) : null;
  if (!s || s.state === 'before') return () => '';
  const cell = (k, v) => `<span><small>${k}</small><b class="num">${esc(v)}</b></span>`;
  return (id, p) => {
    if (!p) return '';
    if (p.role === 'P') { const l = pitchLine(d.stats, id, s.season, s.day); return l ? `<p class="st" aria-label="${esc(seasonLabel(d))}成績">${cell('局', inningsText(l.outs))}${cell('RA9', dec(l.ra9))}${cell('K', l.k)}</p>` : ''; }
    const l = seasonLine(d.stats, id, s.season, s.day);
    return l ? `<p class="st" aria-label="${esc(seasonLabel(d))}成績">${cell('打擊率', rate(l.avg))}${cell('安打', l.h)}${cell('全壘打', l.hr)}</p>` : '';
  };
}

/* #1380 part 2: the number a sort key reads, for the same lines the cards show: (id, player, key) => number | null (no games, or the key is for the other role).
 * ra9 sorts low first (rosterCards); a pitcher with no outs has no RA9. */
export function statValOf(d) {
  const s = d && d.trial && d.stats && d.today ? seasonAt(d.trial, d.today) : null;
  if (!s || s.state === 'before') return () => null;
  return (id, p, key) => {
    if (!p) return null;
    if (p.role === 'P') { const l = pitchLine(d.stats, id, s.season, s.day); return !l ? null : key === 'ip' ? l.outs : key === 'ra9' ? l.ra9 : key === 'k' ? l.k : null; }
    const l = seasonLine(d.stats, id, s.season, s.day);
    return !l ? null : key === 'avg' ? l.avg : key === 'h' ? l.h : key === 'hr' ? l.hr : null;
  };
}
