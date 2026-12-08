/* Fan agent page (agent.html, #179): sign up silently on load (#350), draw a name, choose, spend the points, create one player, see the
 * free-agent list. No free text anywhere: every choice is a button, a chip or a slider, and the server judges it again.
 * The account is a random 32-byte key kept in localStorage; the server stores only its SHA-256 (functions/lib/agents.js).
 * Every call that is not answered ok (no binding, production, offline, a static server) reads as 「還沒開放」. */
import { PLACE_TEXT, PLACE_TOMORROW, placeLabel } from './place_text.js';
import { CREATE, validateCreate, pointKeys, budgetOf, positionFit, presetBody, presetHt, PLACES, DEFAULT_PLACE, placeOf, NAME_MAX as CREATE_NAME_MAX, nameProblem } from '../league/freeagents.js';
import { makePreview } from './agent-preview.js';
import { sampleOr, PREVIEW_WHY, PREVIEW_NOTE } from './sample-api.js';
import { agentSetBox } from './agentset-box.js';
import { claimBox } from './claimbox.js';
import { FRIENDLY_CTA, FRIENDLY_HREF } from './friendly_cta.js';
import { TEAMS } from '../league/teams.js';
import { ratingRow } from './bars.js';
import { attachCompare } from './compare.js';
import { makerSpec, specOfRow, LOOK_CHIPS, LOOK_LEGEND } from './preview-spec.js';
import { baseSpread, bodyOfPad, padOfBody, nudge, quadrantOf, QUADRANT_HINT, NUDGE_MAX } from '../league/bodypad.js';
import { needsOf, slotLine, abilityTag, compareLine, overallOfPoints, RBI_NOTE, WORD } from '../league/needs.js';

const KEY_NAME = 'cloudball.agentKey';
const POS = { C: '捕手', '1B': '一壘手', '2B': '二壘手', '3B': '三壘手', SS: '游擊手', LF: '左外野', CF: '中外野', RF: '右外野', DH: '指定打擊' };
const ROLE = { SP: '先發投手', MR: '中繼投手', RP: '後援投手', CL: '終結投手' };
const HAND = { L: '左', R: '右' };
const BODY = { slim: '精瘦', power: '力量', heavy: '壯碩' };
const BUILD = { normal: '標準', slim: '精瘦', power: '力量型', heavy: '壯碩' };
const BAT_RATINGS = { con: '打擊', pow: '長打', eye: '選球', spd: '速度', arm: '臂力', def: '守備' };
const PIT_RATINGS = { stuff: '球威', ctrl: '控球', arm: '臂力' };
const KIND = { bat: '打者', pit: '投手' };
const FIELD_ORDER = ['CF', 'LF', 'RF', 'SS', '2B', '3B', '1B', 'C'];   /* top to bottom of the field diagram, #1137 part 2 */
const STEP_NAME = ['名字', '位置', '外型', '去向'], STEP_HEAD = ['名字', '位置', '外型', '去向'];   /* #1409: 外型 and 能力 are one step */   /* #1296: one word per step */
/* #438: where a new player starts (league/freeagents.js PLACES), one button each with its one-line text; the server stores it */
export const PLACE = PLACE_TEXT;   /* #1307 part 4a: shared with ui/site/me.js (ui/place_text.js); placeLabel = label only (#1296), PLACE[p][1] is the long form (tooltip) */
const NAME_WHY = w => /empty/.test(w) ? '名字不能空白。' : /at most/.test(w) ? `名字最多 ${CREATE_NAME_MAX} 個字。` : /already used/.test(w) ? '這個名字已經是聯盟球員用了，換一個。' : '名字不能有 < > & 引號或控制字元。';
const WHY = { limit: '今天的新帳號名額滿了，明天再來。', already: '你已經有一位球員了。', role: '你已經是領隊，不能再建立球員。', name: '這個名字剛被別人用掉，換一個。', invalid: '選項有誤，請重新選。', key: '帳號資料不對。', unknown: '伺服器找不到這個帳號。', [PREVIEW_WHY]: PREVIEW_NOTE };

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const store = {
  get() { try { return localStorage.getItem(KEY_NAME); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(KEY_NAME, v); return localStorage.getItem(KEY_NAME) === v; } catch (e) { return false; } },
};
const newKey = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');

/* one call: { status, body }; status 0 = no answer; anything but a JSON body reads as closed */
async function api(path, { method = 'GET', body, key } = {}) {
  const sample = sampleOr(globalThis.SITE, path, { method });   /* #1141: the Pages mirror has no backend; its sample answers never leave the browser */
  if (sample) return sample;
  try {
    const headers = {}; if (key) headers.authorization = `Bearer ${key}`; if (body) headers['content-type'] = 'application/json';
    const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    const json = await res.json().catch(() => null);
    return { status: res.status, body: json && typeof json === 'object' ? json : null };
  } catch (e) { return { status: 0, body: null }; }
}
const isClosed = r => !r.body || r.status === 0 || r.status === 404 || r.status === 405 || r.status === 501 || r.body.why === 'closed';
/* the live preview (#189): sticky box at the top; it shows the choice being made, or a player picked from a list */
const preview = makePreview($('stage'));
const showPreview = (spec, caption, maker) => {
  $('stage').hidden = false; $('stageCap').textContent = caption; preview.show(spec);
  if ($('wiz')) $('wiz').hidden = false; if ($('cardInfo')) $('cardInfo').hidden = !maker; if ($('cardBadge')) $('cardBadge').hidden = !maker;   /* the card's name line belongs to the maker only */
};
const say = (text, err) => { const s = $('status'); s.textContent = text; s.hidden = !text; s.classList.toggle('err', !!err); };

/* ---- 取回 (#435): the browser remembers the ids it released (site-page.js); the server decides again who may take him back ---- */
const RELEASED_KEY = 'cloudball.releasedIds';
const releasedByMe = id => { try { return id != null && JSON.parse(localStorage.getItem(RELEASED_KEY) || '[]').includes(String(id)); } catch (e) { return false; } };
async function reclaimPlayer(row, btn) {
  const key = store.get(), pid = String(row.id ?? row.player.id); btn.disabled = true;
  const r = await api('/api/player/reclaim', { method: 'POST', key, body: { id: pid } });
  if (r.body && r.body.ok) {
    try { localStorage.setItem('cloudball.myPlayerId', pid); const old = JSON.parse(localStorage.getItem(RELEASED_KEY) || '[]').filter(x => x !== pid); if (r.body.released != null) old.push(String(r.body.released)); localStorage.setItem(RELEASED_KEY, JSON.stringify(old)); } catch (e) { /* storage blocked */ }
    location.reload(); return;
  }
  btn.disabled = false; say(r.body && r.body.why === 'taken' ? '他已經被別人簽走了，取不回來。' : '取回失敗，等一下再試。', true);
}

/* ---- team needs (#431): display only, read once from the data site's roster file; no answer = no needs lines ---- */
const rosterData = (async () => {
  try { const r = await fetch('league/site/players.json'), j = await r.json(), needs = needsOf(j); return needs.teams.length ? { players: j, needs } : null; } catch (e) { return null; }
})();

/* ---- player rows (same look as the guide page) ---- */
function playerRow(row) {
  const p = row.player, R = row.ratings, pit = row.kind === 'pit', li = el('li', 'p'), who = el('div', 'who'), r = el('dl', 'r');
  const meta = pit ? `${ROLE[p.role] || p.role}・${HAND[p.throws] || ''}投` : `${POS[p.pos] || p.pos}・${HAND[p.hand] || ''}打`;
  who.append(el('b', null, p.name), el('span', 'no num', `#${p.num}`), el('span', null, meta), el('span', null, `${p.age} 歲`));
  r.appendChild(ratingRow('綜合', R.ovr, 'ovr'));
  for (const [k, label] of Object.entries(pit ? PIT_RATINGS : BAT_RATINGS)) if (R[k] !== undefined) r.appendChild(ratingRow(label, R[k]));
  if (!pit) who.appendChild(el('span', 'fit', `守位適性：${positionFit(p.pos, R)}`));
  const see = el('button', 'see', '看他'); see.type = 'button'; see.setAttribute('aria-label', `看 ${p.name} 的樣子`); who.appendChild(see);
  if (row.free && releasedByMe(p.id ?? row.id)) { const b = el('button', 'see', '取回'); b.type = 'button'; b.onclick = ev => { ev.stopPropagation(); reclaimPlayer(row, b); }; who.appendChild(b); }   /* #435 */
  li.onclick = () => { for (const o of document.querySelectorAll('li.p[aria-current]')) o.removeAttribute('aria-current'); li.setAttribute('aria-current', 'true'); showPreview(specOfRow(row), `${p.name} #${p.num}`); };
  li.append(who, r);
  attachCompare(li, { id: `fa:${p.id ?? p.name}`, name: p.name, num: p.num, meta, kind: row.kind, R: { ...R, pot: undefined }, hidePot: true });/* #384: potential is hidden for created players */
  return li;
}

/* ---- 認領 (#627 part 3b): under the maker, a list of 系統 二軍 players he may take instead of creating one ---- */
async function showClaim(key) {
  const host = $('claim'); if (!host) return;
  const box = claimBox({ api, key, isClosed, onClaimed: row => showMine(row), onPick: row => showPreview(specOfRow(row), `${row.player.name} #${row.player.num}`) });
  host.replaceChildren(box); await box.load(); host.hidden = true;
  /* #1406: one entry, two choices inside it: 新創一位 (the maker) or 認領現成 (the list). Nobody to claim = no switch, the maker alone. */
  const bar = $('mode'); if (!bar || box.hidden) return;
  const set = claim => {
    host.hidden = !claim; $('maker').hidden = claim; if ($('wiz')) $('wiz').classList.toggle('solo', claim);
    for (const b of bar.children) b.setAttribute('aria-pressed', String((b.dataset.v === 'claim') === claim));
  };
  bar.replaceChildren();
  for (const [v, t] of [['make', '新創一位'], ['claim', '認領現成']]) { const b = el('button', null, t); b.type = 'button'; b.dataset.v = v; b.onclick = () => set(v === 'claim'); bar.appendChild(b); }
  set(false); bar.hidden = false;
}

/* ---- your player ---- */
function showMine(row) {
  const pid = row.id ?? (row.player && row.player.id); try { if (pid != null) localStorage.setItem('cloudball.myPlayerId', String(pid)); } catch (e) { /* storage blocked: the data site cannot find him */ }  /* #399: the data site's 我的球員 looks him up by this id */
  const s = $('mine'); s.replaceChildren(el('h2', null, '你的球員'));
  /* #1449 F1: one primary next step right after 建立球員 (and on every return): the 友誼賽 + 預測 block, the way he grows */
  { const go = el('a', 'btn play-cta', `▶ ${FRIENDLY_CTA}`); go.href = FRIENDLY_HREF; s.appendChild(el('p', 'agent-entry')).appendChild(go); }
  const ul = el('ul', 'roster me'), card = playerRow(row); card.classList.add('ballcard'); ul.appendChild(card);  /* #1450: the created player is his ball card (white, serif name, green condensed number), not a list row */ s.append(ul, placeBox(row), el('p', 'left', '1 / 1'));
  if (pid != null && (row.kind === 'bat' || row.kind === 'pit')) { const adv = el('details', 'adv'); adv.append(el('summary', null, '進階：經紀人設定'), agentSetBox({ api, key: store.get(), pid, kind: row.kind, storage: localStorage, isClosed })); s.append(adv); }   /* #795 part 5; #1449 F11: closed behind one 進階 line */
  s.hidden = false; $('maker').hidden = true; if ($('wiz')) $('wiz').classList.add('solo'); if ($('claim')) $('claim').hidden = true; if ($('mode')) $('mode').hidden = true; showPreview(specOfRow(row), `${row.player.name} #${row.player.num}`);
}

/* #438: 目前在 二軍 / 自由市場, and one button to move him to the other place (POST /api/player/place; nothing else changes) */
function placeBox(row) {
  const box = el('div', 'place-now'), line = el('p', 'left'), move = el('button', 'btn ghost'), note = el('p', 'status'); move.type = 'button'; note.setAttribute('role', 'status');
  let now = placeOf(row.player); const picker = teamPicker(row, () => now);
  const draw = () => { const to = PLACES.find(p => p !== now); line.textContent = `目前在${placeLabel(now)}`; move.textContent = `改去${placeLabel(to)}`; move.dataset.to = to; };
  move.onclick = async () => {
    const key = store.get(), to = move.dataset.to; move.disabled = true; note.textContent = ''; note.classList.remove('err');
    const r = await api('/api/player/place', { method: 'POST', key, body: { place: to } });
    move.disabled = false;
    if (r.body && r.body.ok) { now = r.body.place; row.player.place = now; if (now === 'free') delete row.player.team; draw(); if (picker.refresh) picker.refresh(); return; }
    note.classList.add('err'); note.textContent = isClosed(r) ? '還沒開放。' : '換不過去，等一下再試。';
  };
  draw(); box.append(line, move, note, picker); return box;
}

/* #627 part 11: a created player in 二軍 with no team yet picks one of the league teams (POST /api/player/place {place:'second', team});
 * the server seats him in that team's 二軍 and /api/fans/export lists him. One tap per team (44px), the picked team is shown, no picker after. */
function teamPicker(row, placeNow) {
  const box = el('div', 'team-pick'), line = el('p', 'left'), btns = el('div', 'chips'), note = el('p', 'status'); note.setAttribute('role', 'status');
  const draw = () => {
    const t = row.player.team != null ? TEAMS.find(q => q.id === row.player.team) : null;
    box.hidden = placeNow() !== 'second';
    if (t) { line.textContent = `二軍球隊：${t.name}`; btns.hidden = true; } else { line.textContent = '二軍球隊'; btns.hidden = false; }
  };
  for (const t of TEAMS) {
    const b = el('button', 'chip', t.short); b.type = 'button'; b.dataset.team = t.id;
    b.onclick = async () => {
      const key = store.get(); for (const x of btns.children) x.disabled = true; note.textContent = ''; note.classList.remove('err');
      const r = await api('/api/player/place', { method: 'POST', key, body: { place: 'second', team: t.id } });
      for (const x of btns.children) x.disabled = false;
      if (r.body && r.body.ok) { row.player.team = r.body.team || t.id; draw(); return; }
      note.classList.add('err'); note.textContent = isClosed(r) ? '還沒開放。' : '選不了這隊，等一下再試。';
    };
    btns.appendChild(b);
  }
  box.append(line, btns, note); box.refresh = draw; draw();
  return box;
}

/* ---- the maker ---- */
function chipGroup(legend, options, current, onPick, cls) {
  const f = el('fieldset', 'field'), box = el('div', 'chips' + (cls ? ' ' + cls : '')); f.appendChild(el('legend', null, legend));
  const set = v => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  for (const [v, label] of options) { const b = el('button', 'chip', label); b.type = 'button'; b.dataset.v = String(v); b.onclick = () => { set(v); onPick(v); }; box.appendChild(b); }
  set(current); f.appendChild(box); return f;
}
/* #1134: a chip row with no legend of its own (the card's one heading covers it); `label` is only the screen-reader name of the group */
function chipRow(label, options, current, onPick) {
  const box = el('div', 'chips'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', label);
  const set = v => { for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
  for (const [v, text] of options) { const b = el('button', 'chip', text); b.type = 'button'; b.dataset.v = String(v); b.onclick = () => { set(v); onPick(v); }; box.appendChild(b); }
  set(current); return box;
}
/* a batter always gets the defence slider (#378 part 6): his points hold def, so the pool is budget + defBudget */
const evenPoints = kind => { const c = { kind, points: kind === 'bat' ? { [CREATE.defKey]: 0 } : {} }, keys = pointKeys(c);
  return Object.fromEntries(keys.map(k => [k, budgetOf(c) / keys.length])); };
const defaults = kind => ({ kind, [kind === 'bat' ? 'pos' : 'role']: kind === 'bat' ? 'SS' : 'SP', [kind === 'bat' ? 'bats' : 'throws']: 'R', body: presetBody('normal'), ht: presetHt('normal'),
  look: { head: 0, skin: 0, hair: 0 }, points: evenPoints(kind), ...(kind === 'pit' ? { pitches: [CREATE.pitches[0]] } : {}) });   /* #1153: a new pitcher starts with the fastball only */
/* #1153: one line on the trade-off, by how many pitches he starts with (no numbers the code cannot back) */
export const PITCH_LINE = n => n <= 1 ? '一種球：升最快' : n === 2 ? '兩種球：升較慢' : '三種球：升最慢';

function buildMaker(key, state) {
  const s = $('maker'); s.replaceChildren();
  const draw = { n: 0, name: '', busy: false };
  const faceSeed = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);   /* #1407: the preview face, drawn once; the name never shapes it */
  let place = DEFAULT_PLACE;   /* #438: not part of the choice validateCreate judges; posted beside it */
  const form = el('div'), nameBox = el('div', 'namebox'), nameText = el('b', null, '…');
  nameBox.append(nameText);   /* #1132: no redraw button; the name is typed, or this one drawn once */
  /* #1063: the fan may type the name (same rules as a guild name); left empty, the drawn name below is used */
  const typed = el('input'); typed.type = 'text'; typed.value = ''; typed.maxLength = CREATE_NAME_MAX * 2; typed.placeholder = `最多 ${CREATE_NAME_MAX} 個字，不填就幫你取`; typed.setAttribute('aria-label', '球員名字');
  const typedMsg = el('p', 'left'); typedMsg.setAttribute('role', 'status');
  const nameField = el('fieldset', 'field'); nameField.append(el('legend', null, '名字'), typed, typedMsg, nameBox);
  const left = el('p', 'left'), make = el('button', 'btn', '建立球員'); make.type = 'button';
  const blockBox = el('div', 'left need'), blockMsg = el('span'), blockGo = el('button', 'chip', ''); blockGo.type = 'button'; blockGo.onclick = () => go(Number(blockGo.dataset.step)); blockBox.append(blockMsg, blockGo);
  const msg = el('p', 'status'); msg.setAttribute('role', 'status');
  const fit = el('p', 'left fit'), slotNeed = el('p', 'left need'), cmp = el('p', 'left need'), tags = {}, info = el('div', 'infos'); info.append(slotNeed, cmp);
  let data = null; rosterData.then(d => { data = d; showNeeds(); });
  const showNeeds = () => {   /* the same state the form posts; nothing here is sent anywhere */
    if (!data) return;
    const slot = state.kind === 'bat' ? state.pos : state.role;
    slotNeed.textContent = slotLine(data.needs, slot);
    for (const [k, t] of Object.entries(tags)) t.textContent = abilityTag(data.needs, k);
    cmp.textContent = compareLine(data.players, state); cmp.hidden = false;
  };
  const cm = () => Math.round(state.ht * 100);
  const metaLine = () => state.kind === 'bat' ? `${POS[state.pos]}・${HAND[state.bats]}打・${cm()} cm` : `${ROLE[state.role]}・${HAND[state.throws]}投・${cm()} cm`;
  const cardLive = () => {
    if (!$('cardName')) return;
    $('cardName').textContent = shownName() || '…'; $('cardMeta').textContent = metaLine();
    if ($('cardOvr')) $('cardOvr').textContent = overallOfPoints(state.kind, state.points);   /* #1137 part 3: same number as the 「綜合」 line, live */
    if ($('cardStats')) {   /* the six (pitchers: three) ability numbers; display points = his ratings */
      const names = state.kind === 'bat' ? BAT_RATINGS : PIT_RATINGS, box = $('cardStats'); box.replaceChildren();
      for (const k of Object.keys(names)) { const cell = el('div', 'pc-stat'); cell.append(el('dt', null, names[k]), el('dd', 'num', state.points[k])); box.appendChild(cell); }
    }
    if ($('cardPitches')) { $('cardPitches').textContent = state.kind === 'pit' && state.pitches ? `球種：${CREATE.pitches.filter(n => state.pitches.includes(n)).join('・')}` : ''; $('cardPitches').hidden = state.kind !== 'pit'; }   /* #1153 */
  };
  const shownName = () => typed.value.trim() || draw.name;
  const choice = () => typed.value.trim() ? { ...state, name: typed.value.trim() } : { ...state, nameDraw: draw.n };
  const look = () => { showPreview(makerSpec(choice(), faceSeed), shownName() ? `${shownName()}（還沒建立）` : '你正在捏的球員', true); cardLive(); };   /* the same object that is posted */
  const refresh = () => {
    const keys = pointKeys(state), free = budgetOf(state) - keys.reduce((t, k) => t + state.points[k], 0);
    left.textContent = free ? `剩 ${free} 點` : '✓'; left.classList.toggle('ok', !free);
    if (state.kind === 'bat') fit.textContent = `守位適性：${positionFit(state.pos, { def: state.points.def, arm: state.points.arm })}`;   /* display points = his ratings (freeagents.check) */
    const typedWhy = typed.value.trim() ? nameProblem(typed.value) : '';
    typedMsg.textContent = typedWhy ? NAME_WHY(typedWhy) : ''; typedMsg.classList.toggle('err', !!typedWhy);
    make.disabled = !!validateCreate(choice()).length || !shownName() || draw.busy;
    const block = typedWhy || !shownName() ? ['名字？', 0] : free ? [`剩 ${free} 點`, 2] : validateCreate(choice()).length ? ['有誤', 1] : null;   /* #1137: say why 建立球員 is off, with a way to the step */
    blockBox.hidden = !block || draw.busy; if (block) { blockMsg.textContent = block[0]; blockGo.dataset.step = String(block[1]); blockGo.textContent = `→ ${STEP_NAME[block[1]]}`; }
    cardLive(); if (step === 1) setHead();
    showNeeds();
  };
  const edit = fn => v => { fn(v); look(); };   /* every pick that can change the body redraws it at once */
  /* the draw: the server knows the seed; a name already taken is skipped by drawing on, up to CREATE.maxNameDraw */
  const drawName = async n => {
    draw.busy = true; refresh();
    for (; n <= CREATE.maxNameDraw; n++) {
      const r = await api(`/api/agent/draw?n=${n}`, { key });
      if (!r.body || !r.body.ok) { msg.textContent = '抽不到名字，等一下再試。'; break; }
      draw.n = r.body.n;
      if (!r.body.taken) { draw.name = r.body.name; break; }
    }
    nameText.textContent = draw.name || '…'; draw.busy = false; look();
    refresh();
  };
  typed.oninput = () => { look(); refresh(); };

  /* #1408: one picker for every spot: the field diagram holds the fielders, the pitcher on the mound and DH beside the field. Tapping 投手 switches to the pitcher kind (role chips below), tapping any other spot switches back to a batter. */
  const switchTo = to => { if (state.kind === to) return; for (const k of Object.keys(state)) delete state[k]; Object.assign(state, defaults(to)); };
  const card = el('fieldset', 'field card'), fields = el('div', 'card-rows'), side = el('div', 'pos-side'), more = el('div'), abil = el('div');
  card.append(el('legend', null, '球員類型'), fields);
  /* #1409 part 1: 身形 pad (x weight, y height). It sets the body mix, the height and the base spread of the points (league/bodypad.js);
   * the ability sliders below nudge single abilities by at most NUDGE_MAX, zero-sum, so the total stays and 綜合 does not climb. */
  const bodyState = { w: 0.5, h: 0.5, base: {} };
  function padBlock() {
    const box = el('fieldset', 'field bodypad'), pad = el('div', 'pad'), dot = el('span', 'pad-dot'), hint = el('p', 'left pad-hint');
    box.appendChild(el('legend', null, '身形：體重 ↔ 身高'));
    pad.tabIndex = 0; pad.setAttribute('role', 'group'); pad.setAttribute('aria-label', '身形：左右是體重，上下是身高（方向鍵可調）'); pad.append(el('span', 'pad-x', '輕 ← 體重 → 重'), el('span', 'pad-y', '高 ↑ 身高 ↓ 矮'), dot);
    const paint = () => {
      dot.style.left = `${bodyState.w * 100}%`; dot.style.top = `${(1 - bodyState.h) * 100}%`;
      hint.textContent = QUADRANT_HINT[state.kind][quadrantOf(bodyState.w, bodyState.h)];
    };
    const set = (w, h, quiet) => {
      bodyState.w = Math.max(0, Math.min(1, w)); bodyState.h = Math.max(0, Math.min(1, h));
      Object.assign(state, bodyOfPad(bodyState.w, bodyState.h));   /* body {slim,power,heavy} + ht */
      bodyState.base = baseSpread(state.kind, pointKeys(state), bodyState.w, bodyState.h); state.points = { ...bodyState.base };
      paint(); abilityBlock(); if (!quiet) { look(); refresh(); }   /* quiet: first build, before the step state exists */
    };
    const at = ev => { const r = pad.getBoundingClientRect(); return r && r.width ? set((ev.clientX - r.left) / r.width, 1 - (ev.clientY - r.top) / r.height) : null; };
    pad.onpointerdown = ev => { at(ev); if (pad.setPointerCapture && ev.pointerId != null) pad.setPointerCapture(ev.pointerId); pad.onpointermove = e => { if (e.buttons) at(e); }; };
    pad.onkeydown = ev => { const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[ev.key]; if (d) { if (ev.preventDefault) ev.preventDefault(); set(bodyState.w + d[0], bodyState.h + d[1]); } };
    pad.dataset.set = '1'; pad.set = set;
    box.append(pad, hint); box.padSet = set; box.paint = paint; return box;
  }
  /* the ability sliders: base +- NUDGE_MAX each; raising one lowers another (nudge), the rest of the sum is untouched */
  function abilityBlock() {
    const bat = state.kind === 'bat', keys = pointKeys(state), grid = el('div', 'pts'), names = bat ? BAT_RATINGS : PIT_RATINGS, cap = CREATE.cap[state.kind], base = bodyState.base;
    abil.replaceChildren(); for (const k of Object.keys(tags)) delete tags[k];
    const pts = el('fieldset', 'field'), outs = {}, inputs = {};
    pts.appendChild(el('legend', null, `能力（身形定底，每項最多再調 ±${NUDGE_MAX}，總和不變）`)); pts.title = `每項 ${CREATE.floor}–${cap}`;
    const sync = () => { for (const k of keys) { inputs[k].value = state.points[k]; outs[k].textContent = state.points[k]; } };
    for (const k of keys) {
      const row = el('div', 'pt'), input = el('input'), out = el('output', 'num', state.points[k]); outs[k] = out; inputs[k] = input;
      input.type = 'range'; input.min = Math.max(CREATE.floor, base[k] - NUDGE_MAX); input.max = Math.min(cap, base[k] + NUDGE_MAX); input.step = 1; input.value = state.points[k]; input.setAttribute('aria-label', names[k]);
      input.oninput = () => { state.points = nudge(state.kind, state.points, base, k, Number(input.value)); sync(); refresh(); };
      row.append(el('span', null, names[k]), input, out); grid.appendChild(row);
      if (WORD[k]) { const tag = el('span', 'left need'); tags[k] = tag; grid.appendChild(tag); }
    }
    if (bat) pts.appendChild(el('p', 'left', RBI_NOTE));
    pts.append(grid, left); if (bat) pts.appendChild(fit); abil.appendChild(pts);
    if (!bat) abil.appendChild(pitchBlock());
  }
  /* #1153: 球種. 直球 is fixed on; up to CREATE.starterPitches - 1 others toggle. A tap over the limit does nothing and says why. */
  function pitchBlock() {
    const box = el('fieldset', 'field pitches'), row = el('div', 'chips'), line = el('p', 'left pitch-line'), warn = el('p', 'left need'), max = CREATE.starterPitches;
    warn.setAttribute('role', 'status'); box.append(el('legend', null, `球種 最多 ${max} 種`), row, line, warn);
    const paint = () => {
      for (const b of row.children) { const on = state.pitches.includes(b.dataset.v); b.setAttribute('aria-pressed', String(on)); }
      line.textContent = PITCH_LINE(state.pitches.length);
    };
    for (const n of CREATE.pitches) {
      const b = el('button', 'chip', n); b.type = 'button'; b.dataset.v = n;
      if (n === CREATE.pitches[0]) { b.disabled = true; b.title = '直球一定有'; }
      else b.onclick = () => {
        const on = state.pitches.includes(n);
        if (!on && state.pitches.length >= max) { warn.textContent = `最多 ${max} 種`; return; }
        warn.textContent = ''; state.pitches = CREATE.pitches.filter(x => x === n ? !on : state.pitches.includes(x)); paint(); refresh();
      };
      row.appendChild(b);
    }
    paint(); return box;
  }
  function buildFields() {
    const bat = state.kind === 'bat'; fields.replaceChildren(); more.replaceChildren(); abil.replaceChildren(); for (const k of Object.keys(tags)) delete tags[k];
    const handRow = chipRow(bat ? '打擊方向' : '投球手', CREATE.hands.map(h => [h, bat ? `${HAND[h]}打` : `${HAND[h]}投`]), bat ? state.bats : state.throws, edit(v => { state[bat ? 'bats' : 'throws'] = v; }));
    const handBox = el('div', 'field'); handBox.append(el('div', 'hand-t', bat ? '打擊方向' : '投球手'), handRow);
    const fieldBox = el('div', 'field-pos'), dia = el('div', 'field-dia'); fieldBox.setAttribute('role', 'group'); fieldBox.setAttribute('aria-label', '守備位置'); dia.setAttribute('aria-hidden', 'true');
    const cur = () => bat ? state.pos : 'P';
    const setPos = () => { for (const b of fieldBox.children) if (b.dataset && b.dataset.v) b.setAttribute('aria-pressed', String(b.dataset.v === cur())); };
    const pickBat = v => { if (state.kind !== 'bat') { switchTo('bat'); state.pos = v; buildFields(); refresh(); look(); return; } state.pos = v; setPos(); refresh(); look(); };
    const pickPit = () => { if (state.kind === 'pit') return; switchTo('pit'); buildFields(); refresh(); look(); };
    fieldBox.appendChild(dia);
    const spot = (v, label, cls, fn) => { const b = el('button', 'chip fp ' + cls, label); b.type = 'button'; b.dataset.v = v; b.onclick = fn; fieldBox.appendChild(b); };
    for (const v of FIELD_ORDER) if (CREATE.positions.includes(v)) spot(v, POS[v], 'fp-' + v.toLowerCase(), () => pickBat(v));
    spot('P', '投手', 'fp-p', pickPit);
    if (CREATE.positions.includes('DH')) spot('DH', POS.DH, 'fp-dh', () => pickBat('DH'));
    setPos(); fields.append(fieldBox);
    if (!bat) fields.append(chipRow('投手角色', Object.entries(ROLE).filter(([v]) => CREATE.roles.includes(v)), state.role, edit(v => { state.role = v; refresh(); })));
    side.replaceChildren(handBox, info);
    const pb = padBlock(); { const p0 = padOfBody(state.body, state.ht); bodyState.w = p0.w; bodyState.h = p0.h; }
    more.append(pb,
      /* #441: 外觀 chips, only the look numbers the preview and the game draw (ui/preview-spec.js LOOK_CHIPS); look.skin stays 0 (draws nothing off max) */
      ...Object.entries(LOOK_CHIPS).map(([k, labels]) => chipGroup(LOOK_LEGEND[k], labels.map((l, i) => [i, l]), state.look[k], edit(v => { state.look = { ...state.look, [k]: Number(v) }; }))), abil);
    pb.padSet(bodyState.w, bodyState.h, true);
  }
  buildFields();
  make.onclick = async () => {
    make.disabled = true; msg.textContent = '建立中…'; msg.classList.remove('err');
    const r = await api('/api/player', { method: 'POST', key, body: { ...choice(), place } });
    if (r.body && r.body.ok) { showMine(r.body.player); return; }
    msg.classList.add('err'); msg.textContent = isClosed(r) ? '還沒開放。' : (WHY[r.body.why] || '建立失敗，等一下再試。');
    if (r.body && r.body.why === 'already') { const m = await api('/api/player', { key }); if (m.body && m.body.player) showMine(m.body.player); }
    else if (r.body && r.body.why === 'name') { go(0); if (!typed.value.trim()) drawName(draw.n + 1); else refresh(); }   /* a rejected field jumps to the step that holds it */
    else { if (r.body && r.body.why === 'invalid') go(1); refresh(); }
  };
  /* #1449 F10: one line under the chips says what happens tomorrow in the chosen place (replaces the crossed-out icons) */
  const tomorrow = el('p', 'place-tomorrow'); tomorrow.setAttribute('role', 'status'); tomorrow.textContent = PLACE_TOMORROW[place];
  const placeRow = chipGroup('一建立就去哪裡', PLACES.map(p => [p, placeLabel(p)]), place, v => { place = v; tomorrow.textContent = PLACE_TOMORROW[v]; }, 'place');
  placeRow.appendChild(tomorrow);
  /* #1137 part 1: five steps, one visible at a time. The panels stay in the DOM, so values survive moving between steps and a failed submit. */
  const panels = [nameField, el('div', 'pos-wrap'), more, el('div')]; panels[1].append(card, side); panels[3].append(placeRow, blockBox, make, msg, (() => { const d = el('details', 'fine info'), a = el('a', null, '詳細'); a.href = PRIVACY_HREF; a.target = '_blank'; a.rel = 'noopener'; d.append(el('summary', null, `ⓘ ${KEY_SHORT}`), el('p', 'left', KEY_WARN), el('p', 'left', PRIVACY_NOTE), a); return d; })());   /* #1296: one short label; the long notes open on tap */
  const pills = el('ol', 'wiz-pills'), kick = el('div', 'wiz-kick'), head = el('h2'), nav = el('div', 'wiz-nav'), back = el('button', 'btn ghost'), next = el('button', 'btn');
  back.type = next.type = 'button'; back.onclick = () => go(step - 1); next.onclick = () => go(step + 1);
  const pillBtns = STEP_NAME.map((n, i) => { const li = el('li'), b = el('button', null, `${i + 1} ${n}`); b.type = 'button'; b.onclick = () => go(i); li.appendChild(b); pills.appendChild(li); return b; });
  let step = 0;
  const setHead = () => { head.textContent = step === 1 && state.kind === 'pit' ? '角色' : STEP_HEAD[step]; };
  function go(n) {
    step = Math.max(0, Math.min(STEP_NAME.length - 1, n));
    panels.forEach((p, i) => { p.hidden = i !== step; p.classList.add('wiz-step'); });
    pillBtns.forEach((b, i) => { b.className = i < step ? 'done' : i === step ? 'cur' : 'later'; if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute && b.removeAttribute('aria-current'); });
    kick.textContent = '●'.repeat(step + 1) + '○'.repeat(STEP_NAME.length - step - 1); kick.setAttribute('aria-label', `${step + 1} / ${STEP_NAME.length}`); setHead();   /* #1296: dots, not a sentence */
    back.hidden = step === 0; next.hidden = step === STEP_NAME.length - 1;
    if (step) back.textContent = `← ${STEP_NAME[step - 1]}`; if (step < STEP_NAME.length - 1) next.textContent = `${STEP_NAME[step + 1]} →`;
  }
  nav.append(back, next); go(0);
  form.append(pills, kick, head, ...panels, nav); s.appendChild(form); s.hidden = false; refresh(); drawName(0); showClaim(key);
}

/* ---- account (#350): no button, no heading. A browser without a key makes one and signs up by itself, then shows the maker. ---- */
const KEY_SHORT = '只存這個瀏覽器';
const KEY_WARN = '不用註冊。你的球員只記在這個裝置的這個瀏覽器，換裝置或清除資料就找不回來。';
/* #1152: the page footer note moved here, under 「建立球員」 */
const PRIVACY_NOTE = '不用 cookie、不追蹤你。為了防止灌帳號，建立時會把你的網路位址打亂成一串代碼記一天，不會跟你的球員連在一起。';
const PRIVACY_HREF = 'https://github.com/sunososobro-hub/cloudball#privacy';
async function register(key0) {
  const key = key0 || newKey();
  if (!store.set(key)) { say('這個瀏覽器不讓我們存資料（無痕視窗？），暫時不能建立帳號。', true); return; }
  const r = await api('/api/agent', { method: 'POST', key });
  if (r.body && r.body.ok) { say(''); buildMaker(key, defaults('bat')); return; }
  say(isClosed(r) ? '還沒開放。' : (WHY[r.body.why] || '註冊失敗，等一下再試。'), true);
}

async function start() {
  const key = store.get();
  if (!key) { await register(null); return; }
  const me = await api('/api/player', { key });
  if (me.body && me.body.ok) { say(''); if (me.body.player) showMine(me.body.player); else buildMaker(key, defaults('bat')); }
  else if (me.body && me.body.why === 'unknown') await register(key);
  else say(isClosed(me) ? '還沒開放。' : '讀不到你的球員，等一下再試。', !isClosed(me));
}
start();
