/* Guard for the agent page flow (ui/agent.js, #350). Loads the real page script against a small fake DOM and a fake API.
 * Fails when
 *   - a fresh load (no stored key) needs a click before the player maker shows, or does not sign up by itself exactly once;
 *   - the maker lacks the one-line warning about the key, or the page still has a 「一鍵開始」 button or an 「先成為經紀人」 heading;
 *   - a browser that refuses storage, or a failed sign-up, shows the maker instead of the same messages as before;
 *   - a returning browser (key + player, or key + unknown to the server) goes anywhere but its player or the maker.
 * Usage: node tests/agentpage.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);

/* ---- a fake DOM: just enough for ui/agent.js (and the modules it imports) ---- */
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.hidden = false; this.className = ''; this.dataset = {}; this.attrs = {}; this._text = ''; this.style = { setProperty() {} };
    this.classList = { toggle: (c, on) => { const s = new Set(this.className.split(' ').filter(Boolean)); (on ? s.add(c) : s.delete(c)); this.className = [...s].join(' '); }, add: c => this.classList.toggle(c, true), remove: c => this.classList.toggle(c, false) }; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  append(...n) { for (const c of n) this.children.push(typeof c === 'string' ? Object.assign(new El('#text'), { _text: c }) : c); }
  appendChild(c) { this.children.push(c); return c; }
  replaceChildren(...n) { this.children = []; this._text = ''; this.append(...n); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  addEventListener() {}
  all(test, out = []) { if (test(this)) out.push(this); for (const c of this.children) c.all?.(test, out); return out; }
}
const IDS = ['account', 'status', 'wiz', 'stage', 'stageCap', 'cardInfo', 'cardName', 'cardMeta', 'cardBadge', 'cardOvr', 'cardStats', 'cardPitches', 'maker', 'claim', 'mine', 'mode'];
const page = () => Object.fromEntries(IDS.map(id => [id, Object.assign(new El('div'), { hidden: id !== 'status' })]));

/* one run of the page: `mode` says what the browser and the server do */
async function run({ key = null, storage = true, agent = 'ok', mine = null, made = null, claimable = null }) {
  const dom = page(), calls = [], bodies = [], store = new Map(); if (key) store.set('cloudball.agentKey', key);
  globalThis.document = { getElementById: id => dom[id], createElement: t => new El(t), querySelectorAll: () => [], addEventListener() {}, hidden: false, body: new El('body') };
  globalThis.window = { requestIdleCallback() {} };   /* the 3D preview never boots here */
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage
    ? { getItem: k => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)) }
    : { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } } });
  const reply = body => ({ status: 200, json: async () => body });
  globalThis.fetch = async (url, opt = {}) => {
    const method = opt.method || 'GET'; calls.push(`${method} ${url}`);
    if (opt.body) bodies.push({ url, body: JSON.parse(opt.body) });
    if (url.startsWith('/api/freeagents')) throw new Error('the create page must not call /api/freeagents (#1152)');
    if (url.startsWith('/api/agent/draw')) return reply({ ok: true, n: 0, name: '測試', taken: false });
    if (url === '/api/agent' && method === 'POST') return agent === 'ok' ? reply({ ok: true, new: true }) : { status: 429, json: async () => ({ ok: false, why: 'limit' }) };
    if (url === '/api/player' && method === 'POST' && made) return { status: 201, json: async () => ({ ok: true, player: made }) };
    if (url === '/api/player/claimable' && claimable) return reply({ ok: true, players: claimable });
    if (url === '/api/player/place' && method === 'POST') { const b = JSON.parse(opt.body); return reply({ ok: true, place: b.place, ...(b.team ? { team: b.team } : {}) }); }
    if (url === '/api/player' && method === 'GET') return mine === 'unknown' ? reply({ ok: false, why: 'unknown' }) : reply({ ok: true, player: mine });
    return reply({ ok: false, why: 'closed' });
  };
  await import(pathToFileURL(path.join(ROOT, `ui/agent.js`)).href + `?run=${Math.random()}`);
  for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r));   /* let start() and its calls settle */
  return { dom, calls, bodies, store };
}
const shown = dom => !dom.maker.hidden && dom.maker.children.length > 0;
const buttons = dom => dom.maker.all(e => e.tag === 'button').map(b => b.textContent);

/* 1. a fresh load: no click, one sign-up, the maker, the one-line warning */
{
  const r = await run({});
  if (!shown(r.dom)) bad('fresh load: the player maker must show without a click');
  if (r.calls.filter(c => c === 'POST /api/agent').length !== 1) bad(`fresh load: expected exactly one sign-up call, saw ${JSON.stringify(r.calls)}`);
  const key = r.store.get('cloudball.agentKey'); if (!/^[0-9a-f]{64}$/.test(key || '')) bad('fresh load: the new key must be stored (64 hex)');
  if (!r.dom.maker.textContent.includes('不用註冊') || !r.dom.maker.textContent.includes('清除資料就找不回來')) bad('the maker must carry the one-line warning (no password, key lives in this browser)');
  if (r.dom.maker.textContent.includes('先成為經紀人') || buttons(r.dom).includes('一鍵開始')) bad('the maker must not show the old register heading or button');
  if (r.dom.status.textContent && !r.dom.status.hidden) bad(`fresh load: no status line expected once signed up, saw 「${r.dom.status.textContent}」`);
}
/* 1a. #1406: with someone to claim, one entry holds 新創一位 / 認領現成: the maker shows first, the switch swaps it for the list and back; nobody to claim = no switch */
{
  const row = { id: 'fa-c', kind: 'bat', ovr: 40, player: { id: 'fa-c', name: '可認領', num: 7, pos: 'SS', hand: 'R', age: 22, place: 'second' } };
  const r = await run({ claimable: [row] }), mode = r.dom.mode, tabs = mode.all(e => e.tag === 'button');
  if (mode.hidden || tabs.map(b => b.textContent).join() !== '新創一位,認領現成') bad(`#1406: expected the 新創一位 / 認領現成 switch, saw 「${tabs.map(b => b.textContent)}」`);
  else {
    if (r.dom.maker.hidden || !r.dom.claim.hidden) bad('#1406: the maker shows first, the claim list hidden');
    tabs[1].onclick(); if (!r.dom.maker.hidden || r.dom.claim.hidden) bad('#1406: 認領現成 shows the list and hides the maker');
    tabs[0].onclick(); if (r.dom.maker.hidden || !r.dom.claim.hidden) bad('#1406: 新創一位 brings the maker back');
  }
  const none = await run({ claimable: [] }); if (!none.dom.mode.hidden || !none.dom.claim.hidden) bad('#1406: nobody to claim = no switch, no list');
}
/* 1b. #1134 / #1137: one 球員類型 card holds the 位置 field (part 2: buttons on a small field, 指定打擊 chip, 改當投手 chip); 打擊方向 sits beside it; 體型 presets are on the 外型 step */
{
  const r = await run({}), legends = r.dom.maker.all(e => e.tag === 'legend').map(e => e.textContent);
  const cards = r.dom.maker.all(e => e.tag === 'fieldset' && / card\b/.test(' ' + e.className));
  if (cards.length !== 1 || !legends.includes('球員類型')) bad(`#1134: expected one 球員類型 card, saw ${cards.length}`);
  for (const old of ['位置類型', '守備位置', '打擊方向', '體型預設']) if (legends.includes(old)) bad(`#1134: 「${old}」 must not be a heading of its own`);
  const texts = cards[0] ? cards[0].all(e => e.tag === 'button').map(b => b.textContent) : [];
  for (const need of ['左外野', '中外野', '右外野', '三壘手', '游擊手', '二壘手', '一壘手', '捕手', '指定打擊', '投手']) if (!texts.includes(need)) bad(`#1137 part 2: the 位置 step lacks 「${need}」`);
  if (texts.includes('打者') || texts.includes('改當投手') || texts.includes('改當打者')) bad('#1408: no 打者 chip and no 改當 swap chips: one picker holds every spot');
  for (const need of ['左打', '右打']) if (!r.dom.maker.all(e => e.tag === 'button').some(b => b.textContent === need)) bad(`#1134: the 位置 step lacks the chip 「${need}」`);
  if (!r.dom.maker.all(e => e.className === 'pad').length) bad('#1409: the 外型 step lacks the 身形 pad');
  /* the diagram buttons move state.pos (the posted choice); the pressed one follows; 改當投手 swaps to the role chips and back */
  const pressed = () => r.dom.maker.all(e => e.tag === 'button' && e.dataset.v && e.attrs['aria-pressed'] === 'true' && e.className.includes('chip')).map(b => b.textContent);
  const btn = t => r.dom.maker.all(e => e.tag === 'button' && e.textContent === t)[0];
  if (!pressed().includes('游擊手')) bad(`#1137 part 2: 游擊手 is the default pick, pressed: ${pressed()}`);
  btn('捕手').onclick(); if (!pressed().includes('捕手') || pressed().includes('游擊手')) bad(`#1137 part 2: tapping 捕手 presses only 捕手, pressed: ${pressed()}`);
  btn('指定打擊').onclick(); if (!pressed().includes('指定打擊') || pressed().includes('捕手')) bad('#1137 part 2: 指定打擊 chip picks DH and unpicks the field button');
  btn('投手').onclick();
  for (const role of ['先發投手', '中繼投手', '後援投手', '終結投手']) if (!btn(role)) bad(`#1408: after tapping 投手 the chip 「${role}」 is missing`);
  if (!btn('左外野') || !btn('指定打擊') || !btn('右投') || !pressed().includes('投手') || pressed().includes('指定打擊')) bad(`#1408: a pitcher still sees the whole field with 投手 pressed, plus 右投 and roles; pressed: ${pressed()}`);
  btn('終結投手').onclick(); btn('指定打擊').onclick(); if (btn('先發投手') || !pressed().includes('指定打擊') || !btn('右打')) bad('#1408: tapping DH on the diagram turns the pitcher back into a batter');
  btn('左外野').onclick(); if (!pressed().includes('左外野')) bad('#1408: a field spot stays pickable after DH');
}
/* 1c. #1137 part 1: five steps, one panel visible at a time; the pills and the next / back buttons move between them; 建立球員 lives on the last step */
{
  const r = await run({}), form = r.dom.maker.children[0];
  const panels = form.children.filter(c => / wiz-step\b/.test(' ' + c.className)), vis = () => panels.map(p => !p.hidden).join();
  if (panels.length !== 4 || vis() !== 'true,false,false,false') bad(`#1137/#1409: expected 4 step panels with only the first shown, saw ${panels.length} / ${vis()}`);
  const pills = r.dom.maker.all(e => e.tag === 'ol')[0], pb = pills ? pills.all(e => e.tag === 'button') : [];
  if (pb.map(b => b.textContent.replace(/^\d /, '')).join() !== '名字,位置,外型,去向') bad('#1409: pills must be 名字 位置 外型 去向 (外型 and 能力 are one step)');
  const next = r.dom.maker.all(e => e.tag === 'button' && e.textContent.endsWith(' →'))[0];
  if (!next || next.textContent !== '位置 →') bad('#1137/#1296: the primary button says <next step> →');
  else { next.onclick(); if (vis() !== 'false,true,false,false') bad('#1137: next shows the second step only'); }
  pb[3] && pb[3].onclick(); if (vis() !== 'false,false,false,true') bad('#1137: tapping a pill jumps to its step');
  if (!panels[3].all(e => e.tag === 'button' && e.textContent === '建立球員').length) bad('#1137: 建立球員 is on the last step');
  pb[2] && pb[2].onclick(); const draw = r.dom.maker.all(e => e.tag === 'input' && e.attrs['aria-label'] === '球員名字')[0];
  if (draw && draw.value !== '') bad('#1137: typed values stay in the DOM across steps');
}
/* 1d. #1137 part 3: the card shows 綜合 and the six ability numbers of the form's own points, live; the stage buttons on the navy card read >= 4.5:1 */
{
  const r = await run({});
  const stats = r.dom.cardStats.all(e => e.tag === 'dd').map(e => e.textContent), names = r.dom.cardStats.all(e => e.tag === 'dt').map(e => e.textContent).join();
  if (names !== '打擊,長打,選球,速度,臂力,守備' || stats.length !== 6) bad(`#1137: the card shows the six batter numbers, saw ${names}`);
  const ovr = r.dom.cardOvr.textContent;
  if (!/^\d+$/.test(String(ovr))) bad('#1137: the card shows a 綜合 number');
  if (r.dom.cardBadge.hidden) bad('#1137: the 綜合 badge shows with the maker');
  const css = readFileSync(path.join(ROOT, 'ui/agent.css'), 'utf8'), lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  for (const [fg, bg, what] of [['#ffffff', '#2c5a43', 'stage button'], ['#ffffff', '#2c5a43', 'pressed kit button / 綜合 badge'], ['#d6cfbe', '#1c3b2c', 'ability label']]) if (ratio(fg, bg) < 4.5) bad(`#1137: ${what} contrast ${ratio(fg, bg).toFixed(2)} < 4.5`);
  if (!/\.pcard \.stage-ctl button[^{]*\{[^}]*background:var\(--field\);color:#fff/.test(css)) bad('#1137: stage buttons on the card are white on field green');
  if (!/\.stage-ctl button\{min-height:44px/.test(css)) bad('#1137: stage buttons stay >= 44px tall');
}
/* 1e. #1153: a pitcher picks 球種: 直球 fixed, up to two more; a third extra does nothing and says why; the line follows the count; the choice is posted */
{
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  const row = { id: 'fa-p', kind: 'pit', player: { id: 'fa-p', name: '測試', num: 9, role: 'SP', throws: 'R', age: 20, place: 'second' }, ratings: { stuff: 50, ctrl: 50, arm: 50, ovr: 50 } };
  const r = await run({ made: row }), btn = t => r.dom.maker.all(e => e.tag === 'button' && e.textContent === t)[0];
  if (r.dom.maker.all(e => e.tag === 'legend').some(e => e.textContent.startsWith('球種'))) bad('#1153: a batter has no 球種 block');
  btn('投手').onclick();
  const on = () => r.dom.maker.all(e => e.tag === 'button' && e.attrs['aria-pressed'] === 'true' && ['直球', '滑球', '曲球', '變速球', '指叉球'].includes(e.textContent)).map(b => b.textContent).join();
  const lines = () => r.dom.maker.all(e => e.tag === 'p' && /^(一種|兩種|三種)/.test(e.textContent)).map(e => e.textContent);
  if (on() !== '直球' || lines()[0] !== '一種球：升最快') bad(`#1153: a new pitcher starts with 直球 only and its line, saw ${on()} / ${lines()}`);
  for (const t of ['滑球', '曲球', '變速球', '指叉球']) if (!btn(t)) bad(`#1153: chip 「${t}」 missing`);
  btn('直球').onclick && btn('直球').onclick();
  if (!on().includes('直球')) bad('#1153: 直球 cannot be turned off');
  btn('滑球').onclick(); btn('曲球').onclick();
  if (on() !== '直球,滑球,曲球' || !lines()[0].startsWith('三種球')) bad(`#1153: two extras make three pitches, saw ${on()} / ${lines()}`);
  btn('指叉球').onclick();
  if (on() !== '直球,滑球,曲球') bad(`#1153: a third extra does nothing, saw ${on()}`);
  if (!r.dom.maker.all(e => e.tag === 'p' && e.attrs.role === 'status').some(e => e.textContent === '最多 3 種')) bad('#1153: the refused tap says why');
  btn('滑球').onclick(); if (on() !== '直球,曲球' || !lines()[0].startsWith('兩種球')) bad(`#1153: taking one off gives two, saw ${on()} / ${lines()}`);
  if (!r.dom.cardPitches.textContent.includes('直球・曲球') || r.dom.cardPitches.hidden) bad(`#1153: the card lists his pitches, saw 「${r.dom.cardPitches.textContent}」`);
  const make = r.dom.maker.all(e => e.tag === 'button' && e.textContent === '建立球員')[0]; make.onclick(); await settle();
  const post = r.bodies.find(b => b.url === '/api/player');
  if (!post || JSON.stringify(post.body.pitches) !== '["直球","曲球"]') bad(`#1153: the create call carries pitches, saw ${JSON.stringify(post && post.body.pitches)}`);
  btn('捕手').onclick(); r.bodies.length = 0; make.onclick(); await settle();
  const post2 = r.bodies.find(b => b.url === '/api/player');
  if (post2 && post2.body.pitches !== undefined) bad('#1153: a batter posts no pitches');
}
/* 2. storage refused: the same message as before, no maker, no sign-up call */
{
  const r = await run({ storage: false });
  if (shown(r.dom) || !r.dom.status.textContent.includes('不讓我們存資料') || !r.dom.status.classList || !r.dom.status.className.includes('err')) bad('refused storage: show the old message as an error, not the maker');
  if (r.calls.includes('POST /api/agent')) bad('refused storage: must not sign up');
}
/* 3. sign-up refused by the server: the old message, no maker */
{
  const r = await run({ agent: 'limit' });
  if (shown(r.dom) || !r.dom.status.textContent.includes('名額滿了')) bad('failed sign-up: show the server reason, not the maker');
}
/* 4. a returning browser: key and no player -> maker with no second sign-up; key unknown to the server -> signs up quietly with the same key; key and player -> the player */
{
  const key = 'ab'.repeat(32);
  const a = await run({ key, mine: null });
  if (!shown(a.dom) || a.calls.includes('POST /api/agent')) bad('returning browser without a player: maker, no sign-up');
  const b = await run({ key, mine: 'unknown' });
  if (!shown(b.dom) || b.calls.filter(c => c === 'POST /api/agent').length !== 1 || b.store.get('cloudball.agentKey') !== key) bad('key unknown to the server: sign up again with the same key, then the maker');
  const row = { id: 'fa-abc', kind: 'bat', player: { id: 'fa-abc', name: '老球員', num: 7, pos: 'SS', bats: 'R', age: 22, ht: 180, wt: 80 }, ratings: { con: 60, pow: 60, eye: 60, spd: 60, arm: 60, ovr: 60, pot: 70 } };
  const c = await run({ key, mine: row });
  if (shown(c.dom) || c.dom.mine.hidden) bad('returning browser with a player: show the player, not the maker');
  { const { FRIENDLY_HREF } = await import(pathToFileURL(path.join(ROOT, 'ui/friendly_cta.js')).href);   /* #1449 F1: one primary 打友誼賽 link, first under the heading */
    const links = c.dom.mine.all(e => e.tag === 'a' && e.href === FRIENDLY_HREF), first = c.dom.mine.children[1];
    if (links.length !== 1 || !first || !first.all(e => e === links[0]).length) bad('#1449 F1: your player must show one 打友誼賽 link right under the heading'); }
  { const card = c.dom.mine.all(e => e.tag === 'li' && / ballcard\b/.test(' ' + e.className));   /* #1450 part 7: the created player is one ball card with his name, number and 綜合 */
    if (card.length !== 1 || !card[0].textContent.includes('老球員') || !card[0].textContent.includes('#7') || !card[0].textContent.includes('綜合')) bad('#1450: the created player must be one ball card with name, number and 綜合'); }
  if (c.store.get('cloudball.myPlayerId') !== 'fa-abc') bad('#399: showing the player must store his id under cloudball.myPlayerId for the data site');
  if (a.store.has('cloudball.myPlayerId')) bad('#399: no player, no myPlayerId');
  /* #384: a created player's potential is hidden: no 潛力 row in the card, no pot in the compare rows */
  if (c.dom.mine.textContent.includes('潛力') || c.dom.mine.textContent.includes('70')) bad('#384: the created player card must not show 潛力 or the pot value');
  const { compareKeys } = await import(pathToFileURL(path.join(ROOT, 'ui/compare.js')).href);
  const hid = { kind: 'bat', hidePot: true }, pub = { kind: 'bat' };
  if (compareKeys(hid, pub).some(([k]) => k === 'pot') || compareKeys(pub, hid).some(([k]) => k === 'pot')) bad('#384: compare rows of a created player must not include pot');
  if (!compareKeys(pub, pub).some(([k]) => k === 'pot')) bad('compare rows of factory players still show pot (guide page)');
}
/* 6. #438: the start place. Two place buttons before 建立球員, 二軍 pressed by default; the pick is posted as `place` beside the choice;
 * the shown player says where he is and one button moves him to the other place through POST /api/player/place */
{
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  const row = { id: 'fa-new', kind: 'bat', player: { id: 'fa-new', name: '測試', num: 3, pos: 'SS', bats: 'R', age: 20, place: 'second' }, ratings: { con: 50, pow: 50, eye: 50, spd: 50, arm: 50, ovr: 50 } };
  const r = await run({ made: row });
  const chips = r.dom.maker.all(e => e.tag === 'button' && e.className === 'chip' && (e.dataset.v === 'second' || e.dataset.v === 'free'));
  if (chips.length !== 2) bad(`#438: expected the 二軍 and 自由市場 buttons in the maker, saw ${chips.length}`);
  else {
    const [second, free] = ['second', 'free'].map(v => chips.find(b => b.dataset.v === v));
    if (second.attrs['aria-pressed'] !== 'true' || free.attrs['aria-pressed'] !== 'false') bad('#438: 二軍 must be the default pick');
    if (second.textContent !== '二軍' || free.textContent !== '自由市場') bad('#438: each place button carries its name (#1296: the long line is gone)');
    const make = r.dom.maker.all(e => e.tag === 'button' && e.textContent === '建立球員')[0];
    make.onclick(); await settle();
    let post = r.bodies.find(b => b.url === '/api/player');
    if (!post || post.body.place !== 'second') bad(`#438: the default create must post place 'second', saw ${JSON.stringify(post && post.body.place)}`);
    const { validateCreate } = await import(pathToFileURL(path.join(ROOT, 'league/freeagents.js')).href);
    if (post) { const { place, ...choice } = post.body; if (validateCreate(choice).length) bad(`#438: the posted choice without place must stay valid: ${validateCreate(choice).join('; ')}`); }
    free.onclick(); r.bodies.length = 0; make.onclick(); await settle();
    post = r.bodies.find(b => b.url === '/api/player');
    if (!post || post.body.place !== 'free') bad('#438: picking 自由市場 must post place \'free\'');
  }
  const mine = r.dom.mine.textContent;
  if (!mine.includes('目前在二軍')) bad(`#438: the created player must say where he is (目前在二軍), saw 「${mine.slice(0, 80)}」`);
  const move = r.dom.mine.all(e => e.tag === 'button' && e.dataset.to)[0];
  if (!move || move.dataset.to !== 'free' || !move.textContent.startsWith('改去自由市場')) bad('#438: a 二軍 player gets one 改去自由市場 button');
  else {
    r.bodies.length = 0; await move.onclick(); await settle();
    const p = r.bodies.find(b => b.url === '/api/player/place');
    if (!p || p.body.place !== 'free' || Object.keys(p.body).length !== 1) bad(`#438: the move posts only {place:'free'}, saw ${JSON.stringify(p && p.body)}`);
    if (!r.dom.mine.textContent.includes('目前在自由市場') || move.dataset.to !== 'second') bad('#438: after the move the line says 自由市場 and the button moves him back to 二軍');
  }
  /* a player stored before #438 has no place: he shows as 自由市場, where he was */
  const old = await run({ key: 'cd'.repeat(32), mine: { ...row, player: { ...row.player, place: undefined } } });
  if (!old.dom.mine.textContent.includes('目前在自由市場')) bad('#438: a player without a place shows as 自由市場');
}
/* 7. #627 part 11: a created 二軍 player with no team gets one button per league team; a tap posts {place:'second', team}, the team is shown and the
 * buttons go; 自由市場 hides the picker; a player who already has a team shows it and has no buttons */
{
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  const { TEAMS } = await import(pathToFileURL(path.join(ROOT, 'league/teams.js')).href);
  const row = { id: 'fa-t', kind: 'bat', player: { id: 'fa-t', name: '測試', num: 3, pos: 'SS', bats: 'R', age: 20, place: 'second' }, ratings: { con: 50, pow: 50, eye: 50, spd: 50, arm: 50, ovr: 50 } };
  const r = await run({ key: 'ab'.repeat(32), mine: row });
  const picks = () => r.dom.mine.all(e => e.tag === 'button' && e.dataset.team);
  if (picks().length !== TEAMS.length) bad(`#627: expected ${TEAMS.length} team buttons, saw ${picks().length}`);
  else {
    r.bodies.length = 0; await picks()[1].onclick(); await settle();
    const p = r.bodies.find(b => b.url === '/api/player/place');
    if (!p || p.body.place !== 'second' || p.body.team !== TEAMS[1].id || Object.keys(p.body).length !== 2) bad(`#627: a tap posts {place:'second', team}, saw ${JSON.stringify(p && p.body)}`);
    if (!r.dom.mine.textContent.includes(`二軍球隊：${TEAMS[1].name}`)) bad('#627: the picked team must be shown');
    if (r.dom.mine.all(e => e.className === 'chips' && e.hidden).length !== 1) bad('#627: the team buttons go once a team is picked');
    const move = r.dom.mine.all(e => e.tag === 'button' && e.dataset.to)[0]; await move.onclick(); await settle();
    const box = r.dom.mine.all(e => e.className === 'team-pick')[0];
    if (!box || !box.hidden || row.player.team != null) bad('#627: going to 自由市場 hides the picker and drops the team');
  }
  const seated = await run({ key: 'cd'.repeat(32), mine: { ...row, player: { ...row.player, team: TEAMS[0].id } } });
  if (!seated.dom.mine.textContent.includes(`二軍球隊：${TEAMS[0].name}`)) bad('#627: a seated player shows his team');
  if (seated.dom.mine.all(e => e.className === 'chips' && !e.hidden).length) bad('#627: a seated player has no team buttons');
}
/* 5. the page itself: no register section left in the markup */
const html = readFileSync(path.join(ROOT, 'agent.html'), 'utf8');
if (/id="account"|一鍵開始/.test(html)) bad('agent.html: the register section is gone, nothing may point at it');

console.log(problems.length ? problems.map(p => 'FAIL ' + p).join('\n') : 'OK agent page flow (fresh load reaches the maker without a click, 4 browser states, #438 start place and move, #627 team picker)');
process.exit(problems.length ? 1 : 0);
