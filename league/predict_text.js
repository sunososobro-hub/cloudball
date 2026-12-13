/* Player-facing formula section of the public odds page (#1209, part of #1200; the page itself is #1099).
 * Pure: no DOM, network, clock or randomness. Every number is read from league/predict.js (and league/training.js
 * through it), never typed in, so the page cannot drift from the payout code (rules 10, 14). Wording: 「預測」, never 「下注」.
 *
 *   predictSection()   { title, lines: [zh string], picks: [{ p, odds, hitAdd, meanDay, jk }], roles: [{ role, text }],
 *                        facts: { floor, dayMax, games, ... } }. The page renders it; a number in `lines` is also in `facts`/`picks`.
 *   PICK_PS            the example probabilities of the table (inside PRED_P_MIN..PRED_P_MAX). */
import { PRED_GAMES, PRED_FLOOR, PRED_DAY_MAX, PRED_P_MIN, PRED_P_MAX, TEAM_POOL, TEAM_JK_FULL, TEAM_SMALL_FULL, POP_DAYS,
  POP_SCALE, TEAM_STAR_GAP_MAX, TEAM_PEAK_GAP_MAX, JK_PER_GAME, ROLES, LEAD_ROLE, pay, oddsOf, expectedDay, jackChance } from './predict.js';

export const PICK_PS = Object.freeze([0.2, 0.35, 0.5, 0.65, 0.8]);
const pct = x => `${Math.round(x * 1000) / 10}%`;
const sig = x => Number(x.toPrecision(3)).toString();

export function predictSection() {
  const picks = PICK_PS.map(p => ({
    p, odds: oddsOf(pay(p)), hitAdd: pay(p), meanDay: expectedDay(p), jk: jackChance(p),
  }));
  const facts = {
    floor: PRED_FLOOR, dayMax: PRED_DAY_MAX, games: PRED_GAMES, pMin: PRED_P_MIN, pMax: PRED_P_MAX, jkPerGame: JK_PER_GAME,
    teamPool: TEAM_POOL, starGapMax: TEAM_STAR_GAP_MAX, peakGapMax: TEAM_PEAK_GAP_MAX,
  };
  const roles = ROLES.map(r => {
    const who = r.pays === 'pop' ? `${r.role}（球團）` : r.role;
    const text = r.pays === 'jk' ? `${who}：猜中時，其他當天有上場的成員各抽一次大覺醒，機會是個人大覺醒機率的 ${pct(r.share * TEAM_JK_FULL)}。`
      : r.pays === 'small' ? `${who}：猜中時，其他當天有上場的成員各有 ${pct(r.share * TEAM_SMALL_FULL)} ÷ p 的機會得到一次小覺醒。`
        : `${who}：猜中時，球團人氣加 ${POP_SCALE} × 當次加成（${POP_DAYS} 天內累計）。`;
    return { role: r.role, pays: r.pays, share: r.share || 0, text };
  });
  const lines = [
    `每天前 ${PRED_GAMES} 場預測會計入；只要打完，不管猜得準不準，就先拿到當日成長的 ${pct(PRED_FLOOR)}。`,
    `猜中再加：機率越低的選項，猜中加得越多（${pct(PRED_P_MIN)} 的選項猜中加 ${pct(pay(PRED_P_MIN))}，${pct(PRED_P_MAX)} 的選項只加 ${pct(pay(PRED_P_MAX))}）。`,
    `冷門賠得多、猜中得少；穩的賠得少、猜中得多。不管選哪一種，長期平均都是一整天（${pct(1)}）。`,
    `一天封頂：當日成長最多 ${pct(PRED_DAY_MAX)}，第 ${PRED_GAMES + 1} 場起只是好玩，不計入。`,
    `每次猜中，你的球員有 ${sig(JK_PER_GAME)} ÷ p 的機會大覺醒（p 是該選項的機率）；猜不中沒有懲罰。`,
    `球團加成的總額固定在 ${pct(TEAM_POOL)} 以內，由真人${ROLES.filter(r => r.pays !== 'pop').map(r => r.role).join('、')}分，不會變大。`,
    `有真人${LEAD_ROLE}和總教練的球隊，會有刻意設計、有上限的小優勢（每日明星比例至多 +${sig(TEAM_STAR_GAP_MAX)} 個百分點，巔峰綜合能力至多 +${sig(TEAM_PEAK_GAP_MAX)}）。`,
    `預測場用昨晚鎖定的陣容；預測只影響成長，不會改變比賽結果。`,
  ];
  return { title: '預測怎麼算', lines, picks, roles, facts };
}
