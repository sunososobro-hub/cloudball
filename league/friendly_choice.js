/* 友誼賽 choices before the click (#1299 part b1, design: Opus advisor comment of 2026-12-03 11:03). Pure: no DOM, network, clock or
 * randomness. A choice only reaches the engine through its existing decision inputs (rule 10): the batting order and the 經紀人 agent
 * set of HIS player (league/agentset.js, read by engine/sim/game.js opts.agents). Nothing here draws, so a choice never shifts the
 * game seed (rule 11), and 平衡 in his current band is today's game byte for byte.
 *
 *   BANDS                 batting-order bands a batter may pick: 1-2 (more PAs), 3-5 (RBI spots), 6-9 (fewer PAs, less pressure).
 *   bandOf(slot)          the band key of a batting slot 1..9, or null.
 *   PRESETS               打法 (bat: 積極 / 平衡 / 耐心) and 投法 (pit: 強攻 / 平衡 / 控球): 'normal'-row agent sets around LEVEL_NEUTRAL,
 *                         each within AGENT_POOL. 'balanced' is the empty set (= no agent set: the engine's own decisions).
 *   DEFAULT_CHOICE        { band: null, ap: 'balanced' }: band null = stay where the guild lineup put him.
 *   cleanChoice(x, who)   a valid choice for him or null. who = ui/friendly_pick.js whoOf ({ slot, isSP }): a batter may set band + a
 *                         bat preset, a starter only a pit preset (band stays null), a player out of the nine and not the starter nothing.
 *   applyChoice(m, who, c)  m = { rosters: [mine, theirs], starters } (ui/friendly_pick.js matchupOf) -> { rosters, starters, agents }
 *                         (new objects; m is not changed). A band other than his own swaps him with the occupant of the band's first
 *                         slot, for this game only. agents = { <his roster name>: preset } or null for 平衡. An invalid choice = m as is.
 *   playSlot(who, c)      the batting slot 1..9 he plays in under choice c (band pick = the band's first slot), or who.slot.
 *   lockChoice(g)         the choice a 預測 lock carries (ui/friendly_pick.js lockGame -> functions/lib/agents.js cleanGame): { band, ap },
 *                         absent fields = DEFAULT_CHOICE, so a lock written before #1299 replays as today's game.
 * The lock (band / ap fields, hash of the applied nine) and the nightly rebuild (league/pred_hits.js replayLock) read these (#1299 b1 lock).
 * Play link (#1299 b2 rest): the 開始 link carries the choice so play.html plays the chosen nine and preset, not the guild default.
 *   choiceParam(who, c)   `c=` value `<seat>.<band>.<ap>`: seat = his guild slot 1..9 or `p` (the starter), band `-` = his own seat's band.
 *                         '' when there is nothing to carry (平衡 in his own band, or a choice he cannot make).
 *   parseChoiceParam(s)   -> { who: { slot, isSP }, choice } (cleanChoice'd) or null.
 *   linkChoice(rosters, a, s)  rosters = league/practice_guild.js guildPlay rosters (by team index), a = league/friendly.js parseFriendly
 *                         of x (his side = a.home, starters as ui/friendly_pick.js matchupOf) -> { rosters (new array, only a.home replaced),
 *                         agents } or null for no / a bad param (play.html then plays the link as before). Display only: never counted (rule 24).
 * 後援 (#1299 b1 rest): the starter may pick 登板 先發 (default, band null) or 後援 (band PEN): the next starter of the rotation takes his
 *   rotation seat and he is the first arm out of the bullpen (his pit entry becomes role RP and moves to the first bullpen position;
 *   starter seat indices stay, so a link's starters and the engine's own bullpen order carry it, no engine read). No other SP: no change.
 *   startsGame(who, c)    true when he starts the game (the starter who did not pick 後援): only then are starter picks offered / judged. */
import { NORMAL, LEVEL_NEUTRAL, AGENT_SET_VERSION, validateSet } from './agentset.js';

export const BANDS = Object.freeze({ top: Object.freeze([1, 2]), mid: Object.freeze([3, 4, 5]), low: Object.freeze([6, 7, 8, 9]) });
export const BAND_LABELS = Object.freeze({ top: '1-2棒', mid: '3-5棒', low: '6-9棒' });
export const bandOf = slot => Object.keys(BANDS).find(k => BANDS[k].includes(slot)) || null;

/* levels on the 'normal' row (the other situations inherit it). First guesses, sized so each preset spends the same points as the
 * all-neutral grid (no preset is a free upgrade): bat swing_early + steal + bunt = 3 x LEVEL_NEUTRAL, pit fastball + edges + pickoff the same. */
const UP = LEVEL_NEUTRAL + 1, DOWN = LEVEL_NEUTRAL - 1, MOST = LEVEL_NEUTRAL + 2, NONE = LEVEL_NEUTRAL - 2;
const preset = (kind, normal) => Object.freeze({ v: AGENT_SET_VERSION, kind, rows: normal ? Object.freeze({ [NORMAL]: Object.freeze(normal) }) : Object.freeze({}) });
export const PRESETS = Object.freeze({
  bat: Object.freeze({
    aggressive: preset('bat', { swing_early: UP, steal: UP, bunt: NONE }),   /* 積極: swing early, run, never bunt */
    balanced: preset('bat', null),                                                /* 平衡: the engine's own decisions */
    patient: preset('bat', { swing_early: NONE, steal: LEVEL_NEUTRAL, bunt: MOST }),   /* 耐心: take pitches, move runners over */
  }),
  pit: Object.freeze({
    power: preset('pit', { fastball: MOST, edges: NONE, pickoff: LEVEL_NEUTRAL }),   /* 強攻: fastballs over the plate */
    balanced: preset('pit', null),
    control: preset('pit', { fastball: DOWN, edges: MOST, pickoff: DOWN }),          /* 控球: paint the edges, trade walks for Ks */
  }),
});
export const PRESET_LABELS = Object.freeze({ aggressive: '積極', balanced: '平衡', patient: '耐心', power: '強攻', control: '控球' });
export const PEN = 'pen';
export const ROLE_LABELS = Object.freeze({ start: '先發', [PEN]: '後援' });   /* 登板 chips; 'start' is band null */
export const DEFAULT_CHOICE = Object.freeze({ band: null, ap: 'balanced' });

const kindOf = who => (who && who.isSP ? 'pit' : who && Number.isInteger(who.slot) && who.slot >= 1 && who.slot <= 9 ? 'bat' : null);

export function cleanChoice(x, who) {
  const kind = kindOf(who);
  if (!kind || !x || typeof x !== 'object') return null;
  const band = x.band == null || (kind === 'pit' && x.band === 'start') ? null : x.band, ap = x.ap == null ? 'balanced' : x.ap;
  if (typeof ap !== 'string' || !Object.hasOwn(PRESETS[kind], ap)) return null;
  if (band !== null && (kind === 'bat' ? !Object.hasOwn(BANDS, band) : band !== PEN)) return null;
  return { band, ap };
}

const copyRoster = r => ({ ...r, bat: (r.bat || []).slice(), ...(r.pit ? { pit: r.pit.slice() } : {}) });

/* 後援: the next SP after seat s (rotation order) takes seat s; he becomes RP at the first non-SP position, the other relievers keep
 * their order behind him. SP positions do not move, so every starter index still names the same seat. */
function toPen(pit, s) {
  const n = pit.length, t = [...Array(n - 1).keys()].map(i => (s + 1 + i) % n).find(i => pit[i] && pit[i].role === 'SP');
  if (t === undefined || !pit[s]) return false;
  const me = { ...pit[s], role: 'RP' };
  pit[s] = pit[t]; pit[t] = me;
  const pos = pit.map((p, i) => (p.role !== 'SP' ? i : -1)).filter(i => i >= 0), arms = pos.map(i => pit[i]);
  const order = [me, ...arms.filter(p => p !== me)];
  pos.forEach((i, k) => { pit[i] = order[k]; });
  return true;
}

export function applyChoice(m, who, choice) {
  const c = cleanChoice(choice, who);
  const mine = copyRoster(m.rosters[0]), out = { rosters: [mine, m.rosters[1]], starters: m.starters.slice(), agents: null };
  if (!c) return out;
  const kind = kindOf(who);
  let name;
  if (kind === 'bat') {
    const from = who.slot - 1;
    if (c.band && bandOf(who.slot) !== c.band) {
      const to = BANDS[c.band][0] - 1;
      [mine.bat[from], mine.bat[to]] = [mine.bat[to], mine.bat[from]];
      name = mine.bat[to] && mine.bat[to].name;
    } else name = mine.bat[from] && mine.bat[from].name;
  } else {
    const sp = (mine.pit || [])[m.starters[0]];
    name = sp && sp.name;
    if (sp && c.band === PEN) toPen(mine.pit, m.starters[0]);
  }
  const set = PRESETS[kind][c.ap];
  if (name && c.ap !== 'balanced') out.agents = { [name]: set };
  return out;
}

export function playSlot(who, choice) {
  const c = cleanChoice(choice, who);
  if (!c || !c.band || kindOf(who) !== 'bat' || bandOf(who.slot) === c.band) return who && Number.isInteger(who.slot) ? who.slot : null;
  return BANDS[c.band][0];
}

export const startsGame = (who, choice) => { const c = cleanChoice(choice, who); return !!(who && who.isSP) && !(c && c.band === PEN); };

const CHOICE_RE = /^([1-9]|p)\.(top|mid|low|pen|-)\.([a-z]{1,12})$/;

export function choiceParam(who, choice) {
  const c = cleanChoice(choice, who);
  if (!c) return '';
  const band = c.band && (who.isSP || bandOf(who.slot) !== c.band) ? c.band : '-';
  if (band === '-' && c.ap === 'balanced') return '';
  return `${who.isSP ? 'p' : who.slot}.${band}.${c.ap}`;
}

export function parseChoiceParam(s) {
  const x = CHOICE_RE.exec(String(s == null ? '' : s));
  if (!x) return null;
  const who = x[1] === 'p' ? { slot: null, isSP: true } : { slot: Number(x[1]), isSP: false };
  const choice = cleanChoice({ band: x[2] === '-' ? null : x[2], ap: x[3] }, who);
  return choice ? { who, choice } : null;
}

export function linkChoice(rosters, a, s) {
  const p = parseChoiceParam(s);
  if (!p || !Array.isArray(rosters) || !a || !Array.isArray(a.sp) || !rosters[a.home] || !rosters[a.away]) return null;
  const r = applyChoice({ rosters: [rosters[a.home], rosters[a.away]], starters: [a.sp[1], a.sp[0]] }, p.who, p.choice);
  const out = rosters.slice();
  out[a.home] = r.rosters[0];
  if (rosters.names) out.names = rosters.names;   /* guildRosters' seat names ride on the array */
  return { rosters: out, agents: r.agents };
}

export const lockChoice = g => ({ band: g && g.band != null ? g.band : null, ap: g && g.ap != null ? g.ap : 'balanced' });

/* every preset is a valid agent set within the pool (tests/friendly_choice.check.mjs also asserts this) */
export const presetProblems = () => Object.values(PRESETS).flatMap(k => Object.entries(k).flatMap(([id, s]) => validateSet(s).map(w => `${id}: ${w}`)));
