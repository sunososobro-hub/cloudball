/* Generated stand-ins for a guild's empty seats (#1001 part 2, owner 2026-11-29). Pure: no clock, no engine, no network, no storage; randomness only
 * from the given seed (rules 10, 11). Never official (rule 24). A new guild has no base team: at the lock every seat no member holds is filled with a
 * stand-in made here, so a guild with 0 members still plays a full game and the nightly games never depend on how many players the 自由市場 holds.
 * The rule:
 *   - a stand-in is a flat profile like a recruit (every ability = its overall), age STANDIN_AGE, not a member, no career, no lines kept;
 *   - overall = the league median (`median`, the caller passes the 一軍 median) +/- STANDIN_SPREAD, fixed by fnv(seed|guild id|seat);
 *   - the seats are STANDIN_POS (nine batters, one per position) and STANDIN_SP starters + STANDIN_RP relievers, no bench;
 *   - the name is a fixed word + a number + a 4-letter tag of the guild id, so two guilds never share a name (lines are keyed by name) and the
 *     same stand-in is never on both sides of one game; the list never runs out (the number only grows).
 * standinBase({ guildId, seed, median }) -> { bat, pit, bench } in the league/site_roster.js shape, ready as the `base` of league/guild_roster.js. */
import { sitePlayer } from './site_roster.js';

export const STANDIN_POS = ['1B', 'DH', '3B', 'RF', 'C', 'CF', 'LF', '2B', 'SS'];
export const STANDIN_SP = 5, STANDIN_RP = 4;
export const STANDIN_AGE = 26, STANDIN_POT = 50, STANDIN_SPREAD = 3, STANDIN_NUM_FROM = 60;
export const STANDIN_WORD_BAT = '替補打者', STANDIN_WORD_PIT = '替補投手';

const fnv = s => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const tag = id => fnv(`tag|${id}`).toString(36).padStart(4, '0').slice(-4);

export function standinBase({ guildId, seed, median }) {
  const mid = Math.min(100, Math.max(1, Math.round(Number(median) || 50))), t = tag(guildId);
  const ovrOf = k => Math.min(100, Math.max(1, mid + (fnv(`${seed}|${guildId}|${k}`) % (2 * STANDIN_SPREAD + 1)) - STANDIN_SPREAD));
  const mk = (k, word, n, row) => { const ovr = ovrOf(k); return { ovr, p: sitePlayer(`${guildId}:s${k}`, { name: `${word}${n}·${t}`, num: STANDIN_NUM_FROM + n, age: STANDIN_AGE, hand: 'R', ...row(ovr) }) }; };
  const bat = STANDIN_POS.map((pos, i) => mk(`b${i}`, STANDIN_WORD_BAT, i + 1, o => ({ role: 'B', pos, abilities: { con: o, pow: o, eye: o, spd: o, arm: o, pot: STANDIN_POT } })))
    .sort((a, b) => b.ovr - a.ovr).map(x => x.p);
  const pit = Array.from({ length: STANDIN_SP + STANDIN_RP }, (_, i) => mk(`p${i}`, STANDIN_WORD_PIT, i + 1, o => ({ role: 'P', pos: i < STANDIN_SP ? 'SP' : 'RP', abilities: { stuff: o, ctrl: o, arm: o, pot: STANDIN_POT } })).p);
  return { bat, pit, bench: [] };
}
