/* 友誼賽 start gate (#1634 part 1). 「▶ 開始」 waits for the odds table, and a start with no 預測 picked asks once: pick one, or play without.
 * Display only (rule 10): nothing here reaches the engine or the payout; the pick is still locked by ui/guild.js creditPlay.
 *
 *   ODDS_WAIT / ODDS_READY / ODDS_FAILED   where the odds table of the shown game is (ui/odds_client.js oddsFor: running / painted / failed or never asked)
 *   NO_PICK_GAIN                '+1.0': what a counted game with no 預測 grants, in the unit of the pick cards (ui/pick_box.js gain = league/predict.js
 *                               oddsOf): an unpredicted game pays PRED_VOID, the floor share + exactly one average game's share of the pool, hit or not.
 *   startGate(s)                s = { odds, choices, picked, asked, counts } -> { disabled, ask }. disabled: the table is still computed. ask: the
 *                               table shows choices, none is picked, he was not asked yet and the game counts (a game past the daily cap or on
 *                               the mirror locks nothing, so there is nothing to warn about). A failed table never blocks: the game still starts.
 *   noPickText({ lead })        the line of the ask box: what the turn grants without a 預測 (a playerless 領隊: nothing is locked or counted).
 *   askBox(doc, a)              div.pick-ask: the line + two buttons, a = { text, onPick, onPlay }.
 *   startControl(doc, go, o)    wires the button: o = { counts(), lead, onStart(), focusPick() }. Returns { wait(), ready(choiceCount), failed(), pick() }
 *                               for the box that paints the table. Until wait() is called the button starts at once (no table = the old behaviour). */
import { oddsOf, PRED_VOID, PRED_FLOOR, PRED_GAMES } from '../league/predict.js';

export const ODDS_WAIT = 'wait', ODDS_READY = 'ready', ODDS_FAILED = 'failed';
export const NO_PICK_GAIN = `+${oddsOf(PRED_VOID - PRED_FLOOR / PRED_GAMES).toFixed(1)}`;
export const WAIT_TITLE = '賠率算完才能開始';
export const ASK_PICK = '選一個預測', ASK_PLAY = '不預測，直接開始';

export function startGate({ odds, choices = 0, picked = false, asked = false, counts = true } = {}) {
  if (odds === ODDS_WAIT) return { disabled: true, ask: false };
  return { disabled: false, ask: odds === ODDS_READY && choices > 0 && !picked && !asked && !!counts };
}

export const noPickText = ({ lead = false } = {}) => (lead
  ? '還沒選預測。不選的話這場不算數，全隊也沒有加成。'
  : `還沒選預測。不選也算一場：成長固定 ${NO_PICK_GAIN}，猜中的預測會更多。`);

export function askBox(doc, { text, onPick, onPlay }) {
  const el = (tag, cls, t) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (t != null) e.textContent = t; return e; };
  const box = el('div', 'pick-ask'), pick = el('button', 'btn', ASK_PICK), play = el('button', 'btn ghost', ASK_PLAY);
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', '還沒選預測');
  pick.type = 'button'; play.type = 'button';
  pick.onclick = () => onPick(); play.onclick = () => onPlay();
  box.append(el('p', 'left', text), pick, play);
  return box;
}

export function startControl(doc, go, { counts = () => true, lead = false, onStart, focusPick } = {}) {
  const st = { odds: ODDS_FAILED, choices: 0, picked: false, asked: false };
  let ask = null;
  const gate = () => startGate({ ...st, counts: counts() });
  const closeAsk = () => { if (ask) { ask.remove(); ask = null; } };
  const sync = () => {
    const d = gate().disabled;
    go.disabled = d;
    if (d) { go.setAttribute('aria-busy', 'true'); go.title = WAIT_TITLE; } else { go.removeAttribute('aria-busy'); go.title = ''; }
  };
  go.onclick = () => {
    const g = gate();
    if (g.disabled) return;
    if (g.ask) {
      st.asked = true;
      ask = askBox(doc, { text: noPickText({ lead }), onPick: () => { closeAsk(); if (focusPick) focusPick(); }, onPlay: () => { closeAsk(); onStart(); } });
      go.before(ask);
      return;
    }
    closeAsk(); onStart();
  };
  sync();
  return {
    wait() { st.odds = ODDS_WAIT; st.choices = 0; st.picked = false; closeAsk(); sync(); },
    ready(n) { st.odds = ODDS_READY; st.choices = Number.isInteger(n) && n > 0 ? n : 0; sync(); },
    failed() { st.odds = ODDS_FAILED; st.choices = 0; sync(); },
    pick() { st.picked = true; closeAsk(); },
  };
}
