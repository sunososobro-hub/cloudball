/* Scene-pass hold for the warm-up, also after a stall (#236 part 8).
 * three builds a shader for the render context compileAsync picked before its first await (target + MRT = the pipeline's colour
 * targets), but reads renderer.getRenderTarget() / getMRT() when the build runs, later. So the warm-up holds the scene pass's target
 * and MRT on the renderer while it compiles. Before this part a stalled warm-up (WARM_STALL_MS) gave the renderer its own target back
 * while builds were still running: those built one output for a pipeline with 2-4 targets, and a real GPU refused them
 * ("Async render pipeline creation failed ... targets[1]", five times on the owner's ?q=max, 2026-12-02, with stall= in BOOT.t).
 * Now the hold outlives the stall until the late builds settle; only the loop's own draw runs on the renderer's target.
 * Part 11: three keys a render context (and so every render object, node build and shader) by target format + MRT + call depth.
 * compileAsync always uses depth 0, but the post chain draws the scene pass nested (depth 2 on high), so every object was built twice:
 * once by the warm-up, again at the first real frame (headless WebGPU ?q=high: field, wall, foul poles, backstop ... got a second big
 * program, the rest a second node build). begin(sp) pins sp's target to one depth key (PIN_DEPTH) for compile and draw alike.
 * Classic script (play.html loads it before render/game.js); also `require`-able from Node (tests/warmhold.check.mjs).
 *   create(renderer)  -> { begin(sp), end(tok, sp, late), draw(fn), held() }
 *     begin(sp)       a warm-up starts: remember the renderer's own target/MRT once (not a held one), hold sp's (or the own one if no
 *                     sp), pin sp's target to PIN_DEPTH (renderer._renderContexts.get); returns its token
 *     end(tok, sp, late) that warm-up ends (ignored when a newer one began): no late builds -> own target back; `late` (a promise of the late builds) -> keep sp held until it
 *                     settles, unless a newer warm-up took over meanwhile
 *     draw(fn)        runs fn (one frame) on the renderer's own target, then puts a late hold back
 *     held()          'warm' | 'late' | ''
 *   bare(renderer, fn) runs fn (a side render into another target: the sky's PMREM, part 15) with no MRT on the renderer, then puts the MRT back.
 *                     three builds a material for the renderer's MRT matched by name against the current target's textures; a held scene-pass
 *                     MRT on a PMREM target matches none, so the fragment's OutputType struct was empty ("structures must have at least one
 *                     member", renderPipeline_MeshBasicNodeMaterial, owner's ?q=max 2026-12-02 06:13 TPE).
 *   queue(ms)        part 16: one warm-up compiles at a time. A newer warm-up (maxLoad's setTier(0), a max drop to tier 0) used to begin
 *                     while the older one's compileAsync calls were still building: those builds kept the older render context (the
 *                     pipeline's colour targets, e.g. max: output, diffuse, normal, velocity) but read the newer hold (tier 0: output,
 *                     normal), so a real GPU refused them ("Color target has no corresponding fragment stage output ... targets[2]",
 *                     plain MeshStandardMaterial x6 on the owner's ?q=max, 2026-12-02 06:13 TPE).
 *     enter()          -> { ready, leave(p) }: ready resolves 'ok' once the previous warm-up left, or 'timeout' after ms;
 *                     leave(p) frees the next one after p (its late builds) settles, one task later (so end()'s release runs first). */
(function (root) {
  'use strict';
  const PIN_DEPTH = 'scenepass'; /* any key no real call depth uses; -1 (three's clear context) is left alone */
  function create(r) {
    let own = null, mode = '', hold = null, gen = 0, pinned = null;
    function pin(rt) {
      const rc = r._renderContexts;
      if (!rt || !rc || typeof rc.get !== 'function') return;
      if (!pinned) {
        pinned = new WeakSet(); const get = rc.get;
        rc.get = function (t, mrt, depth) { return get.call(this, t, mrt, t && depth !== -1 && pinned.has(t) ? PIN_DEPTH : depth); };
      }
      pinned.add(rt);
    }
    const put = (rt, mrt) => { r.setRenderTarget(rt); r.setMRT(mrt); };
    function begin(sp) {
      gen++;
      if (!own) own = { rt: r.getRenderTarget(), mrt: r.getMRT() };
      hold = sp ? { rt: sp.renderTarget, mrt: sp.getMRT() } : own;
      if (sp) pin(sp.renderTarget);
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
  function bare(r, fn) {
    const m = r.getMRT();
    if (!m) return fn();
    r.setMRT(null);
    try { return fn(); } finally { r.setMRT(m); }
  }
  function queue(ms) {
    let last = Promise.resolve();
    function enter() {
      const prev = last; let done, timer, left = false;
      last = new Promise(res => { done = res; });
      const ready = Promise.race([prev.then(() => 'ok'), new Promise(res => { timer = setTimeout(() => res('timeout'), ms); })])
        .then(v => { clearTimeout(timer); return v; });
      function leave(p) {
        if (left) return; left = true;
        Promise.resolve(p).then(() => {}, () => {}).then(() => setTimeout(done, 0));
      }
      return { ready, leave };
    }
    return { enter };
  }
  const api = { create, bare, queue, PIN_DEPTH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WARMHOLD = api;
})(typeof window !== 'undefined' ? window : globalThis);
