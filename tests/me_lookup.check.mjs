/* #1398 E2: the 我的 tab with a remembered player id that the site data does not hold (the site loads only the newest page of created
 * players). ui/site-page.js asks GET /api/player once with the stored key: his row is merged in and shown; a different id is the account's
 * real player and is remembered instead; no player on the account = a stale id, forgotten (the create menu shows). No key or an id the
 * data already holds = no call. Runs the real page script under a fake DOM, fake fetch and fake storage. Usage: node tests/me_lookup.check.mjs */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { mergeCreated, render } from '../ui/site-data.js';
import { DOOR_PLAYER } from '../ui/site/me.js';
import { GUILD_COPY_KEY, packGuild, readGuild, TIER_SEEN_KEY, packTier, guildLineSource } from '../ui/site/me_summary.js';
import { guildOfAnswer } from '../ui/guild_copy.js';
const bad = []; const t = (c, m) => { if (!c) bad.push(m); };
const KEY = 'cloudball.myPlayerId';
const row = (id, name) => ({ id, kind: 'bat', player: { name, num: 7, age: 20, pos: 'SS', hand: 'R', place: 'free' }, ratings: { ovr: 55, con: 50, pow: 50, eye: 50, spd: 50, arm: 50 } });
const src = readFileSync(new URL('../ui/site-page.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/Promise\.all\(\[[\s\S]*$/, '')
  + '\nglobalThis.T = { ready: () => { loaded = true; }, loadMine, draw, id: () => myId, data: () => data };';
const prefix = "const TRAIN_FILE = '', mountTrain = () => {}, DATA_FILES = {}, MY_PLAYER_KEY = 'cloudball.myPlayerId', TABS = [['me', 'x']], combine = () => ({ players: {} }), seasonLabel = () => '', SEEN_KEY = 'cloudball.rollSeen.', lastRoll = () => 0, CLIPS_KEY = 'c.', readBook = () => null, sampleOr = () => null, mirrorMyId = (s, x) => x, PREVIEW_NOTE = '', stampBase = () => null, LAST_FRIENDLY_KEY = 'cloudball.lastFriendly', readLast = () => null;\n";
async function run({ store, known = {}, answer, guild, redraw = false }) {
  const calls = [], els = {};
  const elOf = id => els[id] || (els[id] = { innerHTML: '', addEventListener() {}, querySelector: () => null });
  const ctx = { document: { getElementById: elOf }, location: { hash: '#me', href: '' }, addEventListener() {}, JSON, Promise, Object, Array, String, Number, console, mergeCreated, render, GUILD_COPY_KEY, packGuild, guildLineSource, readGuild, TIER_SEEN_KEY, packTier, guildOfAnswer,
    localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } },
    fetch: async (u, o = {}) => { calls.push([u, o.headers && o.headers.authorization]); return u === '/api/player' ? { ok: true, json: async () => answer } : u === '/api/guild' && guild !== undefined ? { ok: true, json: async () => guild } : { ok: false, json: async () => null }; } };
  vm.runInNewContext(prefix + src, ctx);
  const T = ctx.T; T.data().players = { ...known }; T.ready(); await T.loadMine(); await new Promise(r => setTimeout(r, 0));   /* the page's own GET /api/guild has answered */
  if (redraw) T.draw();   /* as the page does when its data files come in */
  return { calls, id: T.id(), html: els.view.innerHTML, players: T.data().players };
}
/* 1: an older player of this account (not in the newest page) shows */
{ const store = { 'cloudball.agentKey': 'K', [KEY]: 'old1' }, r = await run({ store, answer: { ok: true, player: row('old1', '老將') } });
  t(r.calls.filter(c => c[0] === '/api/player').length === 1 && r.calls.some(c => c[0] === '/api/player' && c[1] === 'Bearer K'), 'missing id: GET /api/player with the key not called once');
  t(r.id === 'old1' && r.players.old1 && r.players.old1.name === '老將', 'missing id: his row was not merged');
  t(r.html.includes('老將') && !r.html.includes('找不到球員'), 'missing id: the 我的 tab does not show him'); }
/* 2: the account holds another player (the remembered id is from before) -> that one, remembered */
{ const store = { 'cloudball.agentKey': 'K', [KEY]: 'gone' }, r = await run({ store, answer: { ok: true, player: row('new1', '新秀') } });
  t(r.id === 'new1' && store[KEY] === 'new1' && r.html.includes('新秀'), 'other id: the account player is not shown or not remembered'); }
/* 3: no player on the account -> stale id forgotten, create menu */
{ const store = { 'cloudball.agentKey': 'K', [KEY]: 'gone' }, r = await run({ store, answer: { ok: true, player: null } });
  t(r.id === '' && !(KEY in store), 'stale id: not forgotten');
  t(r.html.includes(DOOR_PLAYER[0]) && !r.html.includes('找不到球員'), 'stale id: no create menu'); }
/* 4: an error answer changes nothing */
{ const store = { 'cloudball.agentKey': 'K', [KEY]: 'x' }, r = await run({ store, answer: { ok: false, why: 'key' } });
  t(r.id === 'x' && store[KEY] === 'x', 'error answer: the remembered id changed'); }
/* 5: no key, or an id the data holds -> no call */
{ const r = await run({ store: { [KEY]: 'x' }, answer: { ok: true, player: null } }); t(!r.calls.some(c => c[0] === '/api/player') && r.id === 'x', 'no key: called or changed'); }
{ const r = await run({ store: { 'cloudball.agentKey': 'K', [KEY]: 'k1' }, known: { k1: { name: '在', tier: 3, team: null, overall: 50, age: 20 } }, answer: { ok: true, player: null } });
  t(!r.calls.some(c => c[0] === '/api/player'), 'known id: /api/player called'); }
/* 6 (#1633 part 2): the 球團 the server names on 我的 is kept in the browser for this player (the 首頁 reads it without a Functions call) */
{ const me = { name: '在', tier: 2, team: null, place: 'second', overall: 50, age: 20 }, G = { id: 'g1', name: '紅雀團' };
  const store = { 'cloudball.agentKey': 'K', [KEY]: 'k1' }, r = await run({ store, known: { k1: me }, answer: { ok: true, player: null }, guild: { ok: true, guild: { ...G, members: [{ me: true, leader: false }] } } });
  t(JSON.stringify(readGuild(store[GUILD_COPY_KEY], 'k1')) === JSON.stringify({ ...G, lead: false }), 'guild answer: the copy for his player is not kept');
  t(r.calls.filter(c => c[0] === '/api/guild').length === 1, 'guild answer: GET /api/guild not called once');
  /* no answer (offline): the copy stays and the page draws from it; a copy kept for another player is not used */
  const kept = { 'cloudball.agentKey': 'K', [KEY]: 'k1', [GUILD_COPY_KEY]: packGuild(G, 'k1') }, off = await run({ store: kept, known: { k1: me }, answer: { ok: true, player: null }, redraw: true });
  t(off.html.includes('紅雀團') && GUILD_COPY_KEY in kept, 'no guild answer: the kept 球團 is not drawn or was dropped');
  const other = await run({ store: { 'cloudball.agentKey': 'K', [KEY]: 'k1', [GUILD_COPY_KEY]: packGuild(G, 'k9') }, known: { k1: me }, answer: { ok: true, player: null }, redraw: true });
  t(other.html.includes('在') && !other.html.includes('紅雀團'), 'a copy kept for another player is drawn');
  /* the server says the account has no 球團: the copy goes */
  const gone = { 'cloudball.agentKey': 'K', [KEY]: 'k1', [GUILD_COPY_KEY]: packGuild(G, 'k1') }, none = await run({ store: gone, known: { k1: me }, answer: { ok: true, player: null }, guild: { ok: true, guild: null }, redraw: true });
  t(!(GUILD_COPY_KEY in gone) && !none.html.includes('紅雀團'), 'empty guild answer: the copy is not dropped'); }
if (bad.length) { console.error('me_lookup.check FAIL:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log('me_lookup.check OK');
