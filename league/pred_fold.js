/* 預測 hits -> 大覺醒 draws (#1232 part 1, T6b of #1210). Pure: no DOM, network, clock or unseeded randomness; the caller hands in one
 * day's hits shard (league/pred_hits.js hitsShard) and the player's growth state (league/growth.js growTo). Display only (rule 10): a draw
 * only raises the hidden potential, like the 覺醒 roll (league/training.js rollK); nothing here touches a game, a stat or the engine.
 *
 * Every draw is seeded from the player's secret rollSeed (#1092), never from the calendar alone (the code is public):
 *   own   each verified hit of his own (n, p) draws a 大覺醒 with chance jackChance(p), seed `<rollSeed>#jk#<day>#<n>`;
 *   team  each verified 總教練 hit (coach pid, coach n, p) of his guild draws, for every OTHER member who played >= 1 counted game
 *         that day, a 大覺醒 with chance payouts(['總教練'], p).teamJk, seed `<rollSeed>#team#<day>#<coach n>`.
 * A win adds JACKPOT_STEP potential (capped at ABIL_MAX). Roles are the shard's (frozen at lock time). No rollSeed (NPC / 系統) or
 * age >= ROLL_LAST_AGE: no draws, as the roll. Days older than the checkpoint are the caller's to drop (as `bonus`).
 * Not yet here (#1232 part 2, needs SMALL_CAP / SMALL_PITY of #1104): the 領隊 team 小覺醒, the reshape at the cap, wiring into growTo,
 * and moving the jackpot off the participation roll (until then the roll keeps it, #1104 comment of 2026-12-02).
 *
 *   jackDraws(rollSeed, day, pid, shard)  [{ src: 'own' | 'team', n, p, chance, r, won }] in a fixed order (own by n, then team by
 *                                        coach pid, n): every draw made, won or not, so a check can count rates.
 *   foldDay(s, day, pid, shard)          applies the won draws to growth state s in place (s.pot, s.wins, s.rolls); returns the
 *                                        number of 大覺醒 won. s.rolls entries: { day, n, src, won, jack: true, name }. */
import { mulberry32 } from '../engine/rng.js';
import { jackChance, payouts } from './predict.js';
import { ABIL_MAX, JACKPOT_STEP, ROLL_LAST_AGE, ageOn, rollName } from './training.js';

export const COACH_ROLE = '總教練';
const hash = text => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; };
export const drawOf = (rollSeed, kind, day, n) => mulberry32(hash(`${rollSeed}#${kind}#${day}#${n}`))();
const hasSeed = x => x !== undefined && x !== null;

export function jackDraws(rollSeed, day, pid, shard) {
  if (!hasSeed(rollSeed) || !shard) return [];
  const out = [];
  const draw = (src, kind, n, p, chance) => { const r = drawOf(rollSeed, kind, day, n); out.push({ src, n, p, chance, r, won: r < chance }); };
  const own = ((shard.players || {})[pid] || []).filter(x => x && x.hit === true && !x.void).sort((a, b) => a.n - b.n);
  for (const x of own) draw('own', 'jk', x.n, x.p, jackChance(x.p));
  const coachHits = [];
  for (const id of Object.keys(shard.guilds || {}).sort()) {
    const g = shard.guilds[id];
    if (!g || !(g.played || []).includes(pid)) continue;
    for (const c of g.coach || []) if (c && c.pid !== pid) coachHits.push(c);
  }
  coachHits.sort((a, b) => (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : a.n - b.n));
  for (const c of coachHits) draw('team', 'team', c.n, c.p, payouts([COACH_ROLE], c.p).teamJk);
  return out;
}

export function foldDay(s, day, pid, shard) {
  if (!hasSeed(s.rollSeed) || ageOn(s) >= ROLL_LAST_AGE) return 0;
  let won = 0;
  for (const d of jackDraws(s.rollSeed, day, pid, shard)) {
    if (!d.won) continue;
    const next = Math.min(ABIL_MAX, s.pot + JACKPOT_STEP);
    if (next > s.pot) {
      (s.rolls = s.rolls || []).push({ day, n: d.n, src: d.src, won: next - s.pot, jack: true, name: rollName(s.rollSeed, `${d.src}${day}#${d.n}`, s.split) });
      s.pot = next; s.wins = (s.wins || 0) + 1; won++;
    }
  }
  return won;
}
