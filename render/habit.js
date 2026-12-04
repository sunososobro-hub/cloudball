/* #941 part 3: one idle habit per player (display only, rule 10; pure, no three.js, no DOM; same key = same habit, rule 11 spirit).
 * Four habits (glove tap, helmet touch, sleeve tug, spit) played at a low rate between pitches. `habitFor(key)` gives the player's habit
 * (kind, how often, how long, how big); `habitOn(key, n)` says whether he does it before his n-th pitch / plate appearance of the game,
 * so replays of one game show the same habits. `habitHand(h, t)` is the clip itself: the top hand's target in the batter's up frame
 * (aimArm units) and a 0..1 weight over `t` seconds. game.js plays it on the batter before the load (#941 part 7) and, through
 * `fieldHand` / `fieldOn`, on the seven fielders (not P, C) before the pitch with the bare (throwing) hand (#941 part 9).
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

/* Where the free hand goes for each habit, in the batter's up frame (shoulder at x -.3, y .57; arm length .6). */
export const HAND = [
  [-.05, .38, .3],   /* glove-tap: hand to the front, as if tapping the other glove / bat knob */
  [-.12, .98, .12],  /* helmet-touch: fingers to the helmet brim */
  [.16, .46, .18],   /* sleeve-tug: across to the far sleeve */
  [-.06, .86, .16],  /* spit: hand to the mouth */
];
export const HAB_AT = .1;   /* the clip starts this many seconds into the pitch event (the load starts at 1.15 s, the clip must end before) */

/* habitHand(h, t) -> { w, p }: weight 0..1 (a bell over h.dur, scaled by h.amp, never above 1) and the hand target. t = seconds since the clip start. */
export function habitHand(h, t) {
  const x = t / h.dur;
  if (!(x > 0 && x < 1)) return { w: 0, p: HAND[h.variant] };
  return { w: Math.min(1, Math.sin(Math.PI * x) * h.amp), p: HAND[h.variant] };
}

/* #941 part 9: fielders. The bare hand is the right arm (shoulder at x +.3, aimArm units), so the batter's left-hand targets mirror in x.
 * FIELD_SALT keeps a man's fielding pitches apart from his batting ones; FIELD_LAG_MAX spreads the seven starts so they seldom move together. */
export const FIELD_SALT = 'field';
export const FIELD_LAG_MAX = .35;  /* s: latest personal start after HAB_AT */
export const FIELD_END = 1.5;      /* s: every fielder clip is over by then, before the pitch leaves the hand (engine RELEASE 1.6) */
export const fieldLag = key => unit(String(key), 'flag') * FIELD_LAG_MAX;
export const fieldOn = (key, n) => unit(String(key) + '|' + FIELD_SALT + '|' + (n | 0), 'on') < habitFor(key).rate;
/* fieldHand(h, t, lag) -> { w, p }: habitHand shifted by lag, target mirrored to the right arm. */
export function fieldHand(h, t, lag = 0) {
  const r = habitHand(h, t - lag), p = r.p;
  return { w: r.w, p: [-p[0], p[1], p[2]] };
}
