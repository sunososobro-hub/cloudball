/* 友誼賽 choice chips + bars (#1299 part b2, design: Opus advisor comment of 2026-12-03 11:03). Icons and a few characters (#1296).
 * Display and decision input only (rule 10): a choice reaches the engine only through league/friendly_choice.js applyChoice
 * (batting order + his 經紀人 preset); the bars word the odds table of the chosen game, they never change it.
 *
 *   choiceRows(who)              the chip rows he may set: a batter gets 打序 (BANDS) + 打法 (PRESETS.bat), the starter 登板 (先發 / 後援)
 *                                + 投法 (PRESETS.pit), anyone else nothing. who = ui/friendly_pick.js whoOf. Each row { key, title, opts: [{ v, text }] }.
 *   selected(who, choice, key)   the chip value shown pressed: band = the chosen band or his own seat's band, ap = the preset.
 *   choiceBars(odds, who, choice)  [{ key, ico, label, p }]: 勝率 (team.win) and his own line: a batter's 安打 in the slot he plays
 *                                (playSlot), the starter's 5K+ (sp.kOver['4.5']). Missing numbers are left out.
 *   choiceBox(doc, who, choice, onChange)  a div.choice with one chip row per choiceRows (aria-pressed); a click calls
 *                                onChange(newChoice) with a cleanChoice'd { band, ap }. Nothing to choose -> null.
 *   barsRow(doc, bars)           a p.choice-bars: icon, label, <progress> and a whole percent per bar. */
import { BANDS, BAND_LABELS, PRESETS, PRESET_LABELS, ROLE_LABELS, bandOf, cleanChoice, playSlot, startsGame, DEFAULT_CHOICE } from '../league/friendly_choice.js';

export const BAR_ICONS = Object.freeze({ win: '🏆', hit: '🏏', k: '🔥' });
const K_BAR_LINE = '4.5';
const kindOf = who => (who && who.isSP ? 'pit' : who && Number.isInteger(who.slot) && who.slot >= 1 && who.slot <= 9 ? 'bat' : null);

export function choiceRows(who) {
  const kind = kindOf(who);
  if (!kind) return [];
  const ap = { key: 'ap', title: kind === 'bat' ? '打法' : '投法', opts: Object.keys(PRESETS[kind]).map(v => ({ v, text: PRESET_LABELS[v] })) };
  return kind === 'bat' ? [{ key: 'band', title: '打序', opts: Object.keys(BANDS).map(v => ({ v, text: BAND_LABELS[v] })) }, ap]
    : [{ key: 'band', title: '登板', opts: Object.keys(ROLE_LABELS).map(v => ({ v, text: ROLE_LABELS[v] })) }, ap];
}

export function selected(who, choice, key) {
  const c = cleanChoice(choice || DEFAULT_CHOICE, who) || DEFAULT_CHOICE;
  return key === 'band' ? (c.band || (who && who.isSP ? 'start' : bandOf(who && who.slot))) : c.ap;
}

const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);

export function choiceBars(odds, who, choice) {
  if (!odds) return [];
  const out = [], win = num(odds.team && odds.team.win);
  if (win !== null) out.push({ key: 'win', ico: BAR_ICONS.win, label: '勝率', p: win });
  const kind = kindOf(who);
  if (kind === 'bat') {
    const s = playSlot(who, choice), b = Array.isArray(odds.bat) ? odds.bat[s - 1] : null, h = num(b && b.hit);
    if (h !== null) out.push({ key: 'hit', ico: BAR_ICONS.hit, label: '安打', p: h });
  } else if (kind === 'pit' && startsGame(who, choice)) {   /* 後援: the 5K+ line is the new starter's, not his */
    const k = num(odds.sp && odds.sp.kOver && odds.sp.kOver[K_BAR_LINE]);
    if (k !== null) out.push({ key: 'k', ico: BAR_ICONS.k, label: '5K+', p: k });
  }
  return out;
}

const mk = doc => (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function choiceBox(doc, who, choice, onChange) {
  const rows = choiceRows(who);
  if (!rows.length) return null;
  const el = mk(doc), box = el('div', 'choice');
  let cur = cleanChoice(choice || DEFAULT_CHOICE, who) || { ...DEFAULT_CHOICE };
  for (const r of rows) {
    const row = el('div', 'chips choice-row'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', r.title);
    row.append(el('span', 'choice-title', r.title));
    const chips = r.opts.map(o => {
      const b = el('button', 'chip', o.text); b.type = 'button'; b.setAttribute('data-v', o.v);
      b.setAttribute('aria-pressed', String(selected(who, cur, r.key) === o.v));
      b.onclick = () => {
        const next = cleanChoice({ ...cur, [r.key]: o.v }, who);
        if (!next) return;
        cur = next;
        chips.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        if (onChange) onChange({ ...cur });
      };
      return b;
    });
    row.append(...chips); box.append(row);
  }
  return box;
}

export function barsRow(doc, bars) {
  const el = mk(doc), row = el('p', 'left choice-bars');
  for (const b of bars || []) {
    const pct = Math.round(100 * b.p), s = el('span', 'choice-bar');
    s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${b.label} ${pct}%`); s.setAttribute('data-key', b.key);
    const bar = el('progress'); bar.max = 100; bar.value = pct; bar.setAttribute('aria-hidden', 'true');
    s.append(el('span', 'ico', b.ico), el('span', null, b.label), bar, el('b', null, `${pct}%`));
    row.append(s);
  }
  return row;
}
