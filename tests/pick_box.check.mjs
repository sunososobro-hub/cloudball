/* ui/pick_box.js (#1207 part 1): the 預測 choices built from an odds table, and the box's buttons on a fake DOM.
 * Fails when: a choice the menu offers is missing or has a wrong growth gain or risk step; any 「×」 multiplier is on the card (#1299);
 * the risk steps do not split PRED_P_MIN..PRED_P_MAX or do not all carry the same 大覺醒 odds per game; a batter / pitcher pick names the wrong ability;
 * the order ignores the role (team picks first for 領隊 / 總教練, own picks first otherwise); role lines are missing or shown
 * to someone without the role; a click does not mark exactly one choice or does not call onPick; 「下注」 shows up. */
import { pickChoices, pickBox, abilityOf, riskOf, RISK, SAME_ODDS_NOTE, LEAD_LINE } from '../ui/pick_box.js';
import { menu, oddsOf, jackChance, JK_PER_GAME, PRED_P_MIN, PRED_P_MAX } from '../league/predict.js';

let bad = 0;
const fail = m => { bad++; console.error('pick_box.check FAIL: ' + m); };

const odds = {
  team: { win: 0.5, runsOver: { '7.5': 0.62, '8.5': 0.5, '9.5': 0.38 } },
  bat: Array.from({ length: 9 }, (_, i) => ({ hit: 0.6, tb2: 0.3, hr: i === 3 ? 0.21 : 0.1 })),
  sp: { kOver: { '4.5': 0.55, '5.5': 0.4 }, raMax: { '2': 0.45, '3': 0.6 } },
};

/* 1. a member batting 4th: every menu pick is offered, with oddsOf(pay) as the growth gain and riskOf(p) as the dial */
const m4 = menu(odds, 4, false), c4 = pickChoices(odds, { slot: 4, roles: [] });
if (c4.length !== m4.length) fail(`slot 4: ${c4.length} choices, menu has ${m4.length}`);
for (const m of m4) {
  const c = c4.find(x => x.id === m.id);
  if (!c) { fail(`missing ${m.id}`); continue; }
  const want = `+${(Math.round(oddsOf(m.pay) * 10) / 10).toFixed(1)}`;
  if (c.gain !== want) fail(`${m.id} shows ${c.gain}, want ${want}`);
  if (c.risk !== riskOf(m.p)) fail(`${m.id} risk ${c.risk}, want ${riskOf(m.p)}`);
}
const win = c4.find(c => c.id === 'win');
if (!win || win.gain !== '+2.0' || win.risk !== 'medium') fail(`win at p 0.5 must show +2.0 / medium, got ${win && win.gain} / ${win && win.risk}`);

/* 1b. the risk dial (#1299 part a): equal thirds of the offered range, often-small at high p, rare-big at low p, and every
 * step has the same expected 大覺醒 chance per game (so showing a 大覺醒 multiplier would mislead) */
if (riskOf(PRED_P_MAX) !== 'small' || riskOf(PRED_P_MIN) !== 'big' || riskOf((PRED_P_MIN + PRED_P_MAX) / 2) !== 'medium') fail('risk ends / middle');
const third = (PRED_P_MAX - PRED_P_MIN) / 3;
if (Math.abs(RISK.medium.min - (PRED_P_MIN + third)) > 1e-12 || Math.abs(RISK.small.min - (PRED_P_MIN + 2 * third)) > 1e-12) fail('risk steps are not equal thirds');
if (!(RISK.small.dots < RISK.medium.dots && RISK.medium.dots < RISK.big.dots)) fail('dial dots must grow with risk');
for (let p = PRED_P_MIN; p <= PRED_P_MAX + 1e-9; p += 0.05) if (Math.abs(p * jackChance(p) - JK_PER_GAME) > 1e-12) fail(`p ${p.toFixed(2)}: 大覺醒 per game differs`);

/* 2. abilities (#1210) */
const want = { hit: 'con', 'no-hit': 'con', tb2: 'pow', hr: 'pow', 'k-over-4.5': 'stuff', 'ra-max-2': 'ctrl', win: null, lose: null, 'runs-over-8.5': null };
for (const [id, a] of Object.entries(want)) if (abilityOf(id) !== a) fail(`${id} trains ${abilityOf(id)}, want ${a}`);
const hr = c4.find(c => c.id === 'hr');
if (!hr || hr.abilityText !== '練長打') fail(`hr ability text ${hr && hr.abilityText}`);
if (win && win.abilityText !== '') fail('a team pick must not name an ability');

/* 3. order: own picks first for a plain member, team picks first for 領隊 / 總教練 */
if (c4[0].id !== 'hit') fail(`member: first choice ${c4[0].id}, want his own hit`);
const lead = pickChoices(odds, { slot: 4, roles: ['領隊'] });
if (lead[0].id !== 'win') fail(`領隊: first choice ${lead[0].id}, want win`);
const coach = pickChoices(odds, { isSP: true, roles: ['總教練'] });
if (coach[0].id !== 'win') fail(`總教練: first choice ${coach[0].id}, want win`);
if (!coach.some(c => c.id.startsWith('k-over-'))) fail('a starting pitcher must get strikeout picks');

/* 4. role tags: a plain member gets none (the ⓘ note covers his own odds); only role holders see team tags */
if (!c4.every(c => c.lines.length === 0)) fail('member: no role tag');
const cw = coach.find(c => c.id === 'win');
if (!cw.lines.some(t => t.startsWith('＋全隊球團覺醒'))) fail('總教練 must see the 全隊球團覺醒 tag');
if (cw.lines.some(t => t.startsWith('＋全隊小覺醒'))) fail('總教練 alone must not see the 領隊 tag');
const lw = lead.find(c => c.id === 'win');
if (!lw.lines.some(t => /^＋全隊小覺醒・人氣 \+\d+$/.test(t))) fail('領隊 must see the 全隊小覺醒・人氣 tag');

/* 5. not in the lineup: only team picks */
const out = pickChoices(odds, { slot: null, roles: [] });
if (!out.length || out.some(c => c.ability)) fail('not in the lineup: team picks only');

/* 6. the box on a fake DOM */
class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.textContent = ''; this.className = ''; }
  append(...k) { this.children.push(...k); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
}
const doc = { createElement: t => new Node(t) };
const text = n => (n.textContent || '') + n.children.map(text).join('');
let picked = null;
const box = pickBox(doc, c4, c => { picked = c; });
const btns = box.children.filter(n => n.tag === 'button');
if (btns.length !== c4.length) fail(`${btns.length} buttons for ${c4.length} choices`);
btns[2].onclick();
if (!picked || picked.id !== c4[2].id) fail('a click must hand its choice to onPick');
if (btns.filter(b => b.getAttribute('aria-pressed') === 'true').length !== 1 || btns[2].getAttribute('aria-pressed') !== 'true') fail('exactly the clicked choice is pressed');
btns[0].onclick();
if (btns[2].getAttribute('aria-pressed') !== 'false' || btns[0].getAttribute('aria-pressed') !== 'true') fail('a second click moves the pick');
const all = text(box);
if (!all.includes('預測') || all.includes('下注')) fail('wording: 預測, never 下注');
if (!all.includes('預測場用昨晚鎖定的陣容')) fail('the box must say predicted games use the nightly locked lineup (#1207)');
if (!all.includes(SAME_ODDS_NOTE)) fail('the box must carry the same-odds ⓘ note (#1299)');
for (const set of [c4, lead, coach]) {
  const t = text(pickBox(doc, set, null));
  if (t.includes('×') || /大覺醒機率/.test(t)) fail(`no 「×」 multiplier or 大覺醒機率 on the card (#1299): ${t.slice(0, 80)}`);
}
const dials = btns.map(b => b.children.find(n => n.className === 'pick-risk'));
if (dials.some((d, i) => !d || d.getAttribute('data-risk') !== c4[i].risk || [...d.textContent].filter(x => x === '●').length !== RISK[c4[i].risk].dots)) fail('each button carries its risk dial');
/* 7. #1303 part 5b: a playerless 領隊's box: team picks only (even when handed own picks), no 「成長 +x」 (he has no player), the team line */
{
  const lb = pickBox(doc, c4, null, { lead: true }), lbtn = lb.children.filter(n => n.tag === 'button'), t = text(lb);
  const teamN = c4.filter(c => /^(win|lose|runs-)/.test(c.id)).length;
  if (!teamN || lbtn.length !== teamN) fail(`領隊 box: ${lbtn.length} buttons, want the ${teamN} team picks`);
  if (lbtn.some(b => /練|有安打|全壘打|壘打數/.test(text(b)))) fail('領隊 box offers a player pick');
  if (t.includes('成長 +') || !t.includes(LEAD_LINE) || t.includes('猜中加成長')) fail('領隊 box wording: ' + t.slice(0, 120));
  if (t.includes('×') || t.includes('下注')) fail('領隊 box: no 「×」, never 下注');
  if (!text(pickBox(doc, c4, null)).includes('成長 +')) fail('a player box must still show 成長 +x');
}
const empty = pickBox(doc, [], null);
if (empty.children.some(n => n.tag === 'button')) fail('no choice -> no button');

if (bad) process.exit(1);
console.log(`pick_box.check: ok (${c4.length} choices for slot 4, ${coach.length} for a starting 總教練)`);
