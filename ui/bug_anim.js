/* Scoreboard animation plan (#1571): which part of the scorebug animates when the state changes. Pure, no DOM, no clock, no randomness.
 * BUGANIM.plan(prev, next, reduced) -> { roll: [bool, bool], wipe: bool }
 *   prev / next = { sc: [away, home], inn, half }; prev null (first draw, or right after a seek) -> nothing animates.
 *   roll[t]  = team t's score went up                (CSS number roll, BUGANIM.ROLL_MS)
 *   wipe     = the inning or the half changed        (CSS sweep over the box, BUGANIM.WIPE_MS)
 *   reduced  = prefers-reduced-motion: nothing animates.
 * Used by hudBug in render/game.js; game.js sets prev = null in seekTo, so a jump never animates. Guard: tests/bug_anim.check.mjs */
(function () {
  const ROLL_MS = 450, WIPE_MS = 800;
  function plan(prev, next, reduced) {
    const none = { roll: [false, false], wipe: false };
    if (!prev || !next || reduced) return none;
    return {
      roll: [0, 1].map(t => next.sc[t] > prev.sc[t]),
      wipe: next.inn !== prev.inn || next.half !== prev.half,
    };
  }
  const api = { plan, ROLL_MS, WIPE_MS };
  if (typeof window !== 'undefined') window.BUGANIM = api;
  if (typeof module !== 'undefined') module.exports = api;
})();
