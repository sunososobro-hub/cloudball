/* #1633 part 1: the first layer of 「我的」 answers three things at a glance: tonight (does he play, where, when), last time (the last game he or his
 * 球團 was in, win or loss) and growth (汗水 as a bar, the distance to the 一軍 line as a bar). Pure: site data in, data or an HTML string out; no DOM,
 * clock, network or game maths (rule 10): every number is read from the published files or from the call-up rule's own line (league/callup.js).
 *
 *   summaryOf(d, id) -> null (no such player) | { tonight, last, growth }
 *     tonight  { kind: 'guild', state, time, guild, opp?, home?, mine?, theirs? }   a player with a 球團 seat: the 球團賽 kicks off at KICKOFF_TEXT (Taipei).
 *                state 'wait' = the night's lock is not public yet (it goes out LEAD_SEC before kickoff, so the opponent is unknown, never guessed);
 *                'set' = today's lock pairs his 球團 (`opp`, `home` = at his own park; `in` = his name is among that 球團's members in the lock, absent when the lock has no member list); 'rest' = the lock has pairings but none for his 球團;
 *                'done' = today's night file has the game (`mine` : `theirs`).
 *              { kind: 'team', home, away, date }   a league-roster 一軍 player whose team is paired tonight (league/site/season.json)
 *              { kind: 'none', why: 'free' | 'off' }   nothing tonight: no 球團 seat / his team has no game
 *     last     { kind: 'guild' | 'team' | 'friendly', mine, theirs, win, date?, opp?, line? } | null (no game yet).
 *              Order: his team's newest recorded game with his own line (league rows), his 球團's newest night, then this browser's last 友誼賽
 *              (`d.lastFriendly` = ui/friendly_log.js readLast, any 友誼賽 read back with or without a pick; else `d.lastPick`). A 友誼賽 played
 *              on a later day than the 球團's newest night comes first (#1634 part 5).
 *     growth   { sweat: { n, max } | null, line: { pos, line, ovr, gap } | null, up }   `up` = already 一軍; `gap` = whole points below the line (0 = at it)
 *   #1633 part 5: a 球團 game's `line` is his own box line of that night (`d.guildShard` = the line shard of the season, league/guild_lines.js nightLineText); guildLineSource(d, id) -> { url, key } names the shard the page fetches.
 *   summaryHtml(d, s)  the three tiles (今晚 / 上一場 / 成長); '' for null.
 * `d.nights` = the public night files of the last nights, newest first, and `d.lock` = today's lock (ui/site-page.js; absent = not loaded: 'wait').
 * #1633 part 2: the 首頁 draws the same tiles under 我的球員 (ui/site/home.js). The 球團 comes from GET /api/guild, asked only on 我的, so the page keeps
 * a copy in the browser (GUILD_COPY_KEY) and the front page costs no Functions call:
 *   packGuild(g, pid) -> the text to store ('' = nothing worth keeping: no 球團 or no player)
 *   readGuild(text, pid) -> { id, name, lead } | null (broken text, or a copy kept for another player)
 * #1633 part 3: promoted / sent down is an event on the 成長 tile. The site data holds only today's tier, so the page keeps the last tier this browser
 * showed (TIER_SEEN_KEY, written after each draw of 我的 / 首頁) and the tile marks a change once:
 *   packTier(p, pid) -> the text to store ('' = no tier or no player)
 *   tierMove(text, p, pid) -> { dir: 'up' | 'down', from, to } | null (nothing kept yet, kept for another player, or the same tier)
 *   summaryOf reads `d.tierSeen` (the stored text) into growth.move. */
import { esc, teamName, TIER_LABEL } from './shared.js';
import { KICKOFF_UTC_HOUR, TAIPEI_OFFSET_SEC } from '../../league/guild_nightly.js';
import { sideName } from '../../league/guild_night.js';
import { SYSTEM_GUILDS } from '../../league/system_guild.js';
import { weakestAt, slotPos, FIRST_TIER } from '../../league/callup.js';
import { LIFT_MAX } from '../../league/training.js';
import { seasonAt, nightDate } from '../../league/season_site.js';
import { batLog, pitLog, batGameText, pitGameText } from '../../league/player_stats.js';
import { memberKey, shardUrl, nightLineText } from '../../league/guild_lines.js';

export const OVR_LO = 40, OVR_HI = 80;   /* the page scale of 綜合 (the ball card and the 二軍 rows draw the same one, #1450 / #1455) */
const HOUR_SEC = 3600, DAY_HOURS = 24;
export const KICKOFF_TEXT = `${String((KICKOFF_UTC_HOUR + TAIPEI_OFFSET_SEC / HOUR_SEC) % DAY_HOURS).padStart(2, '0')}:00`;
export const SUM_LABEL = { tonight: '今晚', last: '上一場', growth: '成長', none: '沒有比賽', rest: '休兵', noGame: '尚無出賽', inLock: '在今晚名單', outLock: '不在今晚名單', wait: '對手開賽前公布', guildGame: '球團賽', friendly: '友誼賽', sweat: '汗水', line: '一軍線', up: '一軍', fin: '終', win: '勝', loss: '敗', tie: '和', free: '沒有球團', moveUp: '升上', moveDown: '降到' };

export { GUILD_COPY_KEY, packGuild, readGuild } from '../guild_copy.js';   /* #1633 part 4: moved so guild.html can keep the copy too */

const idText = v => (v == null ? '' : String(v));
export const TIER_SEEN_KEY = 'cloudball.tierSeen';
const tierOf = p => (p && Number.isInteger(Number(p.tier)) && Number(p.tier) > 0 ? Number(p.tier) : null);
export const packTier = (p, pid) => (tierOf(p) !== null && idText(pid) ? JSON.stringify({ pid: idText(pid), tier: tierOf(p) }) : '');
export function tierMove(text, p, pid) {
  let k = null; try { k = JSON.parse(text || 'null'); } catch (e) { k = null; }
  const to = tierOf(p), from = k && typeof k === 'object' && idText(pid) && k.pid === idText(pid) ? tierOf(k) : null;
  return to === null || from === null || from === to ? null : { dir: to < from ? 'up' : 'down', from, to };   /* tier 1 = 一軍: a lower number is higher */
}

const num = v => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
const mmdd = date => (/^\d{4}-\d{2}-\d{2}$/.test(String(date)) ? `${+date.slice(5, 7)}/${+date.slice(8, 10)}` : '');
/* a 球團 name: today's lock, the visitor's own 球團, a 系統球團, a computer team (league name + 🖥), else the id */
function guildNames(d) {
  const out = Object.fromEntries(SYSTEM_GUILDS.map(g => [g.id, g.name]));
  for (const g of (d.lock && Array.isArray(d.lock.guilds) ? d.lock.guilds : [])) if (g && typeof g.id === 'string' && g.name) out[g.id] = g.name;
  if (d.myGuild && d.myGuild.id && d.myGuild.name) out[d.myGuild.id] = d.myGuild.name;
  return out;
}
const gameOf = (list, gid) => (Array.isArray(list) ? list.find(x => x && (x.home === gid || x.away === gid)) : null);
/* a night file score is [away, home] (league/night_view.js); null when the row has none */
const scoreFor = (g, gid) => { const a = g && Array.isArray(g.score) ? num(g.score[0]) : null, h = g && Array.isArray(g.score) ? num(g.score[1]) : null; return a === null || h === null ? null : g.home === gid ? { mine: h, theirs: a } : { mine: a, theirs: h }; };
/* a created player has a 球團 seat unless his last game says he had none (`offTeam`, ui/site/shared.js mergeCreated); the visitor's own 球團 settles it */
const hasSeat = (d, p) => !!(d.myGuild && d.myGuild.id) || (p.team == null && p.system !== true && 'place' in p && p.offTeam !== true);

/* #1633 part 6: does today's lock list his player among his 球團's members? The lock is public data and carries names only (no ids), so the name settles it;
 * null = the lock has no member list for that 球團 (old file): nothing is said. A listed member can still sit out when the roster has no free seat (league/guild_roster.js). */
function inLock(lock, gid, p) {
  const g = Array.isArray(lock.guilds) ? lock.guilds.find(x => x && x.id === gid) : null;
  if (!g || !Array.isArray(g.members)) return null;
  return g.members.some(m => m && m.player && m.player.name === p.name);
}

function tonightOf(d, p) {
  if (p.team != null && p.system !== true && !('place' in p)) {
    const s = d.trial && d.today ? seasonAt(d.trial, d.today) : null, g = p.tier === FIRST_TIER && s && s.state !== 'over' ? gameOf(s.tonight, p.team) : null;
    return g ? { kind: 'team', home: g.home, away: g.away, date: nightDate(d.trial.start, s.day) } : { kind: 'none', why: 'off' };
  }
  if (!hasSeat(d, p)) return { kind: 'none', why: 'free' };
  const gid = d.myGuild && d.myGuild.id ? d.myGuild.id : '', names = guildNames(d), out = { kind: 'guild', state: 'wait', time: KICKOFF_TEXT, guild: gid ? names[gid] : '' };
  const lock = d.lock && d.lock.date === d.today && Array.isArray(d.lock.pairs) ? d.lock : null;
  if (!gid || !lock) return out;
  const pair = gameOf(lock.pairs, gid);
  if (!pair) return { ...out, state: 'rest' };
  const opp = sideName(names, pair.home === gid ? pair.away : pair.home), home = pair.home === gid;
  const night = (Array.isArray(d.nights) ? d.nights : []).find(n => n && n.date === d.today), sc = night ? scoreFor(gameOf(night.games, gid), gid) : null;
  const inn = inLock(lock, gid, p), seat = inn === null ? {} : { in: inn };
  return sc ? { ...out, state: 'done', opp, home, ...sc, ...seat } : { ...out, state: 'set', opp, home, ...seat };
}

/* the last 友誼賽: the read-back record first (any game, with its day, opponent and his line), else the finished pick; day '' = unknown */
function friendlyLast(d) {
  const r = d.lastFriendly, f = d.lastPick;
  if (r && num(r.mine) !== null && num(r.theirs) !== null) {
    const out = { kind: 'friendly', ...result(num(r.mine), num(r.theirs)) };
    if (mmdd(r.day)) out.date = mmdd(r.day);
    if (r.opp) out.opp = String(r.opp);
    if (r.line) out.line = String(r.line);
    return { day: typeof r.day === 'string' ? r.day : '', out };
  }
  return f && num(f.mine) !== null && num(f.theirs) !== null ? { day: '', out: { kind: 'friendly', ...result(num(f.mine), num(f.theirs)) } } : null;
}
const result = (mine, theirs) => ({ mine, theirs, win: mine > theirs ? true : mine < theirs ? false : null });
function lastOf(d, p, id) {
  /* a league-roster player: his own newest line of the season and that night's score (league/site/player_stats.json + season.json) */
  const s = d.trial && d.stats && d.today ? seasonAt(d.trial, d.today) : null;
  if (s && s.state !== 'before' && p.team != null) {
    const rows = (p.role === 'P' ? pitLog : batLog)(d.stats, id, s.season, s.day), r = rows.length ? rows[0] : null;   /* newest first */
    const n = r ? d.trial.nights.find(x => x.day === r.day) : null, g = n ? gameOf(n.games, p.team) : null, sc = scoreFor(g, p.team);
    if (r && sc) return { kind: 'team', ...result(sc.mine, sc.theirs), date: mmdd(`0000-${nightDate(d.trial.start, r.day)}`), opp: teamName(d, g.home === p.team ? g.away : g.home), line: p.role === 'P' ? pitGameText(r.row) : batGameText(r.row) };
  }
  const fr = friendlyLast(d), gid = d.myGuild && d.myGuild.id ? d.myGuild.id : '';
  const gn = gid ? guildNightOf(d, gid) : null;
  if (gn) {
    const { n, g, sc } = gn, line = nightLineText(d.guildShard, memberKey(gid, p.name), n.night);   /* #1633 part 5: his own line of that night, from the line shard */
    return fr && fr.day > n.date ? fr.out : { kind: 'guild', ...result(sc.mine, sc.theirs), date: mmdd(n.date), opp: sideName(guildNames(d), g.home === gid ? g.away : g.home), ...(line ? { line } : {}) };
  }
  return fr ? fr.out : null;
}
/* the newest night file (not after today) with a scored game of his 球團: { n, g, sc } | null */
function guildNightOf(d, gid) {
  for (const n of (Array.isArray(d.nights) ? d.nights : [])) {
    const g = n && typeof n.date === 'string' && (!d.today || n.date <= d.today) ? gameOf(n.games, gid) : null, sc = scoreFor(g, gid);
    if (sc) return { n, g, sc };
  }
  return null;
}
/* #1633 part 5: which line shard the page must fetch for 上一場: { url, key } of his 球團's newest scored night, or null (no 球團, no such night, no season or night number) */
export function guildLineSource(d, id) {
  const p = d && d.players && id != null && id !== '' ? d.players[id] : null, gid = d && d.myGuild && d.myGuild.id ? d.myGuild.id : '', gn = p && gid ? guildNightOf(d, gid) : null;
  return gn && p.name && Number.isInteger(gn.n.season) && Number.isInteger(gn.n.night) ? { url: shardUrl(gn.n.season, memberKey(gid, p.name)), key: memberKey(gid, p.name) } : null;
}

function growthOf(d, p, id) {
  const sweat = num(p.lift) !== null ? { n: num(p.lift), max: LIFT_MAX } : null, up = p.tier === FIRST_TIER, ovr = num(p.overall);
  const pos = slotPos(p), w = up ? undefined : weakestAt(d.players, pos);
  return { sweat, up, line: Number.isFinite(w) && ovr !== null ? { pos, line: w, ovr, gap: Math.max(0, Math.ceil(w - ovr)) } : null, move: tierMove(d.tierSeen, p, id) };
}

export function summaryOf(d, id) {
  const p = d && d.players && id != null && id !== '' ? d.players[id] : null;
  return p ? { tonight: tonightOf(d, p), last: lastOf(d, p, id), growth: growthOf(d, p, id) } : null;
}

const pct = (v, lo, hi) => Math.max(0, Math.min(100, Math.round(100 * (v - lo) / (hi - lo)))) || 0;
const tile = (cls, head, body) => `<div class="ms-tile ${cls}"><h3>${head}</h3>${body}</div>`;
function tonightTile(d, t) {
  const L = SUM_LABEL;
  if (t.kind === 'none') return tile('ms-off', L.tonight, `<b class="ms-big">—</b><span>${t.why === 'free' ? `🔒 ${L.free}` : L.none}</span>`);
  if (t.kind === 'team') return tile('ms-on', L.tonight, `<b class="ms-big num">${esc(t.date.replace('-', '/'))}</b><span>${esc(teamName(d, t.away))} <i>@</i> ${esc(teamName(d, t.home))}</span>`);
  if (t.state === 'rest') return tile('ms-off', L.tonight, `<b class="ms-big">—</b><span>${esc(t.guild)}　${L.rest}</span>`);
  const pair = t.opp ? (t.home ? `${esc(t.opp)} <i>@</i> ${esc(t.guild)}` : `${esc(t.guild)} <i>@</i> ${esc(t.opp)}`) : `🏟 ${esc(t.guild || L.guildGame)}`;
  const big = t.state === 'done' ? `<b class="ms-big num">${esc(t.mine)} : ${esc(t.theirs)}</b><em class="ms-fin">${L.fin}</em>` : `<b class="ms-big num">${esc(t.time)}</b>`;
  return tile('ms-on', L.tonight, `${big}<span>${pair}</span>${t.state === 'wait' ? `<small>${L.wait}</small>` : t.in === true ? `<small>${L.inLock}</small>` : t.in === false && t.state === 'set' ? `<small>${L.outLock}</small>` : ''}`);
}
function lastTile(l) {
  const L = SUM_LABEL;
  if (!l) return tile('ms-off', L.last, `<b class="ms-big">—</b><span>${L.noGame}</span>`);
  const mark = l.win === true ? `<em class="ms-res win">${L.win}</em>` : l.win === false ? `<em class="ms-res loss">${L.loss}</em>` : `<em class="ms-res">${L.tie}</em>`;
  const what = `${l.date ? `${esc(l.date)}　` : ''}${l.kind === 'friendly' ? `${L.friendly}${l.opp ? `　對 ${esc(l.opp)}` : ''}` : l.opp ? `對 ${esc(l.opp)}` : L.guildGame}`;
  return tile('ms-on', L.last, `<b class="ms-big num">${esc(l.mine)} : ${esc(l.theirs)}</b>${mark}<span>${what}</span>${l.line ? `<small>${esc(l.line)}</small>` : ''}`);
}
function growthTile(g) {
  const L = SUM_LABEL, rows = [];
  if (g.sweat) rows.push(`<li><span>${L.sweat}</span><span class="ms-bar" role="img" aria-label="${L.sweat} +${esc(g.sweat.n)} / ${esc(g.sweat.max)}"><i style="width:${pct(g.sweat.n, 0, g.sweat.max)}%"></i></span><b class="num">+${esc(g.sweat.n)}</b></li>`);
  if (g.up) rows.push(`<li><span>${L.up}</span><span class="ms-bar full" role="img" aria-label="${L.up}"><i style="width:100%"></i></span><b>✓</b></li>`);
  else if (g.line) rows.push(`<li><span>${L.line}</span><span class="ms-bar" role="img" aria-label="${esc(g.line.pos)} ${L.line} ${esc(g.line.line)}，他 ${esc(g.line.ovr)}"><i style="width:${pct(g.line.ovr, OVR_LO, OVR_HI)}%"></i><u style="left:${pct(g.line.line, OVR_LO, OVR_HI)}%"></u></span><b class="num">${g.line.gap ? `−${esc(g.line.gap)}` : '✓'}</b></li>`);
  const mv = g.move && TIER_LABEL[g.move.to] ? `<em class="ms-move ${g.move.dir}">${g.move.dir === 'up' ? `↑ ${L.moveUp}` : `↓ ${L.moveDown}`}${esc(TIER_LABEL[g.move.to])}</em>` : '';
  return tile(rows.length || mv ? 'ms-on' : 'ms-off', L.growth, `${mv}${rows.length ? `<ul class="ms-rows">${rows.join('')}</ul>` : mv ? '' : `<b class="ms-big">—</b>`}`);
}
export function summaryHtml(d, s) {
  return s ? `<section class="me-sum" aria-label="近況">${tonightTile(d, s.tonight)}${lastTile(s.last)}${growthTile(s.growth)}</section>` : '';
}
