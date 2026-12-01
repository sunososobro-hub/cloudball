/* `max` can never leave a black picture (#236, owner 2026-12-02: "he must be able to watch").
 * On the owner's real GPU (build 055f6c9) `?q=max` drew nothing: the max-only post chain logged a TSL TypeError (MotionBlur.js
 * sampleColor) and five `Async render pipeline creation failed ... targets[1]` errors, while `high` drew on the same GPU and tab.
 * Classic script (play.html loads it before render/game.js); also `require`-able from Node (tests/maxguard.check.mjs).
 *   wish(q)                 true only for an explicit ?q=max: max is never picked from a remembered choice (zu_max) until it is
 *                           proven on a real GPU, so a player is not parked on a black screen by an old visit.
 *   isFailure(args)         true when a console line (its arguments) is a render failure that blanks the picture on max:
 *                           a pipeline creation failure, a TSL error, a WebGPU validation error.
 *   watch(con, isOn, drop)  wraps con.error and con.warn; the first failure seen while isOn() calls drop(reason) once, later
 *                           (the caller's timer: never inside the frame that logged it); armed again after drop() ran. Returns unwatch(). */
(function (root) {
  'use strict';
  const FAIL_RE = /pipeline creation failed|THREE\.TSL:|GPUValidationError|uncaptured.*error/i;
  const REASON_MAX = 80; /* characters of the first failure kept for the 🐞 line / status note */
  const wish = q => q === 'max';
  const text = args => Array.prototype.map.call(args || [], a => a && a.message ? String(a.message) : String(a)).join(' ');
  const isFailure = args => FAIL_RE.test(text(args));
  function watch(con, isOn, drop, later) {
    const run = later || (f => setTimeout(f, 0));
    let done = false;
    const orig = { error: con.error, warn: con.warn };
    const hook = k => function () {
      if (!done && isOn() && isFailure(arguments)) { done = true; const why = text(arguments).slice(0, REASON_MAX); run(() => { drop(why); done = false; }); }
      return orig[k].apply(con, arguments);
    };
    con.error = hook('error'); con.warn = hook('warn');
    return () => { con.error = orig.error; con.warn = orig.warn; };
  }
  const api = { FAIL_RE, REASON_MAX, wish, isFailure, watch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MAXGUARD = api;
})(typeof window !== 'undefined' ? window : globalThis);
