/* Scene-pass hold for the warm-up, also after a stall (#236 part 8).
 * three builds a shader for the render context compileAsync picked before its first await (target + MRT = the pipeline's colour
 * targets), but reads renderer.getRenderTarget() / getMRT() when the build runs, later. So the warm-up holds the scene pass's target
 * and MRT on the renderer while it compiles. Before this part a stalled warm-up (WARM_STALL_MS) gave the renderer its own target back
 * while builds were still running: those built one output for a pipeline with 2-4 targets, and a real GPU refused them
 * ("Async render pipeline creation failed ... targets[1]", five times on the owner's ?q=max, 2026-12-02, with stall= in BOOT.t).
 * Now the hold outlives the stall until the late builds settle; only the loop's own draw runs on the renderer's target.
 * Classic script (play.html loads it before render/game.js); also `require`-able from Node (tests/warmhold.check.mjs).
 *   create(renderer)  -> { begin(sp), end(tok, sp, late), draw(fn), held() }
 *     begin(sp)       a warm-up starts: remember the renderer's own target/MRT once (not a held one), hold sp's (or the own one if no
 *                     sp); returns its token
 *     end(tok, sp, late) that warm-up ends (ignored when a newer one began): no late builds -> own target back; `late` (a promise of the late builds) -> keep sp held until it
 *                     settles, unless a newer warm-up took over meanwhile
 *     draw(fn)        runs fn (one frame) on the renderer's own target, then puts a late hold back
 *     held()          'warm' | 'late' | '' */
(function (root) {
  'use strict';
  function create(r) {
    let own = null, mode = '', hold = null, gen = 0;
    const put = (rt, mrt) => { r.setRenderTarget(rt); r.setMRT(mrt); };
    function begin(sp) {
      gen++;
      if (!own) own = { rt: r.getRenderTarget(), mrt: r.getMRT() };
      hold = sp ? { rt: sp.renderTarget, mrt: sp.getMRT() } : own;
      mode = 'warm'; put(hold.rt, hold.mrt); return gen;
    }
    function release() { if (own) put(own.rt, own.mrt); own = null; hold = null; mode = ''; }
    function end(tok, sp, late) {
      if (tok !== gen || !own) return; /* a newer warm-up holds on */
      if (!late || !sp) { release(); return; }
      mode = 'late';
      Promise.resolve(late).then(() => {}, () => {}).then(() => { if (tok === gen && mode === 'late') release(); });
    }
    function draw(fn) {
      if (mode !== 'late') return fn();
      const h = hold; put(own.rt, own.mrt);
      try { return fn(); } finally { if (mode === 'late' && hold === h) put(h.rt, h.mrt); }
    }
    return { begin, end, draw, held: () => mode };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WARMHOLD = api;
})(typeof window !== 'undefined' ? window : globalThis);
