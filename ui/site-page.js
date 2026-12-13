/* Text-first data site (#335): tabs in the URL hash, data fetched from league/site/*.json, drawn by ui/site-data.js.
 * A missing or broken file is an empty list (the views have empty states), never an error screen. */
import { DATA_FILES, MY_PLAYER_KEY, TABS, combine, mergeCreated, mergeLeavers, render, seasonLabel } from './site-data.js';
import { lockPaths } from '../league/practice_lock.js';
import { movesFrom, freeLeavers } from '../league/npc_leave.js';
import { growRoster } from '../league/roster_growth.js';
import { TRAIN_FILE, mountTrain } from './site/train.js';
import { SEEN_KEY, lastRoll, RELEASE_ASK } from './site/me.js';
import { GUILD_COPY_KEY, packGuild, readGuild, TIER_SEEN_KEY, packTier, guildLineSource } from './site/me_summary.js';
import { guildOfAnswer } from './guild_copy.js';   /* #1633 part 4: one reading of the server's guild for 我的 and guild.html */
import { LAST_PICK_KEY, stampBase } from './pick_end.js';
import { CLIPS_KEY, readBook } from './roll_clip.js';
import { LAST_KEY as LAST_FRIENDLY_KEY, readLast } from './friendly_log.js';
import { NEWEST_FILE, newestRows } from './site/newest.js';
import { sampleOr, mirrorMyId, PREVIEW_NOTE } from './sample-api.js';
const $ = id => document.getElementById(id);
/* #1141 part 2: on the GitHub Pages mirror /api answers from ui/sample-api.js (never the network); static files load as everywhere */
const get = async url => { const s = url.startsWith('/api/') ? sampleOr(globalThis.SITE, url, {}) : null; if (s) return s.status === 200 ? s.body : null; try { const r = await fetch(url, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
let myId = ''; try { myId = localStorage.getItem(MY_PLAYER_KEY) || ''; } catch (e) { /* storage blocked: no player yet */ }
myId = mirrorMyId(globalThis.SITE, myId);   /* mirror: the sample player when none is remembered */
/* mirror: a write is refused before the key or the network (sample-api.js), the page says why */
const mirrorRefused = (path, say) => { const s = sampleOr(globalThis.SITE, path, { method: 'POST' }); if (!s) return false; say(PREVIEW_NOTE); return true; };
const parts = () => location.hash.slice(1).split('/').map(decodeURIComponent);
const tabOf = () => { const h = parts()[0]; return TABS.some(t => t[0] === h) ? h : TABS[0][0]; };
let data = combine({}), trainTable = null;
const store = { load: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, save: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: the split is kept for this page only */ } } };
function draw() {
  armed = '';
  const tab = tabOf();
  $('tabs').innerHTML = TABS.map(([k, label]) => `<a role="tab" href="#${k}" aria-selected="${k === tab}">${label}</a>`).join('');
  if (tab === 'me') { loadGuild(); loadMine(); }
  const mine = data.players[myId], onMe = tab === 'me' && mine && !parts()[1], onHome = tab === 'home' && mine, seenK = Number(store.load(SEEN_KEY + myId));   /* #1093 part 4: 覺醒 wins show once per browser: draw them, then remember the newest roll */
  if (onMe) data.rollSeen = Number.isFinite(seenK) ? seenK : 0;
  /* #1633 part 2: the 首頁 draws his 今晚 / 上一場 / 成長 tiles too: the 球團 is the copy 我的 kept in this browser (no Functions call here), the last 友誼賽 is read only */
  if (mine && !data.myGuild) { const g = readGuild(store.load(GUILD_COPY_KEY), myId); if (g) data.myGuild = g; }
  if (onMe || onHome) { try { data.lastPick = JSON.parse(store.load(LAST_PICK_KEY) || 'null'); } catch (e) { data.lastPick = null; } }   /* #1449 part 2 (F3) */
  if (onMe) { const s = stampBase(data.lastPick, mine, myId); if (s) { data.lastPick = s; store.save(LAST_PICK_KEY, JSON.stringify(s)); } }   /* #1449 part 9: his numbers at the first visit after the game */
  if (onMe) data.lastFriendly = readLast(store.load(LAST_FRIENDLY_KEY));   /* #1634 part 5: the newest 友誼賽 read back, for 上一場 */
  if (onMe) data.rollClips = readBook(store.load(CLIPS_KEY + myId));   /* #1299 part d2: this browser's kept 友誼賽 clips, for 看覺醒 */
  if (onMe || onHome) { data.guildShard = guildShard; loadGuildLine(); }   /* #1633 part 5 */
  if (onMe || onHome) data.tierSeen = store.load(TIER_SEEN_KEY);   /* #1633 part 3: promoted / sent down shows once, against the tier last shown here */
  $('view').innerHTML = render(tab, data, myId, ...parts().slice(1));
  if (onMe || onHome) { const t = packTier(mine, myId); if (t) store.save(TIER_SEEN_KEY, t); }
  if (onMe && lastRoll(mine) > (data.rollSeen || 0)) { data.rollSeen = lastRoll(mine); store.save(SEEN_KEY + myId, String(data.rollSeen)); }
  $('season').innerHTML = seasonLabel(data);
  const root = $('train-root'); /* #me/train (#429) */
  if (root && data.players[myId]) mountTrain(root, { doc: document, player: data.players[myId], players: data.players, id: myId, table: trainTable, ...store, go: url => { location.href = url; } });
}
/* #1633 part 5: his own line of the last 球團賽 for 上一場: the one static line shard of that night's season, fetched once per shard (no Functions call); no file = no line */
let guildShard = null, lineAsked = '';
async function loadGuildLine() {
  const src = loaded && myId && data.players[myId] ? guildLineSource(data, myId) : null;
  if (!src || lineAsked === src.url) return;
  lineAsked = src.url;
  const shard = await get(src.url);
  if (shard && typeof shard === 'object') { guildShard = shard; if (tabOf() === 'me' || tabOf() === 'home') draw(); }
}
/* #1303 part 1: the account's guild for the 我的球員 doors (one role per account): GET /api/guild once, only when the 我的球員 tab is first drawn and the
 * browser holds a key. `data.myGuild` = { id, name, lead }; no key, no guild or no answer = absent (the doors stay as for a new account). */
let guildAsked = false, guildLive = false;   /* guildLive = `data.myGuild` is the server's answer of this load, not the copy */
const dropGuildCopy = () => { try { localStorage.removeItem(GUILD_COPY_KEY); } catch (e) { /* storage blocked */ } };
const keepGuildCopy = () => { const t = guildLive ? packGuild(data.myGuild, myId) : ''; if (t) store.save(GUILD_COPY_KEY, t); };
async function loadGuild() {
  if (guildAsked) return; guildAsked = true;
  let key = null; try { key = localStorage.getItem(AGENT_KEY); } catch (e) { /* storage blocked */ }
  const s = sampleOr(globalThis.SITE, '/api/guild', {});
  let b = s ? (s.status === 200 ? s.body : null) : null;
  if (!s) { if (!key) return; try { const res = await fetch('/api/guild', { headers: { authorization: `Bearer ${key}` }, cache: 'no-store' }); b = res.ok ? await res.json() : null; } catch (e) { b = null; } }
  const g = b && b.ok && b.guild;
  /* #1633 part 2: a real answer settles the browser copy the 首頁 reads: kept with the 球團, dropped when the account has none (the mirror's sample is never kept) */
  if (!g || !g.name) { if (!s && b && b.ok === true) { delete data.myGuild; dropGuildCopy(); if (tabOf() === 'me') draw(); } return; }
  data.myGuild = guildOfAnswer(g);
  guildLive = !s; keepGuildCopy();
  if (tabOf() === 'me') draw();
}
/* #1398 E2: the site data holds only the newest page of created players, so an older player's remembered id is missing. Once per load, on the
 * 我的 tab after the data came in, a missing id asks GET /api/player with the key (one keyed D1 row): his row is merged in (a different id = the
 * account's real player, remembered instead); no player on the account = a stale id, forgotten, the create menu shows. No key or no answer = unchanged. */
let mineAsked = false, loaded = false;
async function loadMine() {
  if (mineAsked || !loaded || !myId || data.players[myId] || sampleOr(globalThis.SITE, '/api/player', {})) return;
  let key = null; try { key = localStorage.getItem(AGENT_KEY); } catch (e) { /* storage blocked */ }
  if (!key) return; mineAsked = true;
  let b = null; try { const res = await fetch('/api/player', { headers: { authorization: `Bearer ${key}` }, cache: 'no-store' }); b = res.ok ? await res.json() : null; } catch (e) { b = null; }
  if (!b || b.ok !== true) return;
  const row = b.player, id = row && (row.id ?? (row.player && row.player.id));
  if (row && id != null && id !== '') { data = mergeCreated(data, [row]); if (!data.players[id]) return; myId = String(id); store.save(MY_PLAYER_KEY, myId); keepGuildCopy(); }
  else if (!row) { myId = ''; try { localStorage.removeItem(MY_PLAYER_KEY); } catch (e) { /* storage blocked */ } }
  else return;
  if (tabOf() === 'me') draw();
}
/* 換球員 / 解約 (#435): one POST with the browser's agent key; the player id is kept so the former agent can 取回 him on agent.html */
const AGENT_KEY = 'cloudball.agentKey', RELEASED_KEY = 'cloudball.releasedIds';
const WHY = { none: '你目前沒有球員。', key: '帳號資料不對。', unknown: '伺服器找不到這個帳號。' };
let armed = '';   /* the act (switch / release) that already got its first tap */
async function releaseMine(act, msg) {
  let key = null; try { key = localStorage.getItem(AGENT_KEY); } catch (e) { /* storage blocked */ }
  const say = t => { msg.textContent = t; msg.hidden = !t; };
  if (mirrorRefused('/api/player/release', say)) return;
  if (!key) return say('這個瀏覽器沒有你的帳號鑰匙。');
  let r; try { const res = await fetch('/api/player/release', { method: 'POST', headers: { authorization: `Bearer ${key}` }, cache: 'no-store' }); r = { s: res.status, b: await res.json().catch(() => null) }; } catch (e) { r = { s: 0, b: null }; }
  if (!r.b || !r.b.ok) return say(r.b && WHY[r.b.why] || '還沒開放，或現在連不上。');
  try {
    const old = JSON.parse(localStorage.getItem(RELEASED_KEY) || '[]'); localStorage.setItem(RELEASED_KEY, JSON.stringify([...old.filter(x => x !== r.b.released), r.b.released].slice(-20)));
    localStorage.removeItem(MY_PLAYER_KEY);
  } catch (e) { /* storage blocked: no 取回 button later */ }
  myId = ''; dropGuildCopy();
  if (act === 'switch') location.href = 'agent.html'; else draw();
}
/* #438: move the created player between 二軍 and 自由市場 (one POST; only the place changes, then the tab is drawn again) */
async function movePlace(to, msg) {
  let key = null; try { key = localStorage.getItem(AGENT_KEY); } catch (e) { /* storage blocked */ }
  const say = t => { msg.textContent = t; msg.hidden = !t; };
  if (mirrorRefused('/api/player/place', say)) return;
  if (!key) return say('這個瀏覽器沒有你的帳號鑰匙。');
  let b = null; try { const res = await fetch('/api/player/place', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ place: to }), cache: 'no-store' }); b = await res.json().catch(() => null); } catch (e) { /* offline */ }
  if (!b || !b.ok) return say('還沒開放，或現在連不上。');
  const p = data.players[myId]; if (p) { p.place = b.place; p.tier = b.place === 'second' ? 2 : 3; } draw();
}
$('view').addEventListener('click', e => { const m = e.target.closest && e.target.closest('button[data-place]'); if (m && m.dataset.place) return movePlace(m.dataset.place, $('view').querySelector('.place-msg'));
  const b = e.target.closest && e.target.closest('button[data-act]'); if (!b) return undefined; const msg = $('view').querySelector('.switch-msg');
  if (armed !== b.dataset.act) { armed = b.dataset.act; if (msg) { msg.textContent = RELEASE_ASK; msg.hidden = false; } return undefined; }   /* #1449 F8: letting a player go takes two taps */
  armed = ''; return releaseMine(b.dataset.act, msg); });
addEventListener('hashchange', draw);
draw();
/* created players (#399): the D1 list, ONE call per load (#806: D1 bills the rows read; the newest PAGE_SIZE players show); no answer (closed, offline, no API on this host) = no rows, no error screen */
const FA_PAGES = 1;
async function created() { const st = newestRows(await get(NEWEST_FILE)); if (st && st.length) return st; /* #1226: static list first, API only as fallback */ const rows = []; let after = ''; for (let pg = 0; pg < FA_PAGES; pg++) { const r = await get(`/api/freeagents?sort=new${after}`); if (!r || !r.ok || !Array.isArray(r.players)) break; rows.push(...r.players); if (!r.more || !r.next) break; after = `&after=${encodeURIComponent(r.next)}`; } return rows; }
const KEYS = Object.keys(DATA_FILES); /* teams, players, games, farm (#600 part 3: 二軍 replays), trial (#743: 試跑 season) */
/* today's date in Taipei (the league's night), for the 試跑 season panel */
/* #1295 part 3: the published league-roster NPCs have grown since the snapshot day (display only, rule 10) */
const grownRoster = d => ({ ...d, players: growRoster(d.players, taipeiDay()) });
const taipeiDay = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
/* #978 part 6: NPC leavers sent to the 自由市場, from the public night files of the last LOCK_LOOKBACK nights (static files, no D1 read); none = no rows */
/* #1633 part 1: the same night files (newest first) stay on the data as `nights`, and today's lock as `lock` (one more static file; absent before kickoff), for the 今晚 / 上一場 tiles of 我的 */
const nightFiles = () => Promise.all(lockPaths(taipeiDay()).map(p => get(p.replace('/lock-', '/night-')))).then(fs => fs.filter(Boolean)).catch(() => []);
const leaversOf = fs => { try { return freeLeavers(movesFrom(fs, Infinity)); } catch (e) { return []; } };
Promise.all([...KEYS.map(k => get(DATA_FILES[k])), created(), get(TRAIN_FILE), nightFiles(), get(lockPaths(taipeiDay())[0])]).then(r => { const prevGuild = data.myGuild; data = mergeLeavers(mergeCreated(grownRoster(combine(Object.fromEntries(KEYS.map((k, i) => [k, r[i]])))), r[KEYS.length]), leaversOf(r[KEYS.length + 2])); data.nights = r[KEYS.length + 2]; data.lock = r[KEYS.length + 3]; data.today = taipeiDay(); if (prevGuild) data.myGuild = prevGuild; data.hour = new Date(Date.now() + 8 * 3600000).getUTCHours(); trainTable = r[KEYS.length + 1]; loaded = true; draw(); });
