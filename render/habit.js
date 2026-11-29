/* #941 part 3: one idle habit per player between pitches (display only, rule 10; pure, no three.js, no DOM; same key = same habit, rule 11 spirit).
 * Six habits (glove tap, helmet / cap touch, sleeve tug, spit, bat tap on the plate, shoulder roll), each a short pose blend a frame can apply
 * between pitches. The id picks the habit, a personal rate and a phase, so two men with one habit still fire at different moments.
 * habitAt(h, t) is a deterministic schedule of the idle time t (s): it returns the habit's blend weight 0..1 (0 = no habit now).
 * This part is the pure function and its check only; game.js does not read it yet (left: apply `part` / weight to the idle pose between pitches).
 * Check: tests/habit.check.mjs. */
import { hashId, playerKey } from './stance.js';

export { playerKey };
/* part: which body part the pose moves (the renderer maps it to bones); dur: seconds one habit lasts */
export const HABITS = [
  { name: 'glove-tap',     part: 'glove',    dur: .7 },
  { name: 'helmet-touch',  part: 'head',     dur: .9 },
  { name: 'sleeve-tug',    part: 'sleeve',   dur: 1.0 },
  { name: 'spit',          part: 'head',     dur: .8 },
  { name: 'bat-tap',       part: 'bat',      dur: .6 },
  { name: 'shoulder-roll', part: 'shoulder', dur: 1.1 },
];
export const HABIT_GAP = [6, 14];    /* seconds between two habits, min..max by id: a low rate, so it reads as a habit, not a tic */
export const HABIT_EASE = .2;        /* share of dur spent blending in and again out */
const unit = (k, salt) => hashId(k + ':' + salt) / 4294967296;

/* habitFor(key) -> { variant, name, part, dur, gap, ph }. Pure: the same key always returns equal values. */
export function habitFor(key) {
  const k = 'H' + String(key), vi = hashId(k) % HABITS.length, V = HABITS[vi];
  const gap = HABIT_GAP[0] + unit(k, 'gap') * (HABIT_GAP[1] - HABIT_GAP[0]);
  return { variant: vi, name: V.name, part: V.part, dur: V.dur, gap, ph: unit(k, 'ph') * gap };
}

/* blend weight of the habit at idle time t (s, since the last pitch ended); 0 outside a habit, rising to 1 and back inside one */
export function habitAt(h, t) {
  if (!(t >= 0)) return 0;
  const u = (t + h.ph) % h.gap;
  if (u >= h.dur) return 0;
  const e = h.dur * HABIT_EASE, w = u < e ? u / e : u > h.dur - e ? (h.dur - u) / e : 1;
  return Math.max(0, Math.min(1, w));
}
