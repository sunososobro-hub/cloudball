/* 首頁 tab (#358, layout #1025, look #1450 part 2): the league front page. Pure: data in, HTML string out. Real data only; a block with no data is left out, nothing is invented.
 * Order: first screen (#1450 A1: a ticket for tonight's game, the visitor's ball card or the 建立我的球員 card, one headline, the one primary button 進球場
 * and one secondary), 我的球員 strip (only with a player), scoreboard (latest game), 試跑 panel, 戰績, four team cards, latest game videos, join card.
 * Every other link sits below the hero (owner #1025). Records and strength are display summaries of the published files (rule 10). */
import { esc, safeUrl, empty, teamOf, teamName, teamCss, tierOneRows, meanOverall, bestOf, logoImg, pos } from './shared.js';
import { FRIENDLY_HREF, FRIENDLY_CTA } from '../friendly_cta.js';
import { replayLink, GAME_PAGE } from './games.js';
import { AGENT_PAGE } from './me.js';
import { summaryOf, summaryHtml } from './me_summary.js';
import { seasonAt, health, nightDate } from '../../league/season_site.js';
import { farmGameOn, farmUrl } from '../../league/farm.js';
import { trialUrl } from '../../league/trial_games.js';
import { heroGame, heroHref } from '../../league/hero_game.js';
import { TEAMS } from '../../league/teams.js';
import { DEMO_DATE, DEMO_LABEL } from '../entry_wait.js';

const finished = g => g && Array.isArray(g.score) && g.score.length === 2;
const newestFirst = games => games.filter(finished).map((g, i) => [g, i]).sort((a, b) => String(b[0].date).localeCompare(String(a[0].date)) || b[1] - a[1]).map(x => x[0]);
const recText = (t, d) => { const r = t && (d ? recordOf(d, t) : t.record); return r ? `${esc(r.w)}–${esc(r.l)}` : ''; };
const strengthOf = (d, t) => { const m = meanOverall(tierOneRows(d, t)); return m == null ? null : m.toFixed(1); };

/* ranks by wins; teams with the same wins share a rank and the next rank skips (1, 1, 3) */
export function standings(d) {
  const rows = d.teams.map(t => ({ t, w: Number(t.record && t.record.w) || 0, l: Number(t.record && t.record.l) || 0 })).sort((a, b) => b.w - a.w || a.l - b.l);
  rows.forEach((r, i) => { r.rank = i > 0 && rows[i - 1].w === r.w ? rows[i - 1].rank : i + 1; });
  return rows;
}

/* the one primary button on the page (#1025). #1632: it opens the game the ticket shows (league/hero_game.js, the same id play.html reads);
 * no ticket -> the replay target of the newest game, else the game page */
const goHref = (d, g) => heroHref(d.trial, d.today) || (g && replayLink(g.replay)) || GAME_PAGE;
/* scoreboard of the newest game (#1025): two rows like a broadcast score bug, away on top; the winner's row is marked. Below the first screen since #1450 part 2 */
function hero(d, g) {
  /* #1799: the locked 11/21 pre-season game is the demo, never an unlabeled "latest game": it carries 示範賽 as play.html does (ui/entry_wait.js) */
  const demo = String(g.date || '').slice(5) === DEMO_DATE;
  const [h, a] = g.score, win = Number(h) > Number(a) ? g.home : Number(a) > Number(h) ? g.away : '';
  const row = (id, score) => `<div class="sb-row${id === win ? ' win' : ''}">${logoImg(id, 128, 'lg', teamName(d, id))}<span class="sd"><b class="tn">${esc(teamName(d, id))}</b><span class="rc">${recText(teamOf(d, id), d) || '&nbsp;'}</span></span><b class="sc num">${esc(score)}</b></div>`;
  return `<section class="hero" aria-label="最新一場"><p class="eyebrow">${demo ? `${esc(DEMO_LABEL)} ${esc(DEMO_DATE.replace('-', '/'))}` : g.date ? esc(g.date) : ''}<span class="fin">終</span></p><div class="sb">${row(g.away, a)}${row(g.home, h)}</div></section>`;
}

/* #1450 part 2, first screen (A1 票根與球卡): one picture (ticket + ball card), one headline, one primary button.
 * Ticket = tonight's first 熱身賽季 pairing (date in condensed digits, no score: the night is not over); no pairing tonight -> no ticket (the scoreboard below has the last game). */
export const HEADLINE = ['養一個球員，', '每晚看他上場。'], MAKE_PLAYER = '建立我的球員', MY_PLAYER = '我的球員';
function ticket(d) {
  const t = heroGame(d.trial, d.today);
  if (!t) return '';
  const side = id => `<span>${logoImg(id, 128, 'lg', teamName(d, id), true)}${esc(teamName(d, id))}</span>`;
  return `<div class="ticket"><small>今晚</small><b class="num">${esc(t.date.replace('-', '/'))}</b><span class="vs">${side(t.away)}${side(t.home)}</span><hr><em>熱身賽</em></div>`;
}
/* the visitor's ball card (white, 12 px corners; turned in the hero only); no player -> the 建立我的球員 card (an icon only: the button below names it) */
function ballCard(d, myId) {
  const p = myId != null && myId !== '' && d.players ? d.players[myId] : null;
  if (!p) return `<div class="bcard make" aria-hidden="true"><span class="pic"><b>＋</b></span><span class="nm"><b>⚾</b></span></div>`;
  return `<div class="bcard" role="img" aria-label="${esc(p.name)}"><span class="pic" style="--tc:${teamCss(p.team)}"><b class="num">${p.num != null ? esc(p.num) : '—'}</b></span><span class="nm"><b>${esc(p.name)}</b><span class="num">${esc(p.overall)}</span></span><span class="pos">${pos(p)}</span></div>`;
}
function front(d, g, myId) {
  const mine = myId != null && myId !== '' && d.players && d.players[myId];
  const alt = mine ? `<a class="btn alt" href="#me">${MY_PLAYER}</a>` : `<a class="btn alt" href="${esc(AGENT_PAGE)}">${MAKE_PLAYER}</a>`;
  return `<section class="front" aria-label="首頁"><div class="pin">${ticket(d)}${ballCard(d, myId)}</div><h1 class="head">${HEADLINE[0]}<br>${HEADLINE[1]}</h1><p class="acts cta"><a class="btn go" href="${esc(goHref(d, g))}">進球場</a>${alt}</p></section>`;
}
/* 我的球員 strip (A1): his slip (number, name, position, 綜合) and the "do it now" bar to 打友誼賽.
 * #1633 part 2: the strip ends with the same three tiles as 我的 (今晚 / 上一場 / 成長, ui/site/me_summary.js); details stay behind the slip (#me) */
function mineStrip(d, myId) {
  const p = myId != null && myId !== '' && d.players ? d.players[myId] : null;
  if (!p) return '';
  return `<section class="mine" aria-label="${MY_PLAYER}"><h2>${MY_PLAYER}</h2><a class="slip" href="#me"><span class="no num">${p.num != null ? esc(p.num) : '—'}</span><span><b>${esc(p.name)}</b><span>${pos(p)} 綜合 <b class="num">${esc(p.overall)}</b></span></span></a><a class="do-now" href="${FRIENDLY_HREF}"><span>${FRIENDLY_CTA}</span></a>${summaryHtml(d, summaryOf(d, myId))}</section>`;
}
/* the old join card (⚾＋ 我的球員) is the first screen's 建立我的球員 button since #1450 part 2 */

/* one standings table (#1379): before the official season the ledger holds only the pre-season opener (rule 24), so while a
 * 熱身賽季 file is running (or over) the table shows its standings; the ledger standings come back once no 熱身賽季 is running. */
const trialOf = d => { const s = d.trial && d.today ? seasonAt(d.trial, d.today) : null; return s && s.state !== 'before' ? s : null; };
export function homeStandings(d) {
  const s = trialOf(d);
  if (!s) return standings(d);
  return s.standings.map(({ id, w, l }, i) => ({ t: teamOf(d, id) || { id, name: teamName(d, id) }, w, l, rank: i + 1 }));
}
/* #1393: the 戰績 table and the team cards read one source: the 熱身賽季 standings while one runs, else the ledger record */
export const recordOf = (d, t) => { const r = trialOf(d) ? homeStandings(d).find(x => x.t.id === t.id) : null; return r ? { w: r.w, l: r.l } : t.record; };
/* #1393: every game the 戰績 table counts, newest night first, each with its 重播 link (trial_games.json, rule 24: never the ledger); no score in the text */
export function trialGameList(d) {
  const s = trialOf(d);
  if (!s) return [];
  const seasonOf = n => (Number.isInteger(n.season) ? n.season : 1), out = [];
  for (const n of d.trial.nights.slice().sort((a, b) => b.day - a.day)) {
    if (seasonOf(n) !== s.season || n.day >= s.day) continue;
    n.games.forEach((g, slot) => out.push({ date: nightDate(d.trial.start, n.day), away: g.away, home: g.home, url: trialUrl(n.day, slot) }));
  }
  return out;
}
function gameList(d) {
  const items = trialGameList(d).map(g => `<li><span class="num">${esc(g.date)}</span> ${esc(teamName(d, g.away))} <span class="at">對</span> ${esc(teamName(d, g.home))}<a class="farm-replay" href="${esc(g.url)}">重播</a></li>`).join('');
  return items ? `<ul class="gl rp" aria-label="重播">${items}</ul>` : '';
}
function table(d) {
  const rows = homeStandings(d).map(({ t, w, l, rank }) => `<tr><td class="num rk">${rank}</td><td><a class="tl" href="#teams/${encodeURIComponent(t.id)}">${logoImg(t.id, 128, 'lg', t.name)}${esc(t.name)}</a></td><td class="num">${w}</td><td class="num">${l}</td><td class="num">${esc(strengthOf(d, t) ?? '—')}</td></tr>`).join('');
  return `<section aria-label="戰績"><h2 class="sec">戰績</h2><div class="tblscroll"><table class="dt st"><thead><tr><th>#</th><th>隊</th><th>勝</th><th>敗</th><th>戰力</th></tr></thead><tbody>${rows}</tbody></table></div>${gameList(d)}</section>`;
}

const person = (rows, role) => { const p = bestOf(rows, role); return p ? `${esc(p.name)}${p.overall != null ? ` <b class="num">${esc(p.overall)}</b>` : ''}` : '—'; };
function teamCards(d) {
  const cards = d.teams.map(t => {
    const rows = tierOneRows(d, t);
    const st = strengthOf(d, t);
    return `<a class="hc" href="#teams/${encodeURIComponent(t.id)}"><span class="blk" style="--tc:${teamCss(t.id)}">${logoImg(t.id, 512, 'lg', t.name)}<b>${esc(t.name)}</b>${st ? `<span class="pw"><small>戰力</small><b class="num">${esc(st)}</b></span>` : ''}</span><span class="rec num">${recText(t, d)}</span><dl><div><dt>王牌</dt><dd>${person(rows, 'P')}</dd></div><div><dt>主砲</dt><dd>${person(rows, 'B')}</dd></div></dl></a>`;
  }).join('');
  return `<section aria-label="四個球團"><h2 class="sec">球團</h2><div class="hcards">${cards}</div></section>`;
}

function videos(d, list) {
  const hl = safeUrl(list[0].highlight), more = (hl ? `<a class="more" href="${esc(hl)}">看重點影片</a>` : '') + `<a class="more" href="#games">全部</a>`;
  const items = list.slice(0, 3).map(g => {
    const link = replayLink(g.replay), [h, a] = g.score, cs = id => teamCss(id);
    const inner = `<span class="thumb" style="--a:${cs(g.away)};--h:${cs(g.home)}"><b class="num">${esc(a)} : ${esc(h)}</b></span><span class="vt"><b>${esc(teamName(d, g.away))} 對 ${esc(teamName(d, g.home))}</b><small class="num">${esc(g.date || '')}</small></span>`;
    return link ? `<a class="vid" href="${esc(link)}">${inner}</a>` : `<div class="vid">${inner}</div>`;
  }).join('');
  return `<section aria-label="比賽影片"><h2 class="sec">影片<span class="mores">${more}</span></h2><div class="vids">${items}</div></section>`;
}

/* 試跑 season panel (#743 part 1): day N, tonight's pairings with starters (二軍 mirrors them), last night's scores,
 * standings from league/season.js (left out with { table: false }, #1379). Read-only, not official (rule 24). No file or no date -> 賽季尚未開始. */
export function trialPanel(d, { table: withTable = true } = {}) {
  const s = d.trial && d.today ? seasonAt(d.trial, d.today) : null;
  const head = `<h2 class="sec">熱身賽季<details class="info"><summary aria-label="說明">ⓘ</summary><span>不算正式成績</span></details></h2>`;
  if (!s) return `<section class="trial" aria-label="熱身賽季">${head}${empty('未開賽')}</section>`;
  const nm = id => esc(teamName(d, id));
  const pair = g => `<li><span class="pr">${nm(g.away)} <span class="at">對</span> ${nm(g.home)}</span>${g.starters.length === 2 ? `<small>${esc(g.starters[0])}・${esc(g.starters[1])}</small>` : ''}</li>`;
  /* #743 part 2: last night's pairing links to its 二軍 record (play.html?f=<id>, same teams, same night); no record -> plain text.
   * #743 part 4: every 一軍 試跑 game links to its replay (play.html?t=<night>-<slot>, league/site/trial_games.json; never the ledger, rule 24). */
  const ixOf = id => TEAMS.findIndex(t => t.id === id);
  const farmOf = g => { const r = s.lastSeason === 1 ? farmGameOn(d.farm, ixOf(g.away), s.day - 1) : null; return r && r.teams[0] === ixOf(g.away) && r.teams[1] === ixOf(g.home) ? r : null; };
  const score = (g, k) => { const r = farmOf(g); return `<li><span class="pr"><small class="tier">一軍</small> ${nm(g.away)} <b class="num">${esc(g.score[0])} : ${esc(g.score[1])}</b> ${nm(g.home)}</span><span class="rl"><a class="farm-replay trial-replay" href="${esc(trialUrl(s.day - 1, k))}">一軍 ▶</a>${r ? `<a class="farm-replay" href="${esc(farmUrl(r.id))}">二軍 ▶</a>` : ''}</span></li>`; };
  /* day N of M as a bar plus numbers (#1296): no sentence */
  const bar = (n, t) => `<span class="prog" role="img" aria-label="${n}/${t}"><i style="width:${t ? Math.round(100 * n / t) : 0}%"></i></span>`;
  const dayLine = s.state === 'before' ? `未開賽・${esc(d.trial.start)}` : s.state === 'over' ? `🏆${s.champion ? ` ${nm(s.champion)}` : ''}`
    : `第 ${s.season} 季 <b class="num">${s.seasonDay + 1}/${s.seasonTotal}</b>${bar(s.seasonDay + 1, s.seasonTotal)}${s.phase === 'final' ? ' 🏆' : ''}`;
  const parts = [`<p class="eyebrow">${dayLine}</p>`];
  /* #743 part 3: one health line; red when the newest night is older than 36 h (the precomputed file ran out) */
  const hl = health(d.trial, d.today, d.hour);
  if (hl) parts.push(hl.date ? `<p class="health${hl.stale ? ' stale' : ''}"><i class="dot" aria-hidden="true"></i>${esc(+hl.date.slice(5, 7))}/${esc(+hl.date.slice(8, 10))}・${hl.games} 場<span class="dev-only">・引擎 ${esc(hl.commit || '?')}${hl.stale ? '・資料過期，請通知 so 哥' : ''}</span></p>` : `<p class="health"><i class="dot" aria-hidden="true"></i>—<span class="dev-only">・引擎 ${esc(hl.commit || '?')}</span></p>`);
  if (s.tonight.length) parts.push(`<h3>今晚</h3><ul class="gl">${s.tonight.map(pair).join('')}</ul>`);
  if (s.last.length) parts.push(`<h3>昨晚</h3><ul class="gl">${s.last.map(score).join('')}</ul>`);
  const rows = s.standings.map((t, i) => `<tr><td class="num rk">${i + 1}</td><td>${nm(t.id)}</td><td class="num">${t.w}</td><td class="num">${t.l}</td><td class="num">${t.rf}</td><td class="num">${t.ra}</td></tr>`).join('');
  /* #1379: on the 首頁 the 戰績 table below carries these standings, so the panel drops its copy */
  if (withTable) parts.push(`<div class="tblscroll"><table class="dt st"><thead><tr><th>#</th><th>隊</th><th>勝</th><th>敗</th><th>得分</th><th>失分</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  return `<section class="trial" aria-label="熱身賽季">${head}${parts.join('')}</section>`;
}

export function view(d, myId) {
  const list = newestFirst(d.games);
  const blocks = [front(d, list[0], myId), mineStrip(d, myId)];
  if (list.length) blocks.push(hero(d, list[0]));
  blocks.push(trialPanel(d, { table: !(d.teams.length && trialOf(d)) }));
  if (d.teams.length) blocks.push(table(d), teamCards(d));
  if (list.length) blocks.push(videos(d, list));
  if (!d.teams.length && !list.length) blocks.push(empty('—'));
  return `<div class="home">${blocks.filter(Boolean).join('')}</div>`;
}
