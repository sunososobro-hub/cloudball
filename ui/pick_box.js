/* 預測 pick box (#1207 part 1, #1200 T5; menu decided in #1210). Display only (rule 10): a pick never reaches the engine; the payout
 * always uses the nightly recompute's own table (#1208). Player wording: 「預測」, never 「下注」 (#1173).
 *
 *   PICK_ABILITY              menu id (or its first dash part) -> the ability a hit trains (#1210: 有安打 con, 壘打數 / 全壘打 pow,
 *                             三振 stuff, 失分 ctrl); team picks (勝 / 敗 / 總分) train none
 *   LEAD_ROLES                roles whose holder sees the team picks first (#1207 owner 2026-12-02 07:17: their lineup is tested)
 *   RISK                      the 3-step risk dial (#1299 part a verdict): PRED_P_MIN..PRED_P_MAX in equal thirds; a high p is
 *                             'small' (often, small growth), a low p 'big' (rare, big growth). Every step has the same 大覺醒 odds
 *                             per game (p * jackChance(p) = JK_PER_GAME), so the card never prints a 大覺醒 multiplier.
 *   riskOf(p)                 'small' | 'medium' | 'big'
 *   pickChoices(odds, who)    the choices of one game: league/predict.js menu(odds, who.slot, who.isSP), each
 *                             { id, label, p, pay, gain: '+2.0', risk, ability, abilityText, lines: [one tag per team role he holds] }.
 *                             who = { slot: 1..9 | null, isSP, roles: [role names] }. Team picks first for LEAD_ROLES holders,
 *                             his own player's picks first for everyone else. Pure: no DOM.
 *   pickBox(doc, choices, onPick)   a div.pick: title, one line on what counts, an ⓘ note (same 大覺醒 odds per game), one button
 *                             per choice (risk dial, growth gain; aria-pressed on the chosen one), onPick(choice) on a click.
 *                             No choice -> one plain line, no buttons.
 *   pickBox(doc, choices, onPick, { lead: true })   #1303 part 5b: a playerless 領隊 (no growth of his own): team picks only, the line
 *                             says a hit pays the team (LEAD_LINE) and no 「成長 +x」 is printed; the role lines carry what it pays.
 * gain is oddsOf(pay) (2.0 at p 0.5): a hit's growth over an average game's share. No 「×」 anywhere on the card (#1299). */
import { menu, oddsOf, payouts, PRED_GAMES, PRED_P_MIN, PRED_P_MAX } from '../league/predict.js';
import { ABILITY_LABEL } from './site/shared.js';

export const PICK_ABILITY = Object.freeze({ hit: 'con', 'no-hit': 'con', tb2: 'pow', hr: 'pow', k: 'stuff', ra: 'ctrl' });
export const LEAD_ROLES = Object.freeze(['領隊', '總教練']);
const TEAM_IDS = /^(win|lose|runs-)/;
const RISK_STEP = (PRED_P_MAX - PRED_P_MIN) / 3;
export const RISK = Object.freeze({
  small: { min: PRED_P_MIN + 2 * RISK_STEP, dots: 1, title: '常中・小成長' },
  medium: { min: PRED_P_MIN + RISK_STEP, dots: 2, title: '一般' },
  big: { min: -Infinity, dots: 3, title: '難中・大成長' },
});
const RISK_DOTS = 3;
export const SAME_ODDS_NOTE = 'ⓘ 每個預測每場的大覺醒機會都一樣：常中的小、難中的大。';
export const LEAD_LINE = `只能猜球隊：猜中全隊加小覺醒・人氣。每天前 ${PRED_GAMES} 場算數。`;
export const riskOf = p => (p >= RISK.small.min - 1e-9 ? 'small' : p >= RISK.medium.min - 1e-9 ? 'medium' : 'big');

const fix = (x, d) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);
export const abilityOf = id => PICK_ABILITY[id] || PICK_ABILITY[String(id).split('-')[0]] || null;

function lines(c, roles) {
  const pay = payouts(roles, c.p), out = [];
  if (pay.teamJk > 0) out.push('＋全隊球團覺醒');
  if (pay.teamSmall > 0 || pay.pop > 0) out.push(`＋全隊小覺醒・人氣 +${pay.pop}`);
  return out;
}

export function pickChoices(odds, who = {}) {
  const roles = who.roles || [];
  const all = menu(odds, Number.isInteger(who.slot) ? who.slot : null, !!who.isSP).map(c => {
    const ability = abilityOf(c.id);
    return { ...c, gain: `+${fix(oddsOf(c.pay), 1)}`, risk: riskOf(c.p), ability, abilityText: ability ? `練${ABILITY_LABEL[ability]}` : '', lines: lines(c, roles) };
  });
  const team = all.filter(c => TEAM_IDS.test(c.id)), own = all.filter(c => !TEAM_IDS.test(c.id));
  return roles.some(r => LEAD_ROLES.includes(r)) ? [...team, ...own] : [...own, ...team];
}

export function pickBox(doc, choices, onPick, { lead = false } = {}) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = el('div', 'pick');
  box.append(el('h4', null, '預測'));
  if (lead) choices = (choices || []).filter(c => TEAM_IDS.test(c.id));
  if (!choices || !choices.length) { box.append(el('p', 'left', '這場沒有可以預測的項目，直接開始也可以。')); return box; }
  box.append(el('p', 'left', lead ? LEAD_LINE : `選一個預測，猜中加成長。每天前 ${PRED_GAMES} 場算數，之後的好玩而已。`), el('p', 'left', '預測場用昨晚鎖定的陣容。'), el('p', 'left pick-note', SAME_ODDS_NOTE));
  const buttons = choices.map(c => {
    const b = el('button', 'btn pick-choice'); b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    const dial = el('span', 'pick-risk', '●'.repeat(RISK[c.risk].dots) + '○'.repeat(RISK_DOTS - RISK[c.risk].dots));
    dial.setAttribute('data-risk', c.risk); dial.setAttribute('title', RISK[c.risk].title); dial.setAttribute('aria-label', RISK[c.risk].title);
    b.append(el('span', 'pick-label', c.label), ...(lead ? [] : [el('span', 'pick-gain', `成長 ${c.gain}`)]), dial);
    if (c.abilityText) b.append(el('span', 'pick-ability', c.abilityText));
    for (const t of c.lines) b.append(el('span', 'pick-line', t));
    b.onclick = () => {
      buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      if (onPick) onPick(c);
    };
    return b;
  });
  box.append(...buttons);
  return box;
}
