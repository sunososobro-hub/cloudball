/* Post-processing on / off switch (#1569, part 5 of #1564). The viewer turns the post pass (bloom, FXAA, vignette, AO on WebGPU)
 * off or on from the quality HUD; the choice is kept in localStorage under KEY. Phones (tier 1 start) default to off, desktops to on.
 * Classic script (play.html loads it before render/game.js, window.POSTPREF); also `require`-able from Node (tests/postpref.check.mjs).
 *   want(stored, mobile)  the stored value ('1' on, '0' off) wins; anything else -> the default (off on phones, on elsewhere)
 *   save(on)              the value to store for a choice
 *   build(s)              true when game.js should hold a post pass: switch on, not 順暢 (low), no ?off=post, tier < NO_POST_TIER.
 *                         The frame guard still moves tiers the same way; the switch only decides whether a pass exists. */
(function (root) {
  'use strict';
  const KEY = 'zu_post';
  const NO_POST_TIER = 2; /* tiers 2 and 3 never draw a post pass (game.js setTier) */
  const want = (stored, mobile) => stored === '1' ? true : stored === '0' ? false : !mobile;
  const save = on => on ? '1' : '0';
  const build = s => !!(s && s.on && !s.low && !s.off && s.tier < NO_POST_TIER);
  const api = { KEY, NO_POST_TIER, want, save, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.POSTPREF = api;
})(typeof window !== 'undefined' ? window : globalThis);
