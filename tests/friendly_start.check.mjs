/* ui/friendly_start.js (#1634 part 1): the 友誼賽 「▶ 開始」 gate, run on a small fake DOM.
 * Fails when: the button can start a game while the odds table is computed; a failed table blocks the game; a counted game with choices and no pick
 * starts without asking, or asks twice; a picked game, a game past the daily cap or a table with no choice is asked; 「不預測，直接開始」 does not
 * start; the ask box stays after a pick or a new table; the no-pick number is not what league/predict.js pays an unpredicted game.
 * Usage: node tests/friendly_start.check.mjs */
import { startGate, startControl, noPickText, NO_PICK_GAIN, ODDS_WAIT, ODDS_READY, ODDS_FAILED, ASK_PICK, ASK_PLAY } from '../ui/friendly_start.js';
import { dayShare, oddsOf, pay, PRED_FLOOR, PRED_GAMES, PRED_POOL } from '../league/predict.js';

const problems = [], bad = m => problems.push(m);
const node = tag => { const n = { tag, className: '', textContent: '', kids: [], parent: null, attrs: {}, title: '', disabled: false,
  setAttribute(k, v) { n.attrs[k] = String(v); }, removeAttribute(k) { delete n.attrs[k]; },
  append(...xs) { for (const x of xs) { x.parent = n; n.kids.push(x); } },
  before(x) { const i = n.parent.kids.indexOf(n); x.parent = n.parent; n.parent.kids.splice(i, 0, x); },
  remove() { if (n.parent) { n.parent.kids.splice(n.parent.kids.indexOf(n), 1); n.parent = null; } } }; return n; };
const doc = { createElement: node };
const setup = (o = {}) => { const box = node('div'), go = node('button'); box.append(go); let starts = 0, focus = 0;
  const ctl = startControl(doc, go, { counts: () => o.counts !== false, lead: !!o.lead, onStart: () => { starts++; }, focusPick: () => { focus++; } });
  const ask = () => box.kids.find(k => k.className === 'pick-ask') || null, btn = t => ask().kids.find(k => k.tag === 'button' && k.textContent === t);
  return { box, go, ctl, ask, btn, starts: () => starts, focus: () => focus }; };

/* the pure gate */
if (!startGate({ odds: ODDS_WAIT, choices: 4, picked: true }).disabled) bad('gate: a table still computed must disable the start');
if (startGate({ odds: ODDS_FAILED }).disabled || startGate({ odds: ODDS_FAILED, choices: 3 }).ask) bad('gate: a failed table must neither block nor ask');
if (!startGate({ odds: ODDS_READY, choices: 3 }).ask) bad('gate: ready + choices + no pick must ask');
for (const [why, s] of [['picked', { picked: true }], ['asked', { asked: true }], ['no choice', { choices: 0 }], ['not counted', { counts: false }]])
  if (startGate({ odds: ODDS_READY, choices: 3, ...s }).ask) bad(`gate: ${why} must not ask`);

/* no table asked (no matchup): the button starts at once, as before */
{ const t = setup(); if (t.go.disabled) bad('no table: the button must be live'); t.go.onclick(); if (t.starts() !== 1) bad('no table: one click = one start'); }

/* odds running: no start; ready with no pick: asked once, 「選一個預測」 goes to the cards, the second click starts */
{ const t = setup(); t.ctl.wait();
  if (!t.go.disabled || t.go.attrs['aria-busy'] !== 'true' || !t.go.title) bad('waiting: the button must be disabled, busy and say why');
  t.go.onclick(); if (t.starts() !== 0 || t.ask()) bad('waiting: a click must do nothing');
  t.ctl.ready(4); if (t.go.disabled || 'aria-busy' in t.go.attrs) bad('ready: the button must be live');
  t.go.onclick(); if (t.starts() !== 0) bad('no pick: the first click must ask, not start');
  if (!t.ask()) bad('no pick: the ask box must sit in the box'); else {
    if (t.box.kids.indexOf(t.ask()) !== t.box.kids.indexOf(t.go) - 1) bad('the ask box must sit right before the start button');
    if (!t.ask().kids[0].textContent.includes(NO_PICK_GAIN)) bad('the ask box must show what a game without a pick grants');
    if (!t.btn(ASK_PICK) || !t.btn(ASK_PLAY)) bad('the ask box needs both buttons'); else { t.btn(ASK_PICK).onclick(); if (t.ask() || t.focus() !== 1 || t.starts() !== 0) bad('選一個預測: closes the box, focuses the cards, does not start'); } }
  t.go.onclick(); if (t.starts() !== 1 || t.ask()) bad('asked once: the next click starts'); }

/* 「不預測，直接開始」 starts; a pick or a new table closes the box; a picked game is not asked */
{ const t = setup(); t.ctl.wait(); t.ctl.ready(2); t.go.onclick(); t.btn(ASK_PLAY).onclick(); if (t.starts() !== 1 || t.ask()) bad('不預測，直接開始 must start and close the box'); }
{ const t = setup(); t.ctl.wait(); t.ctl.ready(2); t.go.onclick(); t.ctl.pick(); if (t.ask()) bad('a pick must close the ask box'); t.go.onclick(); if (t.starts() !== 1) bad('picked: the click starts'); }
{ const t = setup(); t.ctl.wait(); t.ctl.ready(2); t.ctl.pick(); t.go.onclick(); if (t.starts() !== 1 || t.ask()) bad('picked before the click: no ask'); }
{ const t = setup(); t.ctl.wait(); t.ctl.ready(2); t.go.onclick(); t.ctl.wait(); if (t.ask() || !t.go.disabled) bad('a new table (chip change) closes the box and waits again'); }
{ const t = setup(); t.ctl.wait(); t.ctl.failed(); t.go.onclick(); if (t.starts() !== 1) bad('a failed table must still start'); }
{ const t = setup(); t.ctl.wait(); t.ctl.ready(0); t.go.onclick(); if (t.starts() !== 1) bad('a table with no choice must start'); }
{ const t = setup({ counts: false }); t.ctl.wait(); t.ctl.ready(3); t.go.onclick(); if (t.starts() !== 1) bad('a game that does not count (past the cap, mirror) must start without asking'); }
{ const t = setup({ lead: true }); t.ctl.wait(); t.ctl.ready(3); t.go.onclick(); if (!t.ask() || t.ask().kids[0].textContent.includes('成長固定')) bad('領隊: asked, with no growth number'); }

/* the number: an unpredicted counted game pays one average game's share over the floor, in the cards' unit (a p 0.5 hit shows +2.0) */
const unit = PRED_POOL / PRED_GAMES, noPick = dayShare([null]) - PRED_FLOOR / PRED_GAMES;
if (Math.abs(noPick - unit) > 1e-9) bad(`an unpredicted game pays ${noPick} over the floor, want ${unit}`);
if (NO_PICK_GAIN !== `+${oddsOf(noPick).toFixed(1)}` || NO_PICK_GAIN !== '+1.0') bad(`NO_PICK_GAIN ${NO_PICK_GAIN}`);
if (!(oddsOf(pay(0.5)) > oddsOf(noPick))) bad('a p 0.5 hit must show more than no pick');
if (!noPickText().includes(NO_PICK_GAIN) || noPickText({ lead: true }).includes('+')) bad('noPickText');

if (problems.length) { for (const p of problems) console.error('FAIL', p); process.exit(1); }
console.log('friendly_start: ok');
