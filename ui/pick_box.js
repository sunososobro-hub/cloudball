/* 預測 pick box (#1207 part 1, #1200 T5; menu decided in #1210). Display only (rule 10): a pick never reaches the engine; the payout
 * always uses the nightly recompute's own table (#1208). Player wording: 「預測」, never 「下注」 (#1173).
 *
 *   PICK_ABILITY              menu id (or its first dash part) -> the ability a hit trains (#1210: 有安打 con, 壘打數 / 全壘打 pow,
 *                             三振 stuff, 失分 ctrl); team picks (勝 / 敗 / 總分) train none
 *   LEAD_ROLES                roles whose holder sees the team picks first (#1207 owner 2026-12-02 07:17: their lineup is tested)
 *   pickChoices(odds, who)    the choices of one game: league/predict.js menu(odds, who.slot, who.isSP), each
 *                             { id, label, p, pay, mult: '×2.00', ability, abilityText, lines: [one line per role he holds] }.
 *                             who = { slot: 1..9 | null, isSP, roles: [role names] }. Team picks first for LEAD_ROLES holders,
 *                             his own player's picks first for everyone else. Pure: no DOM.
 *   pickBox(doc, choices, onPick)   a div.pick: title, one line on what counts, one button per choice (aria-pressed on the
 *                             chosen one), onPick(choice) on a click. No choice -> one plain line, no buttons.
 * The multiplier is oddsOf(pay) (2.00 at p 0.5); 「大覺醒機率 ×k」 is the hit's chance over the base per-game chance (k = 1 / p). */
import { menu, oddsOf, payouts, JK_PER_GAME, PRED_GAMES } from '../league/predict.js';
import { ABILITY_LABEL } from './site/shared.js';

export const PICK_ABILITY = Object.freeze({ hit: 'con', 'no-hit': 'con', tb2: 'pow', hr: 'pow', k: 'stuff', ra: 'ctrl' });
export const LEAD_ROLES = Object.freeze(['領隊', '總教練']);
const TEAM_IDS = /^(win|lose|runs-)/;

const fix = (x, d) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d);
export const abilityOf = id => PICK_ABILITY[id] || PICK_ABILITY[String(id).split('-')[0]] || null;

function lines(c, roles) {
  const pay = payouts(roles, c.p), out = [`你的球員：大覺醒機率 ×${fix(pay.own / JK_PER_GAME, 1)}`];
  if (pay.teamJk > 0) out.push(`全隊球團覺醒：隊友大覺醒機率 ×${fix(pay.teamJk / JK_PER_GAME, 2)}`);
  if (pay.teamSmall > 0 || pay.pop > 0) out.push(`全隊小覺醒・球團人氣：隊友小覺醒 ${fix(pay.teamSmall * 100, 2)}%・人氣 +${pay.pop}`);
  return out;
}

export function pickChoices(odds, who = {}) {
  const roles = who.roles || [];
  const all = menu(odds, Number.isInteger(who.slot) ? who.slot : null, !!who.isSP).map(c => {
    const ability = abilityOf(c.id);
    return { ...c, mult: `×${fix(oddsOf(c.pay), 2)}`, ability, abilityText: ability ? `練${ABILITY_LABEL[ability]}` : '', lines: lines(c, roles) };
  });
  const team = all.filter(c => TEAM_IDS.test(c.id)), own = all.filter(c => !TEAM_IDS.test(c.id));
  return roles.some(r => LEAD_ROLES.includes(r)) ? [...team, ...own] : [...own, ...team];
}

export function pickBox(doc, choices, onPick) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const box = el('div', 'pick');
  box.append(el('h4', null, '預測'));
  if (!choices || !choices.length) { box.append(el('p', 'left', '這場沒有可以預測的項目，直接開始也可以。')); return box; }
  box.append(el('p', 'left', `選一個預測，猜中加成長。每天前 ${PRED_GAMES} 場算數，之後的好玩而已。`), el('p', 'left', '預測場用昨晚鎖定的陣容。'));
  const buttons = choices.map(c => {
    const b = el('button', 'btn pick-choice'); b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.append(el('span', 'pick-label', c.label), el('span', 'pick-mult', c.mult));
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
