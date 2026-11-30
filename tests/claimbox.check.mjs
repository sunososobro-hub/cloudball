/* Guard for the 認領 box (ui/claimbox.js, #627 part 3b). Runs the real module against a small fake DOM and a fake API.
 * Fails when
 *   - the list is not built from GET /api/player/claimable (one row per player, one 44 px-class 認領 button each, no 一軍 wording);
 *   - 認領 does not POST /api/player/claim with exactly {id};
 *   - a success does not hand the claimed row to onClaimed, or a refusal (taken / owned / first / retired) does not show its named reason and re-enable the buttons;
 *   - a closed server or an empty list leaves the box visible.
 * Usage: node tests/claimbox.check.mjs */
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);

class El {
  constructor(tag) { this.tag = tag; this.children = []; this.hidden = false; this.className = ''; this.attrs = {}; this._text = ''; this.disabled = false;
    this.classList = { toggle: (c, on) => { const s = new Set(this.className.split(' ').filter(Boolean)); (on ? s.add(c) : s.delete(c)); this.className = [...s].join(' '); } }; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this._text = String(v); this.children = []; }
  append(...n) { for (const c of n) this.children.push(c); }
  appendChild(c) { this.children.push(c); return c; }
  replaceChildren(...n) { this.children = []; this._text = ''; this.append(...n); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  all(test, out = []) { if (test(this)) out.push(this); for (const c of this.children) c.all?.(test, out); return out; }
  querySelectorAll(sel) { return this.all(e => e.tag === sel); }
}
globalThis.document = { createElement: t => new El(t) };
const { claimBox, claimMeta, claimWhy, CLAIM_WHY } = await import(pathToFileURL(path.join(ROOT, 'ui/claimbox.js')).href);

const rows = [
  { id: 'sys:b1', kind: 'bat', ovr: 61, player: { name: '甲', num: 7, pos: 'SS', hand: 'L', age: 22 } },
  { id: 'sys:p1', kind: 'pit', ovr: 55, player: { name: '乙', num: 31, role: 'SP', throws: 'R', age: 24 } },
  { id: 'owls-b3', kind: 'bat', ovr: 50, player: { name: '丙', num: 9, pos: 'CF', hand: 'R', age: 28, place: 'free' } },
];
const isClosed = r => !r.body || r.status === 0 || r.status === 404 || r.body.why === 'closed';
async function make({ list = { status: 200, body: { ok: true, players: rows } }, claim = { status: 200, body: { ok: true, claimed: 'sys:b1', player: rows[0] } } } = {}) {
  const calls = [], got = [];
  const api = async (p, o = {}) => { calls.push({ p, method: o.method || 'GET', body: o.body, key: o.key }); return p === '/api/player/claimable' ? list : claim; };
  const box = claimBox({ api, key: 'k'.repeat(8), isClosed, onClaimed: r => got.push(r) });
  await box.load();
  return { box, calls, got };
}

/* 1. the list: one row and one 認領 button per claimable player; the words are 二軍, never an offer of a 一軍 seat */
{
  const { box, calls } = await make();
  const btns = box.all(e => e.tag === 'button');
  if (box.hidden) bad('a non-empty list must show the box');
  if (calls[0].p !== '/api/player/claimable' || calls[0].method !== 'GET') bad('the list comes from GET /api/player/claimable');
  if (btns.length !== 3 || btns.some(b => b.textContent !== '認領' || b.type !== 'button')) bad(`expected 3 認領 buttons, saw ${btns.map(b => b.textContent)}`);
  const t = box.textContent;
  if (!t.includes('甲') || !t.includes('乙') || !t.includes('游擊手') || !t.includes('先發投手')) bad('rows carry name and position / role');
  if (!t.includes('一軍球員不能認領')) bad('the box says 一軍 players cannot be claimed');
  if (box.all(e => e.className === 'tag').length !== 1) bad('only the 自由市場 player carries the 自由市場 tag');
}
/* 2. 認領 posts exactly {id} with the key; success hands the claimed row over */
{
  const { box, calls, got } = await make();
  const b = box.all(e => e.tag === 'button')[0]; await b.onclick({ stopPropagation() {} });
  const post = calls.find(c => c.method === 'POST');
  if (!post || post.p !== '/api/player/claim' || JSON.stringify(post.body) !== '{"id":"sys:b1"}' || post.key !== 'kkkkkkkk') bad(`claim must POST {id} with the key, saw ${JSON.stringify(post)}`);
  if (got.length !== 1 || got[0].id !== 'sys:b1') bad('a successful claim hands the claimed row to onClaimed');
}
/* 3. each named refusal shows its reason and leaves the buttons usable */
for (const why of ['taken', 'owned', 'first', 'retired']) {
  const { box, got } = await make({ claim: { status: 409, body: { ok: false, why } } });
  const b = box.all(e => e.tag === 'button')[0]; await b.onclick({ stopPropagation() {} });
  const line = box.all(e => e.tag === 'p' && e.attrs.role === 'status')[0];
  if (got.length || line.hidden || line.textContent !== CLAIM_WHY[why]) bad(`refusal ${why}: expected 「${CLAIM_WHY[why]}」, saw 「${line.textContent}」`);
  if (box.all(e => e.tag === 'button').some(x => x.disabled)) bad(`refusal ${why}: buttons must be usable again`);
}
if (claimWhy({ why: 'nope' }) !== '認領失敗，等一下再試。' || claimWhy(null) !== '認領失敗，等一下再試。') bad('an unknown reason reads as a generic failure');
/* 4. closed server / empty list: the box stays hidden */
for (const [name, list] of [['closed', { status: 404, body: { ok: false, why: 'closed' } }], ['empty', { status: 200, body: { ok: true, players: [] } }], ['no answer', { status: 0, body: null }]]) {
  const { box } = await make({ list });
  if (!box.hidden) bad(`${name}: the box must stay hidden`);
}
/* 4b. #1093 part 3: each row shows 最多還剩 N 抽 = 30 - age (one roll a season at daily pace), 0 from age 30, never the potential */
{
  const { box } = await make();
  const left = box.all(e => e.tag === 'span' && e.className === 'rolls-left').map(e => e.textContent);
  if (JSON.stringify(left) !== JSON.stringify(['最多還剩 8 抽', '最多還剩 6 抽', '最多還剩 2 抽'])) bad(`rolls left for ages 22 / 24 / 28: saw ${JSON.stringify(left)}`);
  if (/pot|潛力/i.test(box.textContent)) bad('the claim list mentions the potential');
  const old = { id: 'sys:b9', kind: 'bat', ovr: 60, player: { name: '丁', num: 5, pos: 'C', hand: 'R', age: 31 } };
  const { box: b2 } = await make({ list: { status: 200, body: { ok: true, players: [old] } } });
  const l2 = b2.all(e => e.tag === 'span' && e.className === 'rolls-left').map(e => e.textContent);
  if (JSON.stringify(l2) !== JSON.stringify(['最多還剩 0 抽'])) bad(`a 31-year-old must show 最多還剩 0 抽, saw ${JSON.stringify(l2)}`);
}
/* 5. pure helpers */
if (claimMeta(rows[0]) !== '游擊手・左打' || claimMeta(rows[1]) !== '先發投手・右投') bad(`claimMeta: saw ${claimMeta(rows[0])} / ${claimMeta(rows[1])}`);
/* 5b. #627 part 7: only a 自由市場 row has a team picker (留在自由市場 + the 4 teams); a chosen team rides on the POST, none = exactly {id}; a full team shows its reason */
{
  const { box, calls } = await make({ claim: { status: 409, body: { ok: false, why: 'full' } } });
  const sels = box.all(e => e.tag === 'select');
  if (sels.length !== 1) bad(`exactly one team picker (the 自由市場 row), saw ${sels.length}`);
  const sel = sels[0], opts = sel.all(e => e.tag === 'option');
  if (opts.length !== 5 || opts[0].value !== '' || !opts[0].textContent.includes('自由市場')) bad('picker = 留在自由市場 + 4 teams');
  sel.value = opts[2].value;
  const btn = box.all(e => e.tag === 'button')[2]; await btn.onclick({ stopPropagation() {} });
  const post = calls.find(c => c.method === 'POST');
  if (!post || JSON.stringify(post.body) !== JSON.stringify({ id: 'owls-b3', team: opts[2].value })) bad(`team must ride on the POST, saw ${JSON.stringify(post && post.body)}`);
  const line = box.all(e => e.tag === 'p' && e.attrs.role === 'status')[0];
  if (line.textContent !== CLAIM_WHY.full) bad('a full team shows its reason');
}
/* 6. the page has the host section and the stylesheet gives the button a 44 px tap */
if (!/<section id="claim" hidden><\/section>/.test(readFileSync(path.join(ROOT, 'agent.html'), 'utf8'))) bad('agent.html needs <section id="claim" hidden>');
if (!/\.claim-team\{[^}]*min-height:44px/.test(readFileSync(path.join(ROOT, 'ui/agent.css'), 'utf8'))) bad('.claim-team must be at least 44 px tall');
if (!/\.claim-take\{[^}]*min-height:44px/.test(readFileSync(path.join(ROOT, 'ui/agent.css'), 'utf8'))) bad('.claim-take must be at least 44 px tall');

console.log(problems.length ? problems.map(p => 'FAIL ' + p).join('\n') : 'OK claim box (list, claim post, 4 named refusals, hidden when closed or empty, 44 px tap)');
process.exit(problems.length ? 1 : 0);
