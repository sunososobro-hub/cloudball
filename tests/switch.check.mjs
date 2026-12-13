/* #435 part 2: 我的球員 has 換球員 / 解約 and the warning; the click calls POST /api/player/release with the stored key, forgets
 * the player, remembers his id for 取回, and 換球員 then goes to agent.html. Fake DOM, fake fetch, fake storage. Usage: node tests/switch.check.mjs */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { view, SWITCH_WARN, RELEASE_ASK } from '../ui/site/me.js';
const bad = []; const t = (c, m) => { if (!c) bad.push(m); };
const d = { teams: {}, players: { p1: { name: 'X', tier: 3, team: null, overall: 50, age: 20 } } };
const html = view(d, 'p1');
t(html.includes('data-act="switch"') && html.includes('>換球員<'), 'no 換球員 button'); t(html.includes('data-act="release"') && html.includes('>解約<'), 'no 解約 button');
t(html.includes(SWITCH_WARN.slice(0, 8)), 'no warning'); t(!view(d, '').includes('data-act'), 'buttons shown with no player');
/* the page script under fakes */
const store = { 'cloudball.agentKey': 'KEY', 'cloudball.myPlayerId': 'p1' }, calls = []; let handler = null, loc = { hash: '', href: '' };
const els = {}; const elOf = id => els[id] || (els[id] = { innerHTML: '', textContent: '', hidden: true, addEventListener(ev, f) { if (ev === 'click') handler = f; }, querySelector: () => msg });
const msg = { textContent: '', hidden: true };
const src = readFileSync(new URL('../ui/site-page.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^/, "const TRAIN_FILE = '', mountTrain = () => {}, DATA_FILES = {}, MY_PLAYER_KEY = 'cloudball.myPlayerId', TABS = [['me', 'x']], combine = () => ({ players: {} }), mergeCreated = d => d, render = () => '', seasonLabel = () => '', SEEN_KEY = 'cloudball.rollSeen.', lastRoll = () => 0, sampleOr = () => null, mirrorMyId = (s, x) => x, PREVIEW_NOTE = '', RELEASE_ASK = '再按一次，確定解約';");
const ctx = { document: { getElementById: elOf }, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } },
  location: loc, addEventListener() {}, JSON, Promise, Object, Array, console,
  fetch: async (u, o = {}) => { calls.push([u, o.method, o.headers && o.headers.authorization]); return u.startsWith('/api/player/release') ? { status: 200, json: async () => ({ ok: true, released: 'p1' }) } : { ok: false, json: async () => null }; } };
vm.runInNewContext(src.replace(/Promise\.all\(\[[\s\S]*$/, ''), ctx);
const btn = act => ({ target: { closest: () => ({ dataset: { act } }) } });
t(html.indexOf('data-act="release"') > html.indexOf('</p>', html.indexOf('data-act="switch"')) && html.includes('class="danger" data-act="release"'), '解約 is not on its own row as the danger button');
await handler(btn('switch'));   /* first tap only asks (#1449 F8) */
t(!calls.some(c => c[0] === '/api/player/release') && msg.textContent === RELEASE_ASK && msg.hidden === false, 'first tap must ask, not post');
await handler(btn('release')); t(!calls.some(c => c[0] === '/api/player/release') && msg.textContent === RELEASE_ASK, 'a tap on the other button re-arms, never posts');
await handler(btn('switch')); await handler(btn('switch'));   /* second tap on the same button posts */
t(calls.some(c => c[0] === '/api/player/release' && c[1] === 'POST' && c[2] === 'Bearer KEY'), 'release not posted with the key');
t(store['cloudball.myPlayerId'] === undefined, 'my player id not cleared'); t(JSON.parse(store['cloudball.releasedIds']).includes('p1'), 'released id not remembered');
t(loc.href === 'agent.html', '換球員 does not open agent.html');
if (bad.length) { console.error('switch.check FAIL:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log('switch.check OK');
