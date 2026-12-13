/* #42: where each fielder's half-inning jog starts and ends (pure, no DOM, no three.js).
 * The retiring side jogs off from the spot the last pitch of the half left him on (the engine's fielderStart for that
 * pitch's bases and outs, e.g. double-play depth), not from the spot of the break's own base state; the new side jogs
 * out to the spot the next pitch poses him on (holding the extra-inning runner, the catcher's spot), not to his home.
 * Without this the figures jumped up to 4.4 m at the first or last frame of the break (render/tools/brk_probe.py).
 *   brkEnds(ev, i, key, start) -> {from, to}: start = fielderStart(key, bases, outs) from the engine. */
export function brkEnds(ev, i, key, start) {
  const e = ev[i], prev = ev[i - 1], next = ev[i + 1];
  const at = q => start(key, q.b, q.outs);
  const from = at(prev && prev.k === 'P' && prev.s0 ? prev.s0 : e.s0);
  const to = at(next && next.s0 ? next.s0 : e.s1 || e.s0);
  return { from, to };
}


/* #1622: the half-inning jog itself, moved out of game.js brkSwap so tests/realism/measured.mjs can measure it (walk_on_off).
 * game.js mirrors these numbers (JOG_SPEED, JOG_GAP, BRK_OFF_AT, BRK_ON_AT; tests/brkjog.check.mjs keeps them equal):
 * the old side starts jogging off at BRK_OFF_AT s, the new side out of its dugout at BRK_ON_AT s, farthest man first, JOG_GAP s apart. */
export const BRK_JOG_SPEED = 6.5, BRK_JOG_GAP = .3, BRK_OFF_AT = 1, BRK_ON_AT = 17.5;
/* one man's jog from `from` to `to` ([x, z]) starting at t0, at `speed` m/s; u = seconds into the break.
 *   -> { x, z, k, visible }: k = share of the way done (0..1); an incoming man (on) is drawn once he has left the door,
 *   a leaving man until he reaches it. */
export function brkJog(on, from, to, t0, u, speed = BRK_JOG_SPEED) {
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]), k = L > 0 ? Math.max(0, Math.min(1, (u - t0) / (L / speed))) : u >= t0 ? 1 : 0;
  return { x: from[0] + (to[0] - from[0]) * k, z: from[1] + (to[1] - from[1]) * k, k, visible: on ? u >= t0 : k < 1 };
}
