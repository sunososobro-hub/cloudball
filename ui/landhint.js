/* Phone landscape hint (#299): what to show, as a pure function so tests/landhint.check.mjs can run it.
 * Classic script (play.html loads it before ui/layout.js); also `require`-able from Node.
 *   env = { coarse, portrait, ios, intro, dismissed }  ->  { line, chip, button, text }
 * Desktop (not coarse) or landscape: nothing. Entry screen (intro): a one-line `line`, never dismissed.
 * Playing: a small `chip` that stays hidden only once dismissed (the caller forgets that when the screen turns landscape).
 * iPhone Safari cannot lock orientation, so there the text only asks to rotate and there is no button.
 * #1457 part b: one dismissal of the chip is kept in this browser (`DISMISS_KEY`, `wasDismissed` / `rememberDismiss` take a
 * Storage-like object, never throw); the entry line still shows on every visit.
 * `bug`: the scorebug on a portrait phone is one strip on the bottom edge (STRIP_MQ); a tap opens the fuller box and closes it again.
 *   bug.bottom({strip, playerShown, playerTop, zoom}) -> the bug's `bottom` in its own zoomed px (above the player bar when shown;
 *   on the very edge as a strip, 20 px otherwise); bug.tap({strip, editing, full}) -> the next `full` state. */
(function (root) {
  const TEXT_LOCK = '橫著看更好，電腦也可以', TEXT_ROTATE = '請把手機轉橫';
  function decide(env) {
    const none = { line: false, chip: false, button: false, text: '' };
    if (!env || !env.coarse || !env.portrait) return none;
    const text = env.ios ? TEXT_ROTATE : TEXT_LOCK, button = !env.ios;
    if (env.intro) return { line: true, chip: false, button, text };
    return { line: false, chip: !env.dismissed, button, text };
  }
  const DISMISS_KEY = 'cloudball.landHintOff';
  function wasDismissed(store) { try { return !!store && store.getItem(DISMISS_KEY) === '1' } catch (e) { return false } }
  function rememberDismiss(store) { try { store && store.setItem(DISMISS_KEY, '1') } catch (e) {} }
  const STRIP_MQ = '(orientation:portrait) and (max-width:700px)', BUG_GAP = 20, BAR_GAP = 8;
  const bug = {
    bottom({ strip, playerShown, playerTop, zoom }) {
      const z = zoom > 0 ? zoom : 1;
      if (playerShown) return Math.round((playerTop + BAR_GAP) / z);
      return strip ? 0 : BUG_GAP;
    },
    tap({ strip, editing, full }) { return strip && !editing ? !full : false }
  };
  const api = { decide, TEXT_LOCK, TEXT_ROTATE, DISMISS_KEY, wasDismissed, rememberDismiss, STRIP_MQ, bug };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LANDHINT = api;
})(typeof window !== 'undefined' ? window : globalThis);
