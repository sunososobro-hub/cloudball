/* 「我的」 tab (was 我的球員; #1392: renamed, the empty state is the create menu 創球員 / 創領隊; MVP: the 創教練 door is hidden (owner 2026-12-06), DOOR_COACH + guild.html#coach stay for later; 創團 = the 創領隊 door -> guild.html) (#335, split in #344): the visitor's own player, looked up by the id the browser remembers. Pure: `view(data, myId)`. */
import { esc, empty, teamName, pos, abilityText, TIER_LABEL, ABILITY_LABEL, leagueOveralls, badgeOf } from './shared.js';
import { trainShell, callupText } from './train.js';
import { OVR_LO, OVR_HI, summaryOf, summaryHtml } from './me_summary.js';
import { ctaHtml } from '../friendly_cta.js';
import { lastText } from '../pick_end.js';
import { PLACE_TEXT, lacksHtml } from '../place_text.js';
import { perksOf } from '../../league/team_perks.js';
import { LIFT_MAX, ROLL_EVERY, ROLL_LAST_AGE, rollsLeft } from '../../league/training.js';
import { avgText, minorsDays } from '../../league/minors_report.js';
import { farmGameOn, farmUrl } from '../../league/farm.js';
import { TEAMS } from '../../league/teams.js';
import { seasonAt, nightDate } from '../../league/season_site.js';
import { trialUrl } from '../../league/trial_games.js';
import { paLink } from '../../render/pa_start.js';
import { rollClip } from '../roll_clip.js';
import { seasonLine, lineText, pitchLine, pitchText, batLog, pitLog, batGameText, pitGameText, careerRows, careerText, shapeText } from '../../league/player_stats.js';
/* #586: 二軍 daily text report; `d.day` (a whole number, from the data) is today, else REPORT_DAY. Text only.
 * #600 part 3: report day N (1-based) is 二軍 night N - 1 of league/site/farm_games.json (`d.farm`); a day whose team played a
 * recorded game links to its 3D replay (play.html?f=<id>), a day without a record stays plain text. */
export const REPORT_DAY = 30, REPLAY_LABEL = '看重播';
const replayOf = (d, p, day) => { const g = farmGameOn(d.farm, TEAMS.findIndex(t => t.id === p.team), day - 1); return g ? ` <a class="farm-replay" href="${esc(farmUrl(g.id))}">${REPLAY_LABEL}</a>` : ''; };
/* #1306: a player the fan created (no team, not 系統, `place`) has played no 二軍 game yet; the report is a display model seeded from his id, so it would show invented days. He gets one honest line instead. */
export const REPORT_NONE = '明天首戰';
const reportBox = (d, id, p) => { if (p.tier !== 2) return ''; if (p.team == null && p.system !== true && p.place === 'second') return `<section class="minors-report"><h3>二軍日報</h3><p>${REPORT_NONE}</p></section>`; const day = Number.isInteger(d.day) && d.day >= 1 ? d.day : REPORT_DAY;
  const lines = minorsDays(id, p, day), avg = avgText(lines);
  return `<section class="minors-report"><h3>二軍日報</h3><ul>${lines.map(l => `<li>第 ${l.day} 天　${esc(l.text)}${replayOf(d, p, l.day)}</li>`).join('')}</ul>${avg ? `<p class="minors-avg">${esc(avg)}</p>` : ''}</section>`; };
/* #804 part 1: the 試跑 season line of a batter, summed from league/site/player_stats.json (the engine's box lines of the recorded scheduled games;
 * the page only adds rows, rule 10) over the nights already before today. Practice and friendly games are never in that file. Part 2: pitchers get BF / RA9 / K9 / BB9 from the `pitchers` rows. */
export const STAT_NONE = '尚無出賽';
const statBox = (d, id, p) => { if (!d.trial || !d.stats || !d.today) return ''; const s = seasonAt(d.trial, d.today); if (!s || s.state === 'before') return '';
  const pit = p.role === 'P', l = pit ? pitchLine(d.stats, id, s.season, s.day) : seasonLine(d.stats, id, s.season, s.day); return `<section class="season-line"><h3>第 ${esc(s.season)} 季</h3><p>${l ? esc(pit ? pitchText(l) : lineText(l)) : STAT_NONE}</p></section>`; };
/* #804 part 3: game log, the last 10 nights of the season with his line, the opponent and the replay (一軍: play.html?t=<night>-<slot>; 二軍: ?f=<id>, only
 * when that record holds him on a roster). Rows come from the same file as the season line; a night without a record stays plain text. */
export const LOG_TITLE = '近 10 場';
const REPLAY_NOTE = '看重播';
/* #804 part 8: the same replay, started at his first plate appearance (a pitcher: his first pitch), play.html `&p=<id>` (render/pa_start.js) */
export const PA_NOTE = '看他的打席', PIT_NOTE = '看他投球';
const logRow = (d, id, p, s, { day, row }) => {
  const ix = TEAMS.findIndex(t => t.id === p.team), mine = ix >= 0 ? TEAMS[ix] : null;
  let vs = '', href = '';
  if (p.tier === 2) { const r = farmGameOn(d.farm, ix, day), has = r && r.opts && Array.isArray(r.opts.rosters) && r.opts.rosters.some(x => x && [...(x.bat || []), ...(x.bench || []), ...(x.pit || [])].some(q => q.id === id));
    if (has) { vs = TEAMS[r.teams.find(t => t !== ix)]; href = farmUrl(r.id); } }
  else if (mine) { const n = d.trial.nights.find(x => x.day === day), k = n ? n.games.findIndex(g => g.home === mine.id || g.away === mine.id) : -1;
    if (k >= 0) { const g = n.games[k]; vs = TEAMS.find(t => t.id === (g.home === mine.id ? g.away : g.home)); href = trialUrl(day, k); } }
  const text = p.role === 'P' ? pitGameText(row) : batGameText(row);
  return `<li>${esc(nightDate(d.trial.start, day))}　${vs ? `對 ${esc(vs.name || teamName(d, vs.id))}　` : ''}${esc(text)}${href ? ` <a class="farm-replay" href="${esc(href)}">${REPLAY_NOTE}</a> <a class="farm-replay" href="${esc(paLink(href, id))}">${p.role === 'P' ? PIT_NOTE : PA_NOTE}</a>` : ''}</li>`;
};
const logBox = (d, id, p) => { if (!d.trial || !d.stats || !d.today) return ''; const s = seasonAt(d.trial, d.today); if (!s || s.state === 'before') return '';
  const rows = (p.role === 'P' ? pitLog : batLog)(d.stats, id, s.season, s.day); return rows.length ? `<section class="game-log"><h3>${LOG_TITLE}</h3><ul>${rows.map(r => logRow(d, id, p, s, r)).join('')}</ul></section>` : ''; };
/* #804 part 6: career by season, one row per finished 試跑 season before today's (the season's own line is the box above). */
export const CAREER_TITLE = '歷年';
const careerBox = (d, id, p) => { if (!d.trial || !d.stats || !d.today) return ''; const s = seasonAt(d.trial, d.today); if (!s || s.state === 'before') return '';
  const rows = careerRows(d.stats, id, p.role, s.season); return rows.length ? `<section class="career"><h3>${CAREER_TITLE}</h3><ul>${rows.map(r => `<li>第 ${esc(r.season)} 季　${r.shape ? `${esc(shapeText(r.shape))}　` : ''}${esc(careerText(r.line, p.role === 'P'))}</li>`).join('')}</ul></section>` : ''; };
/* #438: a created player's place (二軍 / 自由市場) and one button to move him to the other (wired in site-page.js; POST /api/player/place) */
export { PLACE_TEXT };   /* #1307 part 4a: one constant with ui/agent.js (ui/place_text.js) */
/* #1296 part 4: a long sentence is not on the main path; it opens behind a small ⓘ (tap) */
export const info = t => `<details class="info"><summary aria-label="說明">ⓘ</summary><p>${esc(t)}</p></details>`;
const placeBox = p => { if (p.team != null || p.system === true || !PLACE_TEXT[p.place]) return ''; const to = p.place === 'second' ? 'free' : 'second';
  return `<p class="place-now">目前在${esc(PLACE_TEXT[p.place][0])} ${info(PLACE_TEXT[p.place][1])}${p.place === 'free' ? ' ' + lacksHtml('free') : ''} <button type="button" data-place="${to}">改去${esc(PLACE_TEXT[to][0])}</button> ${info(PLACE_TEXT[to][1])}</p><p class="place-msg" role="status" hidden></p>`; };
/* the create/edit entry (#341): the 我的球員 tab always links to the fan-agent page, whether or not a player exists yet */
export const AGENT_PAGE = 'agent.html';
/* #1029: no player yet = two side-by-side doors (a player / a guild as 領隊). #1303 part 1: one account = one role. `d.myGuild` ({ id, name, lead }, from
 * GET /api/guild, site-page.js; absent = none or unknown) decides: a 領隊 gets a 我的球團 card and no 建立球員 door; a player gets no 創團 door (a member a
 * plain 我的球團 link). The 領隊 is never 總教練: the NPC holds that seat until a real person takes it (GUILD_NOTE, behind ⓘ, #1296). */
export const GUILD_PAGE = 'guild.html', DOOR_PLAYER = ['建立球員', '🧢'], DOOR_GUILD = ['創領隊', '🏟'], DOOR_COACH = ['創教練', '📋'], MY_GUILD = '🏟 我的球團';
export const GUILD_NOTE = '創團的人當領隊；總教練先由電腦當，等真人來接。', LEAD_NONE = '你是領隊';
const doors = () => `<div class="doors"><a class="door" href="${AGENT_PAGE}"><span class="ico" aria-hidden="true">${DOOR_PLAYER[1]}</span><b>${DOOR_PLAYER[0]}</b></a><a class="door" href="${GUILD_PAGE}"><span class="ico" aria-hidden="true">${DOOR_GUILD[1]}</span><b>${DOOR_GUILD[0]}</b></a></div>${info(GUILD_NOTE)}`;
const guildCard = g => g && g.name ? `<p class="agent-entry my-guild"><a href="${GUILD_PAGE}">${MY_GUILD}：${esc(g.name)}</a></p>` : '';
const agentEntry = label => `<p class="agent-entry"><a href="${AGENT_PAGE}">${esc(label)}</a></p>`;
/* #435: 換球員 / 解約 (wired in site-page.js; the server does the release, functions/api/player/release.js) */
export const SWITCH_WARN = '舊球員會進自由市場；在別人簽走他之前，你可以把他取回。';
export const RELEASE_ASK = '再按一次，確定解約';
/* #1449 F8: 換球員 is a normal button; 解約 sits on its own row and is the one danger button. Both let the player go, so site-page.js asks for a second tap (RELEASE_ASK) */
const switchBox = () => `<p class="switch"><button type="button" data-act="switch">換球員</button></p><p class="release"><button type="button" class="danger" data-act="release">解約</button> ${info(SWITCH_WARN)}</p><p class="switch-msg" role="status" hidden></p>`;
/* `sub` = the hash segment after the tab: #me/train is the 訓練 screen (#429), drawn by train.js `mountTrain` */
/* #1072: 汗水 +N / LIFT_MAX under 綜合 (whole points of the effort lift); only a created player who has it (never the potential) */
export const sweatRow = p => Number.isFinite(p.lift) ? `<dt>汗水</dt><dd>+${esc(p.lift)} / ${LIFT_MAX}</dd>` : '';
/* #1093 part 1: 下一次覺醒抽 N / ROLL_EVERY under 汗水 (N = whole effort days since the last roll); hidden once age >= ROLL_LAST_AGE (no more rolls) and for a player without effort (never the potential) */
/* #1296 part 4: progress toward the next 覺醒 roll as a bar (width = N / ROLL_EVERY), the number stays beside it */
const rollBar = n => `<span class="bar" role="img" aria-label="${n} / ${ROLL_EVERY}"><i style="width:${Math.round(100 * n / ROLL_EVERY)}%"></i></span>`;
/* #1307 part 4b: off a team (`offTeam`, ui/site/shared.js mergeCreated) a 覺醒 crossing is skipped, not banked: a lock icon before the bar */
export const ROLL_LOCK = ['🔒', '沒有球團，這段不抽覺醒'];
const rollLock = p => (p.offTeam === true ? `<span class="roll-lock" role="img" aria-label="${ROLL_LOCK[1]}" title="${ROLL_LOCK[1]}">${ROLL_LOCK[0]}</span> ` : '');
/* #1093 part 6: link from the 覺醒 row to the public odds page (odds.html, #1209), where the roll odds are published */
export const ODDS_LINK = ['機率怎麼算', 'odds.html'];
export const rollRow = p => Number.isFinite(p.effort) && p.effort >= 0 && p.age < ROLL_LAST_AGE ? `<dt>覺醒</dt><dd>${rollLock(p)}${rollBar(Math.floor(p.effort) % ROLL_EVERY)} ${esc(Math.floor(p.effort) % ROLL_EVERY)} / ${ROLL_EVERY}</dd>` : '';
export const oddsRow = p => rollRow(p) ? `<dt>機率</dt><dd><a class="roll-odds" href="${ODDS_LINK[1]}">${ODDS_LINK[0]}</a></dd>` : '';
/* #1093 part 3: 最多還剩 N 抽 (league/training.js rollsLeft); shown honestly as 0 from ROLL_LAST_AGE, only for a player with effort */
export const leftRow = p => Number.isFinite(p.effort) && p.effort >= 0 && rollsLeft(p.age) !== null ? `<dt>剩餘</dt><dd>剩 ${esc(rollsLeft(p.age))} 抽</dd>` : '';
/* #1093 part 4: the 覺醒 reveal, shown once. A win reads 「長打覺醒 +3」 (the ability the split named it after; a label only), the jackpot 「大覺醒 +19」; a win without a name 「覺醒！+N」.
 * `seen` = the highest roll k this browser already showed for the player (localStorage SEEN_KEY + id, kept by site-page.js); only wins with k > seen show. */
export const SEEN_KEY = 'cloudball.rollSeen.';
export const winText = r => (r.jack ? `大覺醒 +${r.won}` : ABILITY_LABEL[r.name] ? `${ABILITY_LABEL[r.name]}覺醒 +${r.won}` : `覺醒！+${r.won}`);
export const unseenWins = (p, seen) => (Array.isArray(p.rolls) ? p.rolls : []).filter(r => r && r.won > 0 && r.k > (Number.isFinite(seen) ? seen : 0));
export const lastRoll = p => (Array.isArray(p.rolls) ? p.rolls : []).reduce((a, r) => (r && r.k > a ? r.k : a), 0);
/* #1299 part d2: 「▶ 看覺醒」 after a win whose game this browser kept (ui/roll_clip.js rollClip; `book` = d.rollClips); none kept = no button */
export const CLIP_BTN = '▶ 看覺醒';
export const clipBtn = (r, book) => { const href = rollClip(book, r); return href ? ` <a class="roll-clip" href="${esc(href)}">${CLIP_BTN}</a>` : ''; };
export const revealBox = (p, seen, book) => { const w = unseenWins(p, seen); return w.length ? `<p class="reveal" role="status">${w.map(r => esc(winText(r)) + clipBtn(r, book)).join('　')}</p>` : ''; };
/* #1093 part 5: the 覺醒 history (every win so far, oldest first, 「第 k 抽　長打覺醒 +1」); stays after the reveal is seen; lost rolls are not
 * recorded, the potential never shows. Left out for a player with no win. */
export const historyBox = (p, book) => { const w = unseenWins(p, 0).sort((a, b) => a.k - b.k);
  return w.length ? `<section class="roll-log"><h3>覺醒紀錄</h3><ol>${w.map(r => `<li>第 ${esc(r.k)} 抽　${esc(winText(r))}${clipBtn(r, book)}</li>`).join('')}</ol></section>` : ''; };
/* #1297 part 2: rank title as an icon badge beside the name (text-light UI, #1296). Rank among every player in the site
 * data (teams, 二軍, 自由市場, 系統); only 傳奇 / 明星 get a badge, 主力 shows none. Display only (rules 10, W16). */
export { leagueOveralls };
export const titleBadge = (d, p) => badgeOf(p, leagueOveralls(d));
/* #1307 part 4b: status lights, green = has it, grey = not (league/team_perks.js perksOf). 二軍 = tier 2 (a created player's place or a
 * team's 二軍); 球團 = a guild seat at his last game (no record = the 系統工會 seat every new player gets, #916). Icons first (#1296).
 * 領隊加成 = his guild had a real 領隊 at his last game (`leaderOn`, part 4c). Only for a created player (系統 and league rows have no seat). */
export const LIGHTS = [['farmGames', '⚾', '二軍'], ['guildWar', '🏟', '球團'], ['leaderBonus', '👑', '領隊加成']];
export const lightsRow = p => { if (p.system === true || !('place' in p)) return '';
  const on = perksOf({ place: p.tier === 2 ? 'second' : 'free', inGuild: p.offTeam !== true, realLeader: p.leaderOn === true });
  return `<dt>身分</dt><dd class="lights">${LIGHTS.map(([k, ico, name]) => `<span class="light ${on[k] ? 'on' : 'off'}" role="img" aria-label="${name}${on[k] ? '' : '：沒有'}">${ico} ${name}</span>`).join(' ')}</dd>`; };
/* #1449 part 2 (F3): the last finished pick, kept by play.html (ui/pick_end.js LAST_PICK_KEY), under the 打友誼賽 button */
const lastBox = (d, p, id) => { const t = lastText(d.lastPick, p, ABILITY_LABEL, id); return t ? `<p class="last-pick" role="status">${esc(t)}</p>` : ''; };
/* #1450 part 3: the ball card. 綜合 is one bar on the page scale OVR_LO..OVR_HI (the same 40-80 scale as the 二軍 rows, #1455); each ability is a bar on 1-100. */
export { OVR_LO, OVR_HI };   /* the scale lives in me_summary.js (#1633: the 一軍 line bar draws on it too) */
export const MORE_LABEL = '細節';
const pctOf = (v, lo, hi) => Math.max(0, Math.min(100, Math.round(100 * (Number(v) - lo) / (hi - lo)))) || 0;
const abilBars = p => { const e = Object.entries(p.abilities || {}).filter(([k, v]) => Number.isFinite(Number(v)) && k !== 'pot'); return e.length ? `<ul class="bc-abil">${e.map(([k, v]) => `<li><span>${esc(ABILITY_LABEL[k] || k)}</span><span class="abar" role="img" aria-label="${esc(ABILITY_LABEL[k] || k)} ${esc(v)}"><i style="width:${pctOf(v, 0, 100)}%"></i></span><b class="num">${esc(v)}</b></li>`).join('')}</ul>` : ''; };
const ballCard = (d, p, where) => `<div class="ballcard"><div class="bc-head"><h2>${esc(p.name)}${titleBadge(d, p)}</h2><span class="bc-tag">${pos(p)}　${where}</span></div><div class="bc-ovr"><span>綜合</span><span class="obar" role="img" aria-label="綜合 ${esc(p.overall)}"><i style="width:${pctOf(p.overall, OVR_LO, OVR_HI)}%"></i></span><b class="num">${esc(p.overall)}</b></div>${abilBars(p)}</div>`;
export function view(d, id, sub) {
  const p = id != null && id !== '' ? d.players[id] : null;
  if (!id) return d.myGuild && d.myGuild.lead ? empty(LEAD_NONE) + guildCard(d.myGuild) : empty('還沒有球員') + doors();
  /* #1398: a remembered id the site data does not hold (older than the newest page, or stale) still gets the create menu, 管理球員 and the 我的球團 card */
  if (!p) return empty('找不到球員') + doors() + agentEntry('管理球員') + guildCard(d.myGuild);
  if (sub === 'train') return trainShell;
  const where = p.team == null ? TIER_LABEL[p.tier === 2 ? 2 : 3] : p.tier === 3 ? TIER_LABEL[3] : `${esc(teamName(d, p.team))}　${esc(TIER_LABEL[p.tier] || '')}`;
  /* #1449 F1 / F2: the first thing under the name is 「打友誼賽」 (the growth path, owner 12-02); the old 訓練 (九宮格) link is gone, #me/train still draws */
  /* #1450 part 3: the ball card is layer one (name, 綜合 drawn on one 40-80 scale, his abilities as bars on 1-100); the numbers table, stats, report and
   * switch live in layer two (<details>, closed). 打友誼賽 stays right under the card, before the first <dl> (#1449 F1).
   * #1633 part 1: three tiles (今晚 / 上一場 / 成長, ui/site/me_summary.js) close layer one, right under the button and above 細節. */
  const layer2 = `<details class="more"><summary>${MORE_LABEL}</summary><dl><dt>位置</dt><dd>${pos(p)}</dd><dt>年齡</dt><dd>${esc(p.age)}</dd><dt>綜合</dt><dd class="num">${esc(p.overall)}</dd>${sweatRow(p)}${rollRow(p)}${oddsRow(p)}${leftRow(p)}<dt>目前</dt><dd>${where}</dd>${lightsRow(p)}<dt aria-label="狀態">🚩</dt><dd class="callup">${esc(callupText(d.players, id))}</dd><dt>能力</dt><dd>${abilityText(p) || '—'}</dd></dl>${historyBox(p, d.rollClips)}${placeBox(p)}${statBox(d, id, p)}${logBox(d, id, p)}${careerBox(d, id, p)}${reportBox(d, id, p)}${switchBox()}</details>`;
  return `<section class="me">${ballCard(d, p, where)}${ctaHtml()}${lastBox(d, p, id)}${summaryHtml(d, summaryOf(d, id))}${revealBox(p, d.rollSeen, d.rollClips)}${layer2}${agentEntry('管理球員')}${guildCard(d.myGuild)}</section>`;
}
