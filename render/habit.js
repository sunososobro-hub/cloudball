/* #941 part 3: one idle habit per player (display only, rule 10; pure, no three.js, no DOM; same key = same habit, rule 11 spirit).
 * Four habits (glove tap, helmet touch, sleeve tug, spit) played at a low rate between pitches. `habitFor(key)` gives the player's habit
 * (kind, how often, how long, how big); `habitOn(key, n)` says whether he does it before his n-th pitch / plate appearance of the game,
 * so replays of one game show the same habits. This part is the pure function and its check only; game.js does not read it yet
 * (left: play the clip between pitches for fielders / the batter, using `dur` and `amp` on the arm or head bone).
 * Check: tests/habit.check.mjs. */
import { hashId, playerKey } from './stance.js';

export { playerKey };
export const HABITS = [
  { name: 'glove-tap',    part: 'glove', dur: .6 },
  { name: 'helmet-touch', part: 'head',  dur: .7 },
  { name: 'sleeve-tug',   part: 'arm',   dur: .8 },
  { name: 'spit',         part: 'head',  dur: .9 },
];
export const RATE = [.08, .22];    /* chance per pitch that he does it, min..max by id (low: a habit, not a tic) */
export const AMP = [.7, 1.2];      /* size of the movement as a share of the clip's default, min..max by id */
export const DUR_SPREAD = .15;     /* largest personal change of a clip's length, as a share */
const unit = (k, salt) => hashId(k + ':' + salt) / 4294967296;

/* habitFor(key) -> { variant, name, part, rate, amp, dur }. Pure: the same key always returns equal values. */
export function habitFor(key) {
  const k = String(key), vi = hashId(k + ':habit') % HABITS.length, H = HABITS[vi];
  return {
    variant: vi, name: H.name, part: H.part,
    rate: RATE[0] + unit(k, 'rate') * (RATE[1] - RATE[0]),
    amp: AMP[0] + unit(k, 'amp') * (AMP[1] - AMP[0]),
    dur: H.dur * (1 + (unit(k, 'dur') * 2 - 1) * DUR_SPREAD),
  };
}

/* does he do his habit before pitch n? Same (key, n) always gives the same answer. */
export const habitOn = (key, n) => unit(String(key) + '|' + (n | 0), 'on') < habitFor(key).rate;
