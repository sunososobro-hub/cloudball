/* Guild page (guild.html, #800 part 1): found a guild (name; no base team since #1001), see its page. Same account as agent.html: the random key kept in
 * localStorage, sent as a Bearer header; the server judges every choice again (functions/lib/guild.js). No answer = 「還沒開放」. */
import { seasonAt } from '../league/season_site.js';
import { guildPower } from '../league/guild_power.js';
import { baseFor, tierMedian } from '../league/guild_base.js';
import { TEAMS } from '../league/teams.js';
import { ENGINE_PIN } from '../league/engine_pin.js';
import { dayKey } from './day_key.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { ROSTERS } from '../league/players.js';
import { oddsFor } from './odds_client.js';
import { pickChoices, pickBox } from './pick_box.js';
import { matchupOf, whoOf, pickBody, lockGame, leadOnly, leadBody } from './friendly_pick.js';
import { applyChoice, cleanChoice, playSlot, choiceParam, startsGame, PEN, DEFAULT_CHOICE } from '../league/friendly_choice.js';
import { choiceBox, choiceBars, barsRow } from './choice_box.js';   /* #1299 part b2: 打序 / 打法 chips + 勝率 bars */
import { friendlyLink } from '../league/friendly_link.js';
import { pickParam } from './pick_end.js';
import { myMemberIndex } from '../league/practice_guild.js';   /* #1299 part c: his seat in the 友誼賽 link (me=), for 「看他的精華」 */
import { memberKey, shardUrl, memberText, GUILD_NONE } from '../league/guild_lines.js';
import { nightGameUrl } from '../league/night_game.js';
import { guildRecord, recordText, entryText, STANDINGS_URL, nightUrl, lockUrlOf, lastNightText, lastNightGameIndex, standingsRows, seasonUrl, closedSeasonOf, seasonEndText } from '../league/guild_record.js';
import { lockUrl, versusOpponents } from '../league/guild_versus.js';
import { logLines } from '../league/guild_log.js';
import { recruitRows, recruitPages, positionsOf, inviteText } from '../league/guild_recruit.js';
import { coachNote } from './guild_coach.js';
import { guildRoles, NPC_REF } from '../league/system_guild.js';
import { lineupSeats, ROTATION_SLOTS } from '../league/guild_lineup_view.js';
import { GUILD_SEATS } from '../league/guild_seats.js';
import { EFFORT_GAMES_FULL, utc8Day, gamesToday } from '../league/effort.js';
import { CLIPS_KEY, growthDayAt, gameClip, keepClip, readBook } from './roll_clip.js';   /* #1299 part d2: keep the clip of each counted game for 「看覺醒」 */
import { mySpot, movedItems } from './moved_row.js';   /* #1299 part e: the 友誼賽 "what moved" row */
import { callupOf } from './site/train.js';
import { marketView, WANTED_TITLE, RECOMMEND_TITLE, WANTED_NONE } from './guild_market.js';
import { sampleOr, mirrorOdds, PREVIEW_WHY, PREVIEW_NOTE, SAMPLE_FREE_Q } from './sample-api.js';
import { freeMine, isFreeGuildId } from '../league/friendly_free.js';
import { isMemberView, memberTitle, foldMember } from './guild_member.js';   /* #1449 F5: a member's page = team name, 友誼賽, the rest folded */
import { startControl } from './friendly_start.js';   /* #1634 part 1: 開始 waits for the odds; no 預測 picked = asked once */
import { LOG_KEY, LAST_KEY, readLog, keepGame, cardOf, rowText, resultCard, logList, lastFriendly } from './friendly_log.js';   /* #1634 part 3: the result card + the last few 友誼賽 */
import { friendlyResultAt } from '../league/friendly_result.js';
import { engineUrl, localHost, isServedCommit } from '../league/replay.js';
import { FRIENDLY_ANCHOR } from './friendly_cta.js';   /* #1449 F1: 打友誼賽 lands on guild.html#friendly; the block is first on the page */   /* #1307 part 3b: a guildless player's 友誼賽 */
import { GUILD_COPY_KEY, PLAYER_ID_KEY, copyStep } from './guild_copy.js';   /* #1633 part 4: guild.html keeps the 球團 copy the 首頁 summary reads */
const KEY_NAME = 'cloudball.agentKey';
const POS = { C: '捕手', '1B': '一壘手', '2B': '二壘手', '3B': '三壘手', SS: '游擊手', LF: '左外野', CF: '中外野', RF: '右外野', DH: '指定打擊', SP: '先發投手', MR: '中繼投手', RP: '後援投手', CL: '終結投手' };
const WHY = { [PREVIEW_WHY]: PREVIEW_NOTE, already: '你已經有一支球團了。', name: '這個團名已經有人用了，換一個。', full: '這支球團的位置滿了。', none: '找不到這支球團。', leader: '領隊不能離團。', coach: '只有總教練能排打序。', member: '找不到這位隊員。', taken: '他已經在別的球團了。', notsys: '這位球員不能直接簽下，請用複製邀請。', limit: '今天換太多次了，明天再試。', autolimit: '今天自動招募的建團名額已用完，明天再試，或改選手動招募。', invalid: '團名或球隊有誤，請重新選。', role: '一個帳號只能當領隊或球員，不能兩個都當。', key: '帳號有問題，請回自創球員頁重新開始。', unknown: '找不到你的帳號，請先到自創球員頁。' };
/* #1046: 創團 choices (the server's RECRUIT_AUTO / RECRUIT_MANUAL, functions/lib/guild.js), the form's default first */
const RECRUIT_AUTO = 'auto', RECRUIT_MANUAL = 'manual';
const RECRUIT = [[RECRUIT_AUTO, '自動招募', '創團時馬上用系統球員把空位補滿。'], [RECRUIT_MANUAL, '手動招募', '空位先留著，之後自己簽系統球員、複製邀請或按自動補滿。']];
/* #1303 part 4: the 領隊 has no player and takes no seat; `taken` = seats held (older answers without it: every member row) */
const takenOf = g => (Number.isFinite(g.taken) ? g.taken : g.members.length);
const countText = (g, seats) => `${takenOf(g)}／${seats}`;
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const say = (text, err) => { const s = $('status'); s.textContent = text; s.hidden = !text; s.classList.toggle('err', !!err); };
const getKey = () => { try { return localStorage.getItem(KEY_NAME); } catch (e) { return null; } };
/* #1303: a 領隊 needs no player, so this page makes the account key itself when the browser has none (the same sign-up as agent.html: POST /api/agent) */
const newKey = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
/* false = the browser keeps no storage; a refused or closed sign-up drops the key and the page's GET then says why (closed, limit, ...) */
async function register() {
  const k = newKey();
  try { localStorage.setItem(KEY_NAME, k); if (localStorage.getItem(KEY_NAME) !== k) return false; } catch (e) { return false; }
  try { const res = await fetch('/api/agent', { method: 'POST', headers: { authorization: `Bearer ${k}` }, cache: 'no-store' }); if (res.ok) return true; } catch (e) { /* below */ }
  try { localStorage.removeItem(KEY_NAME); } catch (e) { /* storage blocked */ }
  return true;
}

/* #1141 part 3: on the GitHub Pages mirror every /api call answers from ui/sample-api.js (a sample guild, writes refused) and never leaves the browser */
const isMirror = () => !!sampleOr(globalThis.SITE, '/api/guild', {});
/* #1633 part 4: a real answer settles the browser copy of his 球團 (the mirror's sample is never kept); create / join answers carry the guild too */
function keepGuildCopy(body) {
  if (isMirror()) return;
  try { const step = copyStep(body, localStorage.getItem(PLAYER_ID_KEY) || ''); if (step && step.save) localStorage.setItem(GUILD_COPY_KEY, step.save); else if (step && step.drop) localStorage.removeItem(GUILD_COPY_KEY); } catch (e) { /* storage blocked */ }
}
async function api(method, body, path = '') {
  const sample = sampleOr(globalThis.SITE, '/api/guild' + path, { method }); if (sample) return sample;
  try {
    const headers = { authorization: `Bearer ${getKey()}` }; if (body) headers['content-type'] = 'application/json';
    const res = await fetch('/api/guild' + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    const json = await res.json().catch(() => null);
    return { status: res.status, body: json && typeof json === 'object' ? json : null };
  } catch (e) { return { status: 0, body: null }; }
}
/* #1073: 汗水. One small POST per started 友誼賽 (at the moment a game starts) credits his daily growth bonus on the server
 * (POST /api/player/game, league/effort.js: 3 games = a full day, more add nothing). The game itself is never sent. No key / no player / closed = no count, the game still plays. */
const sweat = { n: 0, id: null, created: null };
/* #1303 part 5b: a playerless 領隊 (one account = one role) plays his guild's 友誼賽 with team picks only; the lock goes to POST /api/guild/pred
 * (no growth credit, no 汗水). role = what GET /api/guild said (hasPlayer, leadGames = his locks today); lead = this box is in that mode. */
const role = { hasPlayer: null, leadGames: 0 };
let lead = false;
const authHeader = () => ({ authorization: `Bearer ${getKey()}` });
async function loadSweat() {
  sweat.n = 0; sweat.id = null; if (!getKey() || isMirror()) return;
  if (lead) { sweat.n = Math.min(EFFORT_GAMES_FULL, role.leadGames); return; }   /* his slate game n = his locks today + 1 */
  try { const res = await fetch('/api/player', { headers: authHeader(), cache: 'no-store' }), b = res.ok ? await res.json() : null, p = b && b.player && b.player.player; if (p) { sweat.n = gamesToday(p, utc8Day(Date.now())); sweat.id = b.player.id ?? p.id ?? null; sweat.created = Number.isFinite(b.player.created) ? b.player.created : null; } } catch (e) { /* no count */ }
}
const creditPlay = (pick, game) => {
  if (!getKey() || isMirror() || sweat.n >= EFFORT_GAMES_FULL) return false;   /* bonus already full: nothing to credit, skip the request (#1171) */
  if (lead) {   /* #1303 part 5b: only a team pick is sent; no pick = the game plays, nothing is locked or counted */
    const lb = leadBody(pick, game); if (!lb) return false;
    sweat.n = role.leadGames = Math.min(EFFORT_GAMES_FULL, sweat.n + 1);
    try { fetch('/api/guild/pred', { method: 'POST', headers: { ...authHeader(), 'content-type': 'application/json' }, body: lb, keepalive: true, cache: 'no-store' }).catch(() => {}); } catch (e) { /* the page leaves anyway */ }
    return true;
  }
  sweat.n = Math.min(EFFORT_GAMES_FULL, sweat.n + 1);
  const body = pickBody(pick, game);   /* #1207 part 3: the pick is locked in the same request (server cleanPick; a bad one is ignored) */
  try { fetch('/api/player/game', { method: 'POST', headers: body ? { ...authHeader(), 'content-type': 'application/json' } : authHeader(), body, keepalive: true, cache: 'no-store' }).catch(() => {}); } catch (e) { /* the page leaves anyway */ }
  return true;
};
/* #1299 part d2: a counted game's clip link under his growth day + game number (ui/roll_clip.js), so a 覺醒 roll it crossed can open it; this browser only */
const keepRollClip = (href, me) => {
  const day = growthDayAt(sweat.created, Date.now()), clip = gameClip(href, me);
  if (sweat.id == null || day === null || !clip) return;
  try { const k = CLIPS_KEY + sweat.id; localStorage.setItem(k, JSON.stringify(keepClip(readBook(localStorage.getItem(k)), day, sweat.n, clip))); } catch (e) { /* storage blocked: no 看覺醒 for this game */ }
};
/* #1299 part e: 汗水 bar + 球團賽 spot + 一軍 queue as one icon row (ui/moved_row.js); the 汗水 note stays behind ⓘ */
const movedRow = (spot, callup) => { const w = el('div', 'moved'), row = el('p', 'left moved-row');
  for (const it of movedItems({ sweat: sweat.n, full: EFFORT_GAMES_FULL, spot, callup })) {
    const s = el('span', `moved-item ${it.on ? 'on' : 'off'}`); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${it.label} ${it.text}`); s.title = it.label;
    s.append(el('span', 'ico', it.ico));
    if (it.bar) { const bar = el('progress'); bar.max = it.bar.max; bar.value = it.bar.value; bar.setAttribute('aria-hidden', 'true'); s.append(bar); }
    s.append(el('b', null, it.text)); row.append(s, ' ');
  }
  w.append(row, infoNote(`今天打滿 ${EFFORT_GAMES_FULL} 場，成長加成全拿。`)); return w; };
const spotOf = (g, players) => { try { const me = g.members.find(m => m.me && m.player); if (!me || !players) return null;
  const base = baseFor({ id: g.id, base: g.base ? g.base.id : '' }, { players, tier: FIRST_TIER, teamIds: TEAMS.map(t => t.id), seed: g.id });
  const lu = g.lineup || {}; return mySpot(lineupSeats({ id: g.id, members: g.members.filter(m => m.player) }, base), lu.batting, Number.isInteger(lu.sp) ? lu.sp : 0, me.player.name); } catch (e) { return null; } };
const isClosed = r => !r.body || [0, 405, 501].includes(r.status) || (r.status === 404 && !r.body.why) || r.body.why === 'closed';

const joinCode = () => { const c = new URLSearchParams(location.search).get('join'); return c && /^([0-9a-f]{12}|sys-[a-z]+)$/.test(c) ? c : ''; };
const inviteUrl = g => `${location.origin}${location.pathname}?join=${g.id}`;
const fail = r => say(isClosed(r) ? '還沒開放。' : (WHY[r.body.why] || '沒成功，等一下再試。'), true);

/* #804 part 4: a member's 公會賽 season line, read from the published line shard of the current season (text only, no server call; a failed read = no record yet) */
let seasonNo;
const getJson = async url => { const s = url.startsWith('/api/') ? sampleOr(globalThis.SITE, url, {}) : null; if (s) return s.status === 200 ? s.body : null; try { const r = await fetch(url, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
async function lineFor(g, name) {
  if (seasonNo === undefined) { const st = seasonAt(await getJson('league/site/season.json'), new Date().toISOString().slice(0, 10)); seasonNo = st && st.state !== 'before' ? st.season : null; }
  if (seasonNo == null) return GUILD_NONE;
  const key = memberKey(g.id, name); return memberText(await getJson(shardUrl(seasonNo, key)), key);
}

/* #800 part 4: 戰力 (投球 / 打擊 / 守備, 1..100, display only) of the guild on its base team's 一軍 roster, from league/guild_power.js; players.json is the published site file */
const FIRST_TIER = 1;
const POWER_LATER = '戰力：暫時看不到，等一下再試。';
async function powerBox(parent, g) {
  const box = el('p', 'left power', '戰力：…'); parent.appendChild(box);
  const players = await getJson('league/site/players.json');
  if (!players) { box.textContent = POWER_LATER; return; }
  try {
    const members = g.members.filter(m => m.player).map(m => ({ player: { name: m.player.name, kind: m.player.kind, ovr: m.player.ovr, pos: m.player.pos } }));
    const p = guildPower({ id: g.id, members }, baseFor({ id: g.id, base: g.base ? g.base.id : '' }, { players, tier: FIRST_TIER, teamIds: TEAMS.map(t => t.id), seed: g.id }));
    box.textContent = `戰力 ${p.all}（投球 ${p.pit}・打擊 ${p.bat}・守備 ${p.def}）`;
    box.append(' ', el('small', null, g.base ? '參考用。' : '參考用；空位先用替補球員算。'));
  } catch (e) { box.textContent = POWER_LATER; }
}

/* #800 part 8: the guild's 公會賽 record (W-L, runs, place) from the published standings file of the nightly run; no server call, never official (rule 24) */
async function recordBox(parent, g) {
  const box = el('p', 'left record', '球團賽：…'), more = el('div', 'record-more'); parent.append(box, el('p', 'left fine seats-cpu', EMPTY_SEATS_LINE), more);
  const st = await getJson(STANDINGS_URL);
  box.textContent = recordText(guildRecord(st, g.id));
  /* #1060: last night's game and the standings, from the nightly run's files of the standings' night */
  if (!st || typeof st.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(st.date)) return;
  const [night, lock] = await Promise.all([getJson(nightUrl(st.date)), getJson(lockUrlOf(st.date))]);
  /* #1310 part 8: the champion on the season's last night, and last season's champion once the next season runs */
  const n = closedSeasonOf(st), closed = n === null ? null : await getJson(seasonUrl(n));
  const closedLock = closed && typeof closed.closed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(closed.closed) ? await getJson(lockUrlOf(closed.closed)) : null;
  const end = seasonEndText(st, lock, closed, closedLock, g.id);
  if (end) more.appendChild(el('p', 'left season-end', end));
  const last = lastNightText(night, lock, g.id);
  if (last) {
    const p = el('p', 'left last-night', last), k = lastNightGameIndex(night, lock, g.id);
    /* #1636 part 2: the line opens that game's replay and its highlights, as on night.html */
    if (k >= 0) { const url = nightGameUrl(night.date, k), a = el('a', null, '看重播'), hl = el('a', null, '看精華'); a.href = url; hl.href = `${url}&hl=1`; p.append(' ', a, ' ', hl); }
    more.appendChild(p);
  }
  const rows = standingsRows(st, lock, g.id);
  if (!rows.length) return;
  const ul = el('ul', 'left standings');
  for (const r of rows) { const li = el('li', null, `第 ${r.place} 名 ${r.name}　${r.w} 勝 ${r.l} 敗`); if (r.me) li.style.fontWeight = '700'; ul.appendChild(li); }
  more.append(el('h3', null, '球團賽排名'), ul);
}

let palette = [];   /* the colour choices the server sent with the last GET */
function showGuild(g, seats = g.seats || GUILD_SEATS) {
  const iAmLeader = g.members.some(m => m.leader && m.me), iAmCoach = g.members.some(m => m.coach && m.me);
  const member = isMemberView(g), h1 = document.querySelector('header.top h1');
  const s = $('mine'); s.replaceChildren(el('h2', null, g.name));
  if (member && h1) { h1.textContent = g.name; document.title = memberTitle(g); s.firstChild.remove(); }   /* #1449 F5: the heading is the team name */
  const head = member && h1 ? h1 : s.firstChild;
  if (head && g.color && /^#[0-9a-f]{6}$/.test(g.color)) { head.style.borderLeft = `8px solid ${g.color}`; head.style.paddingLeft = '10px'; }
  const fr = friendlySlot(); s.appendChild(fr);   /* #1449 F1: the 友誼賽 block sits first under the name; it is still built in its old turn below */
  s.appendChild(el('p', 'left', g.base ? `基地球隊：${g.base.name}（球團用這支球隊的名單，隊員加入後取代他的位置）`
    : '隊員到自由市場找；人不夠時，比賽由替補球員補上。'));
  const roles = el('dl', 'r');
  const nameOf = m => (m && m.player ? m.player.name : '你');
  const rl = guildRoles(g, nameOf);   /* a 系統工會 has an NPC 領隊 / 總教練 (#916): never read as "你" */
  roles.append(el('dt', null, '領隊'), el('dd', null, rl.leader), el('dt', null, '總教練'), el('dd', null, rl.coach));
  if (Number.isFinite(g.pop)) roles.append(el('dt', null, '球團人氣'), el('dd', null, String(g.pop)));   /* #1233: sum of the 領隊's verified 預測 hits, last 14 days */
  s.appendChild(roles);
  if (rl.note) s.appendChild(el('p', 'left', rl.note));
  s.appendChild(el('p', 'left entry', entryText(g)));   /* #1377 B3: entered / resting tonight, icon + 3 words */
  if (iAmLeader) { styleBox(s, g); restBox(s, g); }
  powerBox(s, g);
  recordBox(s, g);
  s.appendChild(el('h3', null, `隊員・球團 ${countText(g, seats)} 人`));
  const ul = el('ul', 'roster');
  for (const m of g.members) {
    const li = el('li', 'p'), p = m.player;
    /* #1040: a signed 系統 filler (npc) shows as 系統球員; his row can be gone (claimed by a fan) and then only 移除 is left */
    li.appendChild(el('b', null, p ? `${p.name}（${POS[p.pos] || p.pos || (p.kind === 'pit' ? '投手' : '打者')}・綜合 ${p.ovr}${m.npc ? '・系統球員' : ''}）` : (m.npc ? '（系統球員已離開，可以移除）' : '（還沒有自己的球員）')));
    if (iAmLeader && !m.leader) {
      const x = el('button', 'btn', '移除'); x.type = 'button';
      x.onclick = async () => { x.disabled = true; const r = await api('POST', { ref: m.ref }, '/remove'); if (r.body && r.body.ok) { say(''); showGuild(r.body.guild); } else { x.disabled = false; fail(r); } };
      li.appendChild(x);
    }
    /* #1303 part 3: the 領隊 is never 總教練; he hands the seat to a member, or gives it back to the NPC (電腦總教練) */
    if (iAmLeader && !m.leader && !m.npc) {
      const back = m.coach, c = el('button', 'btn', back ? '還給電腦' : '交棒總教練'); c.type = 'button';
      c.onclick = async () => { c.disabled = true; const r = await api('POST', { ref: back ? NPC_REF : m.ref }, '/coach'); if (r.body && r.body.ok) { say(back ? '電腦當總教練。' : '總教練已交棒。'); showGuild(r.body.guild); } else { c.disabled = false; fail(r); } };
      li.appendChild(c);
    }
    /* #1173: a member line only when he has a record; the team-wide 「還沒出賽」 is the record line above */
    if (p) { const sl = el('p', 'left season-line'); sl.hidden = true; li.appendChild(sl); lineFor(g, p.name).then(t => { if (t !== GUILD_NONE) { sl.textContent = t; sl.hidden = false; } }); }
    ul.appendChild(li);
  }
  s.appendChild(ul);
  /* #1377 B4: the server-written join / leave log, one collapsed list (nothing when empty) */
  const lines = logLines(g.log);
  if (lines.length) { const d = el('details', 'member-log'); d.appendChild(el('summary', null, `進出紀錄（${lines.length}）`)); const lu = el('ul', 'left'); for (const t of lines) lu.appendChild(el('li', null, t)); d.appendChild(lu); s.appendChild(d); }
  s.appendChild(el('p', 'left', g.base ? `其他位置由電腦球員補上（最多 ${seats} 位隊員）。` : `空著的位置比賽時由替補球員上場（最多 ${seats} 位隊員）。`));
  lineupBox(s, g, iAmCoach);
  friendlyBox(fr, g);
  if (iAmLeader) recruitBox(s, g, seats);
  const link = el('input'); link.type = 'text'; link.readOnly = true; link.value = inviteUrl(g); link.setAttribute('aria-label', '邀請連結');
  const copy = el('button', 'btn', '複製邀請連結'); copy.type = 'button';
  copy.onclick = async () => { link.select(); try { await navigator.clipboard.writeText(link.value); say('已複製，貼到 LINE 給隊友。'); } catch (e) { say('長按連結複製。'); } };
  s.append(el('h3', null, '邀請隊友'), link, copy);
  {
    /* #1055: the last fan out dissolves the guild; #1303 part 4: a 領隊 leaving while fans are in leaves the 電腦領隊. Say which, and leave on the second tap */
    const lastFan = (iAmLeader || g.npcLeader) && !g.members.some(m => !m.me && !m.npc);
    const out = el('button', 'btn', '離團'); out.type = 'button';
    let armed = false;
    out.onclick = async () => {
      if ((lastFan || iAmLeader) && !armed) { armed = true; out.textContent = lastFan ? '你是最後一位，離開會解散球團（再按一次確認）' : '離團後由電腦當領隊（再按一次確認）'; return; }
      out.disabled = true; const r = await api('POST', {}, '/leave');
      if (r.body && r.body.ok) { say(r.body.dissolved ? '球團已解散，團名可以再用。' : '你已離團，隨時可以再加入或創團。'); start(); } else { out.disabled = false; armed = false; out.textContent = '離團'; fail(r); }
    };
    s.appendChild(out);
  }
  if (member) foldMember(document, s, fr);   /* #1449 F5: management and long notes folded below the 友誼賽 block */
  s.hidden = false; $('maker').hidden = true;
}

/* #800 part 8 (#918): the 領隊 recruiting view. The public player list (GET /api/freeagents, best overall first, more pages on 載入更多) filtered by kind and
 * position (#1001 item 5), RECRUIT_SHOW a page. A 系統 filler (#1040) or a 自由市場 player (#1001 item 5) has 「簽下」 (POST /api/guild/sign, he takes a seat at once,
 * first come first served); a fan's player has 「複製邀請」 (a LINE text with the invite link, the line under the row says it was copied, or shows the text when
 * the clipboard is blocked); 「自動補滿」 fills every open seat with 系統 fillers (POST /api/guild/autofill). */
function recruitBox(parent, g, seats = GUILD_SEATS) {
  const box = el('div', 'recruit'); parent.append(el('h3', null, '招募球員'), box);
  const open = seats - takenOf(g), gone = new Set();
  let kind = '', pos = '', page = 0, players = null, next = null;
  const signed = r => { if (r.body && r.body.ok) { showGuild(r.body.guild, seats); return true; } fail(r); return false; };
  const draw = () => {
    box.replaceChildren(el('p', 'left', open > 0 ? `還有 ${open} 個空位（${takenOf(g)} / ${seats}）。` : `位置已滿（${seats} / ${seats}），要簽人先移除一位隊員。`));
    if (open > 0) {
      const auto = el('button', 'btn', '自動補滿'); auto.type = 'button';
      auto.onclick = async () => { auto.disabled = true; const r = await api('POST', {}, '/autofill'); if (signed(r)) say(r.body.signed ? `已簽下 ${r.body.signed} 位系統球員。` : '沒有可簽的系統球員了。'); else auto.disabled = false; };
      box.append(auto, el('p', 'left', '一鍵用系統球員把空位補滿。'));
    }
    const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '招募類型');
    for (const [k, t] of [['', '全部'], ['bat', '打者'], ['pit', '投手']]) { const x = el('button', null, t); x.type = 'button'; x.setAttribute('aria-pressed', String(k === kind)); x.onclick = () => { kind = k; page = 0; draw(); }; seg.appendChild(x); }
    box.appendChild(seg);
    if (!players) { box.appendChild(el('p', 'left', '讀取球員名單…')); return; }
    const sel = el('select'); sel.setAttribute('aria-label', '位置');
    for (const v of ['', ...positionsOf(players)]) { const o = el('option', null, v ? (POS[v] || v) : '所有位置'); o.value = v; o.selected = v === pos; sel.appendChild(o); }
    sel.onchange = () => { pos = sel.value; page = 0; draw(); };
    box.appendChild(sel);
    const rows = recruitRows(players, g, kind, { pos, page }).filter(r => !gone.has(r.id)), pages = recruitPages(players, g, kind, pos);
    if (!rows.length) box.appendChild(el('p', 'left', '現在沒有可招募的球員。'));
    const ul = el('ul', 'roster');
    for (const r of rows) {
      const li = el('li', 'p'); li.appendChild(el('b', null, `${r.name}（${POS[r.pos] || r.pos || (r.kind === 'pit' ? '投手' : '打者')}・綜合 ${r.ovr}${r.sys ? '・系統球員' : r.free ? '・自由市場' : ''}）`));
      const note = el('p', 'left invite-note'); note.hidden = true;
      if (r.sys || r.free) {
        const b = el('button', 'btn', '簽下'); b.type = 'button'; b.disabled = open <= 0;
        b.onclick = async () => { b.disabled = true; const x = await api('POST', { pid: r.id }, '/sign'); if (signed(x)) say(`已簽下 ${r.name}。`); else { b.disabled = false; if (x.body && x.body.why === 'taken') { gone.add(r.id); draw(); } } };
        li.appendChild(b);
      } else {
        const b = el('button', 'btn', '複製邀請'); b.type = 'button';
        b.onclick = async () => {
          const t = inviteText(g, r, inviteUrl(g)); note.hidden = false;
          try { await navigator.clipboard.writeText(t); note.textContent = `已複製給 ${r.name} 的邀請，貼到 LINE 傳給他。`; } catch (e) { note.textContent = `沒辦法自動複製，請長按選取這段文字：${t}`; }
        };
        li.appendChild(b);
      }
      li.appendChild(note); ul.appendChild(li);
    }
    box.appendChild(ul);
    const nav = el('div', 'seg');
    if (page > 0) { const x = el('button', null, '上一頁'); x.type = 'button'; x.onclick = () => { page--; draw(); }; nav.appendChild(x); }
    if (page + 1 < pages) { const x = el('button', null, '下一頁'); x.type = 'button'; x.onclick = () => { page++; draw(); }; nav.appendChild(x); }
    else if (next) { const x = el('button', null, '載入更多球員'); x.type = 'button'; x.onclick = async () => { x.disabled = true; await more(); page++; draw(); }; nav.appendChild(x); }
    if (nav.childNodes.length) box.appendChild(nav);
    box.append(el('p', 'left', '按「簽下」馬上入團，先搶先贏。想找朋友的球員，就把邀請連結傳給他。'));
  };
  const more = async () => { const j = await getJson(`/api/freeagents?sort=ovr${next ? `&after=${encodeURIComponent(next)}` : ''}`); const got = j && j.ok && Array.isArray(j.players) ? j.players : []; players = [...(players || []), ...got]; next = j && j.ok && j.more ? j.next : null; };
  draw();
  more().then(draw);
}

/* #800 part 8: the 領隊 renames the guild and picks its colour (a fixed palette from the server); one explicit save button, counted as a daily save */
function styleBox(parent, g) {
  const box = el('div', 'style'); parent.append(el('h3', null, '團名與顏色'), box);
  const nameMax = 12, label = el('label', 'nm', `團名（最多 ${nameMax} 個字）`), input = el('input'); input.type = 'text'; input.value = g.name; input.maxLength = nameMax; input.autocomplete = 'off';
  label.appendChild(input);
  let color = g.color || null;
  const seg = el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '球團顏色');
  const draw = () => {
    seg.replaceChildren();
    for (const c of [null, ...palette]) {
      const x = el('button', null, c ? '●' : '無'); x.type = 'button'; x.setAttribute('aria-pressed', String(c === color)); x.setAttribute('aria-label', c || '不選顏色');
      if (c) x.style.color = c;
      x.onclick = () => { color = c; draw(); }; seg.appendChild(x);
    }
  };
  draw();
  const save = el('button', 'btn', '儲存團名與顏色'); save.type = 'button';
  save.onclick = async () => {
    const name = input.value.trim(); if (!name) { say('團名不能空白。', true); return; }
    save.disabled = true; const r = await api('POST', { name, color }, '/style');
    if (r.body && r.body.ok) { say('團名與顏色已儲存。'); showGuild(r.body.guild); } else { save.disabled = false; fail(r); }
  };
  box.append(label, seg, save);
}

/* #978 part 2, #1308 part 2b: one 今晚休賽 toggle for the 領隊. The server rests the next night only (a press before tonight's lock = tonight,
 * after it = tomorrow; functions/lib/guild.js restNightAt) and the view's `rest` says whether that night is off. One explicit save, counted as a daily save. */
const REST_LABEL = '今晚休賽', REST_NOTE = '只休一晚，隔天自動回來打。';
function restBox(parent, g) {
  const box = el('div', 'rest'); box.style.marginTop = '12px'; parent.append(box);
  const b = el('button', 'btn rest-toggle', `${g.rest ? '☑' : '☐'} ${REST_LABEL}`); b.type = 'button';
  b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', g.rest ? 'true' : 'false');
  b.onclick = async () => {
    b.disabled = true; const r = await api('POST', { rest: !g.rest }, '/rest');
    if (r.body && r.body.ok) { say(r.body.guild.rest ? '這晚休賽。' : '照常出賽。'); showGuild(r.body.guild); } else { b.disabled = false; fail(r); }
  };
  box.append(b, infoNote(REST_NOTE));
}
/* #1308 part 2b (owner 2026-12-03): any size plays; empty seats are computer stand-ins. One icon line on the 公會賽 and 友誼賽 boxes (#1296) */
const EMPTY_SEATS_LINE = '🖥 空位電腦補';


/* 友誼賽 (#1216 part 4, owner 2026-12-02): ONE instant mode, replaces 練習賽 and 開打. The 球團 plays its own lineup against a DRAWN opponent
 * (league/friendly_slate.js: computer teams + the locked 球團, seeded by day + guild id, game n of the day meets slate n; nobody chooses). The opponent's lineup is shown
 * before the start. Empty seats on both sides are stand-ins (no 26-seat requirement). Computed in the browser by play.html from a link: zero server calls, never counted (rule 24), no daily limit (#1171). */
/* #1296 part 3: the 友誼賽 box is symbols and numbers: no sentences, the one note sits behind a ⓘ */
const lineupLine = m => `${m.player.name} ${POS[m.player.pos] || m.player.pos} ${m.player.ovr}`;
const infoNote = text => { const d = el('details', 'fine info'); d.append(el('summary', null, 'ⓘ'), el('p', 'left', text)); return d; };
function opponentPanel(box, o) {
  if (!o.members) { box.append(el('p', 'left', `對手 ${o.name} 🖥`)); return; }
  const bats = o.members.filter(m => m.player.kind === 'bat'), pits = o.members.filter(m => m.player.pos === 'SP');
  const order = o.bo.filter(i => i < bats.length).map(i => bats[i]);
  box.append(el('p', 'left', `對手 ${o.name} · ${o.members.length} 人`));
  const ol = el('ol', 'roster');
  order.forEach((m, i) => ol.appendChild(el('li', 'p', `${i + 1} ${lineupLine(m)}`)));
  box.append(ol, el('p', 'left', `⚾ ${pits[o.sp] || pits[0] ? lineupLine(pits[o.sp] || pits[0]) : '替補'}`));
}
/* 預測 (#1207 part 2, owner 2026-12-02 #1216): the pick box sits after the drawn opponent's lineup panel. The table comes from ui/odds_client.js (算賠率中…, kept per matchup);
 * the choice is held here (`picked`) and goes with the game's /api/player/game call (part 3); the end-of-game line is the next part. A table that fails = a plain line, the game still starts.
 * On the mirror the table is ui/sample-api.js SAMPLE_ODDS (part 4): no engine worker there, nothing is locked. */
let chosenParam = '';   /* #1299 b2 rest: the 開始 link's `c=` (league/friendly_choice.js choiceParam), so play.html plays the chosen game */
let picked = null, pickedGame = null;   /* #1208: the matchup the pick is locked on (ui/friendly_pick.js lockGame), for the nightly recompute */
/* #1299 part b2: before the pick box, his 打序 band / 打法 (投法) chips (ui/choice_box.js) and two bars (勝率, his own line) from the odds
 * table of the CHOSEN game (applyChoice rosters + agents, cached per oddsKey incl. ap). A chip click recomputes the table, re-locks
 * (lockGame 4th argument) and clears the pick. A playerless 領隊 gets no chips (team picks only). A stale run never paints. */
async function predictBox(box, before, g, r, pick, ctl) {
  const m = r && r.link ? matchupOf(r.link, ROSTERS) : null;
  if (!m) return;
  const holder = el('div'), line = el('p', 'left', '賠率…'), who = whoOf(m, g), date = dayKey(), oppId = `${pick.kind}:${pick.id}`;
  let choice = { ...DEFAULT_CHOICE }, run = 0;
  const chips = lead ? null : choiceBox(document, who, choice, c => { choice = c; draw(); });
  const bars = el('div'), table = el('div');
  const how = el('p', 'left'), howA = el('a', null, '預測怎麼算');   /* #1209: the public formula page */
  howA.href = 'odds.html'; how.append(howA);
  holder.append(...(chips ? [chips] : []), bars, table, how); table.append(line); box.insertBefore(holder, before);
  const draw = async () => {
    const my = ++run, a = applyChoice(m, who, choice), c = cleanChoice(choice, who);
    chosenParam = chips ? choiceParam(who, choice) : '';
    picked = null; pickedGame = null; table.replaceChildren(line); line.textContent = '賠率…'; ctl.wait();
    try {
      const odds = mirrorOdds(globalThis.SITE) || await oddsFor({ rosters: a.rosters, starters: a.starters, agents: a.agents, ap: c ? c.ap : undefined, pen: !!c && c.band === PEN, date, guildId: g.id, oppId }, { onProgress: t => { if (my === run) line.textContent = t; } });
      if (my !== run) return;
      pickedGame = lockGame(m, g, { oppId, guildId: g.id, date, commit: ENGINE_PIN.commit }, choice);
      bars.replaceChildren(...(chips ? [barsRow(document, choiceBars(odds, who, choice))] : []));
      const pb = pickBox(document, pickChoices(odds, { ...who, slot: playSlot(who, choice), isSP: startsGame(who, choice) }), x => { picked = x; ctl.pick(); }, { lead });
      table.replaceChildren(pb); ctl.ready(pb.querySelectorAll('.pick-choice').length);
    } catch (e) { if (my === run) { table.replaceChildren(el('p', 'left', '賠率 –')); ctl.failed(); } }   /* a failed table never blocks the game */
  };
  await draw();
}

/* #1634 part 3: the 友誼賽 this browser started, newest first (ui/friendly_log.js). The card and the rows are read back from each link by
 * league/friendly_result.js (finished or abandoned: the same game, rule 11) on the engine play.html would load for that link. Display only. */
const readFriendlies = g => { try { return readLog(localStorage.getItem(LOG_KEY + g.id)); } catch (e) { return []; } };
const keepFriendly = (g, entry) => { try { localStorage.setItem(LOG_KEY + g.id, JSON.stringify(keepGame(readFriendlies(g), entry))); } catch (e) { /* storage blocked: no card on return */ } };
let ownEngine = null, stampText = null;
const linkEngine = async c => {
  const own = await (ownEngine = ownEngine || import('../engine/index.js'));
  if (!c || localHost(location.hostname)) return own;
  const stamp = await (stampText = stampText || fetch('.deploy-stamp', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).catch(() => ''));
  return isServedCommit(c, stamp, ENGINE_PIN, own.ENGINE_VERSION) ? own : import(engineUrl(c));
};
async function friendlyResults(card, list, g) {
  const log = readFriendlies(g), rows = [];
  for (const [i, e] of log.entries()) {
    let r = null;
    try { const a = await friendlyResultAt(e.link, { load: linkEngine, base: ROSTERS }); r = a.status === 'ok' ? a.result : null; } catch (err) { r = null; }   /* a game that cannot be read back is left out */
    if (r && i === 0 && !isMirror()) { try { localStorage.setItem(LAST_KEY, JSON.stringify(lastFriendly(e, r))); } catch (err) { /* storage blocked */ } }   /* #1634 part 5: 我的 上一場 */
    if (r && i === 0) card.replaceChildren(resultCard(document, cardOf(e, r, { today: dayKey(), left: getKey() && !isMirror() ? EFFORT_GAMES_FULL - sweat.n : null }), e.link));
    else if (r) rows.push({ text: rowText(e, r), href: e.link });
    await new Promise(done => setTimeout(done, 0));   /* one game a task: the page stays live */
  }
  if (rows.length) list.replaceChildren(el('h4', null, '最近的友誼賽'), logList(document, rows));
}

const friendlySlot = () => { const fr = el('div', 'friendly-first'); fr.id = FRIENDLY_ANCHOR; return fr; };
async function friendlyBox(parent, g) {
  const box = el('div', 'practice versus'), teamIds = TEAMS.map(t => t.id);
  const lastCard = el('div', 'fr-last'), lastList = el('div', 'fr-list');   /* #1634 part 3: the last game's result above the next game, the few before it under the box */
  parent.append(el('h3', null, '友誼賽'), lastCard, el('p', 'left fine seats-cpu', EMPTY_SEATS_LINE), box, lastList);
  box.appendChild(el('p', 'left', '抽籤…'));
  lead = leadOnly(g, role.hasPlayer); chosenParam = '';
  const url = lockUrl(await getJson(STANDINGS_URL)), opps = url ? versusOpponents(await getJson(url), g) : [];
  const players = await getJson('league/site/players.json');
  if (!players && (!g.base || opps.some(o => !o.base))) { box.replaceChildren(el('p', 'left', '⚠ 稍後再試')); return; }
  const median = players ? tierMedian(players, FIRST_TIER) : undefined;
  const mineBase = g.base ? TEAMS.findIndex(t => t.id === g.base.id) : -1;
  const pool = [...TEAMS.map((t, i) => ({ kind: 'team', id: i })), ...opps.map(o => ({ kind: 'guild', id: o.id }))];
  await loadSweat();
  friendlyResults(lastCard, lastList, g);   /* not awaited; after loadSweat so the card can say how many counted games are left */
  const pick = opponentForGame({ pool, day: dayKey(), guildId: g.id, exclude: mineBase >= 0 ? [`team:${mineBase}`] : [] }, sweat.n + 1);
  if (!pick) { box.replaceChildren(el('p', 'left', '⚠ 沒對手')); return; }
  const guildOpp = pick.kind === 'guild' ? opps.find(o => o.id === pick.id) : null;
  const opp = guildOpp || { name: TEAMS[Number(pick.id)].short, team: Number(pick.id) };
  box.replaceChildren(infoNote('跟抽到的對手馬上打一場，不算戰績。'));
  opponentPanel(box, opp);
  const go = el('button', 'btn', '▶ 開始'); go.type = 'button';
  const linkFor = seed => friendlyLink({ g, pick, opps, median, seed, commit: ENGINE_PIN.commit, teamIds });   /* #1208: the nightly recompute rebuilds the same game */
  const start = () => {
    const r = linkFor(crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
    if (!r || !r.link) { say('⚠ 稍後再試', true); return; }
    const counted = creditPlay(picked, pickedGame);
    const pk = pickParam(picked), me = myMemberIndex(g);   /* #1207 part 4: play.html words the end line from pk; #1299 part c: me = his seat, for 「看他的精華」 (both display only) */
    const extra = [...(pk ? [`pk=${pk}`] : []), ...(me >= 0 ? [`me=${me}`] : []), ...(chosenParam ? [`c=${chosenParam}`] : [])].join('&');
    const href = extra ? `${r.link}${r.link.includes('?') ? '&' : '?'}${extra}` : r.link;
    if (counted) keepRollClip(href, me);
    keepFriendly(g, { link: href, opp: opp.name, label: picked ? picked.label : '', day: dayKey(), n: counted ? sweat.n : 0, of: EFFORT_GAMES_FULL, lead });
    location.href = href;
  };
  /* #1634 part 1: 開始 is off while the odds are computed; a counted game with no 預測 picked asks once (ui/friendly_start.js) */
  const ctl = startControl(document, go, { lead, onStart: start, counts: () => !!getKey() && !isMirror() && sweat.n < EFFORT_GAMES_FULL,
    focusPick: () => { const b = box.querySelector('.pick-choice'); if (b) { b.scrollIntoView({ block: 'center' }); b.focus(); } } });
  box.append(go, ...(lead ? [] : [movedRow(isFreeGuildId(g.id) ? null : spotOf(g, players), sweat.id != null && players ? callupOf(players, sweat.id) : null)]));   /* a guildless player has no 球團賽 spot */   /* a 領隊 has no 汗水 / spot / 一軍 queue */
  predictBox(box, go, g, linkFor(0), pick, ctl);   /* not awaited: the box is usable while the table is computed; 開始 waits for it (ctl) */
}

/* 打序: the nine batting slots in batting order + the starting pitcher's rotation slot (#800 part 3); only the 總教練 edits, everyone sees it.
 * #1121: each spot names the member who holds it (league/guild_lineup_view.js, same seating as the game); an empty seat reads 「空缺（替補上場）」 */
const VACANT = '空缺（替補上場）';
const CPU_SEAT = '電腦球員';   /* #1637: an unseated batting spot is played by a computer player, not empty */
const seatText = m => `${m.name}（${POS[m.pos] || m.pos || '球員'}・綜合 ${m.ovr}）`;
function lineupBox(parent, g, edit) {
  const lu = g.lineup || { batting: [0, 1, 2, 3, 4, 5, 6, 7, 8], sp: 0, saved: false };
  let order = lu.batting.slice(), sp = lu.sp, seats = null;
  const box = el('div', 'lineup'); parent.append(el('h3', null, '打序與先發'), box);
  const draw = () => {
    box.replaceChildren(el('p', 'left', lu.saved ? '已儲存的打序。' : '還沒排打序，開賽時由電腦自動排。'));
    if (seats && order.some(slot => seats.bat[slot] && !seats.bat[slot].member)) box.appendChild(el('p', 'left', '沒有球員的棒次由電腦球員上場。'));
    const ol = el('ol', 'roster');
    order.forEach((slot, i) => {
      const seat = seats && seats.bat[slot], li = el('li', 'p');
      li.appendChild(el('b', null, seat ? `第 ${i + 1} 棒：${seat.member ? seatText(seat.member) : `${CPU_SEAT}・${POS[seat.pos] || seat.pos}`}` : `第 ${i + 1} 棒：位置 ${slot + 1}`));
      if (edit) for (const [label, d] of [['上移', -1], ['下移', 1]]) {
        const b = el('button', 'btn', label); b.type = 'button'; b.disabled = i + d < 0 || i + d >= order.length;
        b.onclick = () => { [order[i], order[i + d]] = [order[i + d], order[i]]; draw(); };
        li.appendChild(b);
      }
      ol.appendChild(li);
    });
    box.appendChild(ol);
    const sel = el('select'); sel.setAttribute('aria-label', '先發投手'); sel.disabled = !edit;
    for (let k = 0; k < ROTATION_SLOTS; k++) {
      const m = seats && seats.sp[k] ? seats.sp[k].member : null;
      const o = el('option', null, seats ? `${k + 1} 號：${m ? `${m.name}（綜合 ${m.ovr}）` : VACANT}` : `先發 ${k + 1} 號`); o.value = String(k); o.selected = k === sp; sel.appendChild(o);
    }
    sel.onchange = () => { sp = Number(sel.value); };
    box.append(el('label', null, '先發投手'), sel);
    if (edit) {
      const save = el('button', 'btn', '儲存打序'); save.type = 'button';
      save.onclick = async () => { save.disabled = true; const r = await api('POST', { order, sp }, '/lineup'); if (r.body && r.body.ok) { say('打序已儲存。'); showGuild(r.body.guild); } else { save.disabled = false; fail(r); } };
      box.appendChild(save);
    }
  };
  draw();
  /* the names need the roster the guild plays on (the same file as 戰力); without it the old seat numbers stay */
  getJson('league/site/players.json').then(players => {
    if (!players) return;
    try {
      const base = baseFor({ id: g.id, base: g.base ? g.base.id : '' }, { players, tier: FIRST_TIER, teamIds: TEAMS.map(t => t.id), seed: g.id });
      seats = lineupSeats({ id: g.id, members: g.members.filter(m => m.player) }, base); draw();
    } catch (e) { /* keep the seat numbers */ }
  });
}

/* #916: a fan with no guild may pick a 系統工會 (NPC 領隊 + 總教練) instead of founding one; the tap shows the same join card as an invite */
function systemPicker(list) {
  const box = el('div', 'seg'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', '系統球團');
  for (const s of list) { const x = el('button', null, `${s.name}（${s.taken} / ${s.seats}）`); x.type = 'button'; x.disabled = s.taken >= s.seats; x.onclick = () => buildJoin(s); box.appendChild(x); }
  return [el('h2', null, '或加入系統球團'), box];
}

/* #1062 part 3: a fan with a player and no guild: guilds with a seat for his position (先發 / 板凳), and after N days 推薦球團; a button joins at once (his own tap) */
function marketBox(market) {
  const v = marketView(market); if (!v) return [];
  const section = (title, rows, none) => {
    const box = el('div', 'market'); box.append(el('h2', null, title));
    if (!rows.length && none) box.append(el('p', 'left', none));
    for (const g of rows) {
      const b = el('button', 'btn', `${g.text}　加入`); b.type = 'button';
      b.onclick = async () => { b.disabled = true; const r = await api('POST', { guild: g.id }, '/join'); if (r.body && r.body.ok) { say(''); showGuild(r.body.guild); return; } b.disabled = false; fail(r); };
      box.append(b);
    }
    return box;
  };
  const out = [el('p', 'left', v.wait)];
  if (v.recommend.length) out.push(section(RECOMMEND_TITLE, v.recommend));
  out.push(section(WANTED_TITLE, v.wanted, WANTED_NONE));
  return out;
}

function buildMaker(nameMax, system = [], market = null, hasPlayer = false, free = null) {
  const m = $('maker'); m.replaceChildren(el('h2', null, '成立球團'));
  /* #1303: one account = one role; a fan with a player does not found a guild (the server answers 409 role too).
   * #1307 part 3b: a guildless player (自由市場) keeps 友誼賽 + growth: the same box as a guild's, his one-member 球團 'free-<pid>' on stand-ins */
  if (hasPlayer) {
    /* #1449 F1: 友誼賽 first; no 「成立球團」 heading for a player */
    const fg = freeMine(free), fr = fg ? friendlySlot() : null; m.replaceChildren(...(fr ? [fr] : []), ...marketBox(market), el('p', 'left', '你已經是球員，不能再當領隊。'));
    if (system.length) m.append(...systemPicker(system)); if (fr) friendlyBox(fr, fg);
    m.hidden = false; return;
  }
  const label = el('label', null, `團名（最多 ${nameMax} 個字）`), input = el('input'); input.type = 'text'; input.maxLength = nameMax; input.autocomplete = 'off';
  label.appendChild(input); m.appendChild(label);
  /* #1001: no base team; every seat starts empty and players come from the 自由市場 */
  let recruit = RECRUIT_AUTO;
  const seg = el('div', 'seg'), note = el('p', 'left'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '招募方式');
  const drawRecruit = () => {
    seg.replaceChildren();
    for (const [k, t, why] of RECRUIT) { const x = el('button', null, t); x.type = 'button'; x.setAttribute('aria-pressed', String(k === recruit)); x.onclick = () => { recruit = k; drawRecruit(); }; seg.appendChild(x); if (k === recruit) note.textContent = why; }
  };
  drawRecruit(); m.append(seg, note);
  const go = el('button', 'btn', '創團'); go.type = 'button';
  go.onclick = async () => {
    const name = input.value.trim(); if (!name) { say('先取一個團名。', true); return; }
    go.disabled = true; const r = await api('POST', { name, recruit });
    if (r.body && r.body.ok) { keepGuildCopy(r.body); const g = r.body.guild, n = r.body.seats || GUILD_SEATS; say(recruit === RECRUIT_AUTO ? `球團成立，已用系統球員補到 ${countText(g, n)} 人。` : ''); showGuild(g, n); return; }
    go.disabled = false; say(isClosed(r) ? '還沒開放。' : (WHY[r.body.why] || '創團失敗，等一下再試。'), true);
  };
  m.appendChild(go); if (system.length) m.append(...systemPicker(system)); m.prepend(...marketBox(market)); m.hidden = false;
}

function buildJoin(inv) {
  const m = $('maker'); m.replaceChildren(el('h2', null, `加入「${inv.name}」`));
  m.appendChild(el('p', 'left', `${inv.base ? `基地球隊：${inv.base}。` : ''}目前 ${inv.taken} / ${inv.seats} 位隊員。${inv.base ? '加入後你的球員取代他那個位置的電腦球員。' : '加入後你的球員坐進一個空位。'}每人一次只能在一支球團，隨時可以離團。`));
  const go = el('button', 'btn', '加入'); go.type = 'button';
  go.onclick = async () => {
    go.disabled = true; const r = await api('POST', { guild: inv.id }, '/join');
    if (r.body && r.body.ok) { keepGuildCopy(r.body); say(''); history.replaceState(null, '', location.pathname); showGuild(r.body.guild); return; }
    go.disabled = false; fail(r);
  };
  m.appendChild(go); m.hidden = false;
}

async function start() {
  if (!getKey() && !isMirror() && !(await register())) { say('這個瀏覽器存不了帳號（無痕視窗？），暫時不能創團。', true); return; }
  /* #1307: on the mirror, guild.html?sample=free draws the guildless sample (ui/sample-api.js SAMPLE_FREE_Q); other hosts never send it */
  const code = joinCode(), sample = isMirror() && new URLSearchParams(location.search).get('sample') === SAMPLE_FREE_Q ? `?sample=${SAMPLE_FREE_Q}` : '';
  const r = await api('GET', null, code ? `?join=${code}` : sample);
  if (isClosed(r)) { say('還沒開放。'); return; }
  if (!r.body.ok) { say(WHY[r.body.why] || '讀不到你的球團，等一下再試。', true); return; }
  keepGuildCopy(r.body);
  palette = Array.isArray(r.body.colors) ? r.body.colors : []; say('');
  /* #1449: a player (member or guildless) never sees a page titled 創團 */
  if (r.body.hasPlayer === true) { const h = document.querySelector('header.top h1'), t = r.body.guild ? '我的球團' : '友誼賽'; if (h) h.textContent = t; document.title = `${t}・雲端職棒`; }
  role.hasPlayer = typeof r.body.hasPlayer === 'boolean' ? r.body.hasPlayer : null; role.leadGames = Number.isInteger(r.body.leadGames) ? r.body.leadGames : 0; $('mine').hidden = true; $('maker').hidden = true;
  if (r.body.guild) showGuild(r.body.guild, r.body.seats); else if (r.body.invite) buildJoin(r.body.invite); else buildMaker(r.body.nameMax, Array.isArray(r.body.systemGuilds) ? r.body.systemGuilds : [], r.body.market, r.body.hasPlayer === true, r.body.free || null);
  { const n = coachNote(location.hash, !!r.body.guild); if (n && !$('maker').hidden) $('maker').prepend(el('p', 'left', n)); }
}
start();
