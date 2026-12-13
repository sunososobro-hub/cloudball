/* #1299 part b2: 友誼賽 choice chips + bars (ui/choice_box.js) and the odds client carrying the choice (ui/odds_client.js).
 * Fails when: a batter is not offered 打序 + 打法 or a starter not only 投法; someone outside the nine gets chips; the pressed chip is not
 * his own band / 平衡 at first; a click does not hand a valid { band, ap } to onChange or presses more than one chip per row; the 安打 bar
 * does not read the slot he plays in after a band move; the pitcher bar is not his 5K+; a bar is a sentence instead of icon + a few
 * characters; the odds worker is not given the 打法 agents or the cache key does not tell presets apart.
 * Usage: node tests/choice_box.check.mjs */
import { choiceRows, choiceBars, choiceBox, barsRow, selected } from '../ui/choice_box.js';
import { oddsFor, clearMemory } from '../ui/odds_client.js';
import { BANDS, PRESETS } from '../league/friendly_choice.js';

let bad = 0;
const fail = m => { bad++; console.error('choice_box.check FAIL: ' + m); };

class Node {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.textContent = ''; this.className = ''; }
  append(...k) { this.children.push(...k); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
}
const doc = { createElement: t => new Node(t) };
const all = (n, f, out = []) => { if (f(n)) out.push(n); (n.children || []).forEach(c => typeof c === 'object' && all(c, f, out)); return out; };

const bat7 = { slot: 7, isSP: false }, sp = { slot: null, isSP: true }, out = { slot: null, isSP: false };
/* 1. rows */
const keys = w => choiceRows(w).map(r => `${r.key}:${r.opts.map(o => o.v).join('/')}`).join(' ');
if (keys(bat7) !== `band:${Object.keys(BANDS).join('/')} ap:${Object.keys(PRESETS.bat).join('/')}`) fail(`batter rows: ${keys(bat7)}`);
if (keys(sp) !== `band:start/pen ap:${Object.keys(PRESETS.pit).join('/')}`) fail(`starter rows: ${keys(sp)}`);
if (selected(sp, null, 'band') !== 'start' || selected(sp, { band: 'pen' }, 'band') !== 'pen') fail('登板 pressed chip: 先發 first, 後援 when picked');
if (choiceRows(out).length || choiceBox(doc, out, null, () => {}) !== null) fail('a player out of the nine and not the starter has nothing to choose');
if (selected(bat7, null, 'band') !== 'low' || selected(bat7, null, 'ap') !== 'balanced') fail('first pressed chips = his own band and 平衡');

/* 2. chips on a fake DOM */
let got = null;
const box = choiceBox(doc, bat7, null, c => { got = c; });
const chips = all(box, n => n.tag === 'button');
if (chips.length !== 6) fail(`${chips.length} chips for a batter, want 6`);
const pressed = () => chips.filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.getAttribute('data-v')).join();
if (pressed() !== 'low,balanced') fail(`first pressed: ${pressed()}`);
chips.find(b => b.getAttribute('data-v') === 'top').onclick();
if (!got || got.band !== 'top' || got.ap !== 'balanced' || pressed() !== 'top,balanced') fail(`band click: ${JSON.stringify(got)} / ${pressed()}`);
chips.find(b => b.getAttribute('data-v') === 'patient').onclick();
if (!got || got.band !== 'top' || got.ap !== 'patient' || pressed() !== 'top,patient') fail(`preset click keeps the band: ${JSON.stringify(got)} / ${pressed()}`);
for (const c of chips) if ([...c.textContent].length > 4) fail(`chip must be a few characters: ${c.textContent}`);

/* 3. bars */
const odds = { team: { win: 0.42 }, bat: Array.from({ length: 9 }, (_, i) => ({ hit: 0.1 * (i + 1) })), sp: { kOver: { '4.5': 0.33 } } };
const b7 = choiceBars(odds, bat7, null), b1 = choiceBars(odds, bat7, { band: 'top', ap: 'balanced' });
if (b7.map(b => `${b.key}:${b.p}`).join() !== `win:0.42,hit:${odds.bat[6].hit}`) fail(`own slot bars: ${JSON.stringify(b7)}`);
if (b1[1].p !== odds.bat[0].hit) fail('after a band move the 安打 bar must read the slot he plays in (band first slot)');
const bp = choiceBars(odds, sp, { ap: 'control' });
if (bp.map(b => `${b.key}:${b.p}`).join() !== 'win:0.42,k:0.33') fail(`starter bars: ${JSON.stringify(bp)}`);
if (choiceBars(odds, sp, { band: 'pen', ap: 'control' }).map(b => b.key).join() !== 'win') fail('後援: the 5K+ bar is the new starter\'s, it must go');
{ let g2 = null; const pb = choiceBox(doc, sp, null, c => { g2 = c; }), pc = all(pb, n => n.tag === 'button');
  pc.find(b => b.getAttribute('data-v') === 'pen').onclick(); if (!g2 || g2.band !== 'pen') fail(`後援 click: ${JSON.stringify(g2)}`);
  pc.find(b => b.getAttribute('data-v') === 'start').onclick(); if (!g2 || g2.band !== null) fail(`先發 click: ${JSON.stringify(g2)}`); }
if (choiceBars(null, bat7, null).length || choiceBars({ team: {} }, out, null).length) fail('no numbers = no bars');
const row = barsRow(doc, b7), spans = all(row, n => n.className === 'choice-bar');
if (spans.length !== 2 || spans[0].getAttribute('aria-label') !== '勝率 42%' || !all(row, n => n.tag === 'progress').every(p => p.max === 100)) fail('bars row: icon + label + progress + percent');
for (const b of [...b7, ...bp]) if (!b.ico || [...b.label].length > 4) fail(`bar must be an icon + a few characters: ${JSON.stringify(b)}`);

/* 4. odds client: agents reach the worker, ap keys the cache */
clearMemory();
const sent = [];
const makeWorker = () => { const w = { terminate() {}, postMessage(msg) { sent.push(msg.m); setTimeout(() => w.onmessage({ data: { id: msg.id, type: 'done', odds: { team: { win: 0.5 } } } }), 0); } }; return w; };
const ros = [{ bat: [{ name: 'A' }], pit: [{ name: 'P' }] }, { bat: [{ name: 'B' }], pit: [{ name: 'Q' }] }];
const base = { rosters: ros, starters: [0, 0], date: '20261204', guildId: 'g1', oppId: 'team:0' };
const agents = { A: PRESETS.bat.patient };
await oddsFor({ ...base, agents, ap: 'patient' }, { makeWorker, storage: null });
await oddsFor({ ...base }, { makeWorker, storage: null });
await oddsFor({ ...base, agents, ap: 'patient' }, { makeWorker, storage: null });
if (sent.length !== 2) fail(`presets must have their own cached table (${sent.length} worker runs, want 2)`);
if (!sent[0] || JSON.stringify(sent[0].agents) !== JSON.stringify(agents)) fail('the 打法 agents must reach the odds worker');
if (sent[1] && 'agents' in sent[1]) fail('平衡 sends no agents (today\'s table)');

if (bad) process.exit(1);
console.log('choice_box.check OK');
