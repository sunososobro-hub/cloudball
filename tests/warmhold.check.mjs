/* Scene-pass hold of the warm-up (#236 part 8, render/warmhold.js). A fake renderer logs which target/MRT a shader build would
 * read; fails when
 *   - a build running after a stalled warm-up (late builds still pending) reads the renderer's own target instead of the scene pass's
 *     (that built 1 output for a 2-4 target pipeline: "pipeline creation failed ... targets[1]" on the owner's real GPU);
 *   - a frame drawn meanwhile does not run on the renderer's own target, or the hold is not put back after it (also after a throw);
 *   - the own target is not back once the late builds settle (also when they reject), or after a warm-up that did not stall;
 *   - a newer warm-up's hold is undone by an older one ending or by its late builds settling, or a newer warm-up remembers a held
 *     target as the renderer's own;
 *   - (part 11) the warm-up's compile (call depth 0) and the nested scene-pass draw (depth 2) get different render contexts for the
 *     scene pass's target (three then builds every object twice), or the pin leaks onto other targets or three's clear context (-1);
 *   - (part 15) a side render (the sky's PMREM) run through bare() during a hold still sees the scene pass's MRT (three then builds an
 *     empty WGSL OutputType for the PMREM target: "structures must have at least one member"), or the hold's MRT is not back after it;
 *   - (part 16) a newer warm-up begins its hold while the older one's builds are still running (they then read the newer scene pass:
 *     "targets[2]" on the owner's ?q=max), the queue waits forever on an older warm-up that never ends, or a waiter that gave up does
 *     not free the next one.
 * Usage: node tests/warmhold.check.mjs */
import { createRequire } from 'node:module';
const W = createRequire(import.meta.url)('../render/warmhold.js');
const problems = [], bad = m => problems.push(m);
const OWN = { rt: null, mrt: null };
const fake = () => { const r = { rt: OWN.rt, mrt: OWN.mrt, setRenderTarget(t) { r.rt = t; }, setMRT(m) { r.mrt = m; }, getRenderTarget: () => r.rt, getMRT: () => r.mrt }; return r; };
const pass = n => { const rt = { name: 'rt' + n }, mrt = { name: 'mrt' + n }; return { renderTarget: rt, getMRT: () => mrt }; };
const on = (r, sp) => r.rt === sp.renderTarget && r.mrt === sp.getMRT();
const isOwn = r => r.rt === OWN.rt && r.mrt === OWN.mrt;
const tick = () => new Promise(res => setTimeout(res, 0));

{ /* no stall */
  const r = fake(), h = W.create(r), sp = pass(1), t = h.begin(sp);
  if (!on(r, sp)) bad('begin: the scene pass is not held during the warm-up');
  h.end(t, sp, null);
  if (!isOwn(r) || h.held()) bad('end without a stall: the own target is not back');
}
{ /* stall: late builds read the hold, frames draw on the own target */
  const r = fake(), h = W.create(r), sp = pass(1), t = h.begin(sp);
  let settle; const late = new Promise(res => { settle = res; });
  h.end(t, sp, late);
  if (!on(r, sp)) bad('end after a stall: a late build would read the own target (targets[1] failure)');
  let seen = null; h.draw(() => { seen = isOwn(r); });
  if (seen !== true) bad('draw during a late hold: the frame does not run on the own target');
  if (!on(r, sp)) bad('draw: the hold is not put back after the frame');
  try { h.draw(() => { throw new Error('x'); }); } catch (e) { /* the loop's own catch */ }
  if (!on(r, sp)) bad('draw: the hold is not put back after a frame that threw');
  settle(); await tick(); await tick();
  if (!isOwn(r) || h.held()) bad('late builds settled: the own target is not back');
}
{ /* late builds that reject still end the hold */
  const r = fake(), h = W.create(r), sp = pass(1), t = h.begin(sp);
  h.end(t, sp, Promise.reject(new Error('lost')));
  await tick(); await tick();
  if (!isOwn(r)) bad('late builds rejected: the own target is not back');
}
{ /* a newer warm-up takes over */
  const r = fake(), h = W.create(r), a = pass(1), b = pass(2), ta = h.begin(a);
  let settle; const late = new Promise(res => { settle = res; });
  h.end(ta, a, late);
  const tb = h.begin(b);
  if (!on(r, b)) bad('newer warm-up: its scene pass is not held');
  settle(); await tick(); await tick();
  if (!on(r, b)) bad('newer warm-up: the older late builds settling undid its hold');
  h.end(ta, a, null);
  if (!on(r, b)) bad('newer warm-up: an older warm-up ending undid its hold');
  h.end(tb, b, null);
  if (!isOwn(r)) bad('newer warm-up: a held target was remembered as the own one');
}
{ /* overlapping warm-ups without a stall: only the newest one ends the hold */
  const r = fake(), h = W.create(r), a = pass(1), b = pass(2), ta = h.begin(a), tb = h.begin(b);
  h.end(ta, a, null);
  if (!on(r, b)) bad('overlap: the older run ending put the own target back while the newer one compiles');
  h.end(tb, b, null);
  if (!isOwn(r)) bad('overlap: the own target is not back after the newest run');
}
{ /* no scene pass (post off): the own target is held, a late promise does not matter */
  const r = fake(), h = W.create(r), t = h.begin(null);
  if (!isOwn(r)) bad('no scene pass: the own target is not used');
  h.end(t, null, new Promise(() => {}));
  if (!isOwn(r) || h.held()) bad('no scene pass: a late hold was kept');
}
{ /* part 11: one render context for the scene pass's target at every call depth (three's key: target state + MRT + depth) */
  const r = fake(); const made = new Map();
  r._renderContexts = { get(rt, mrt, depth = 0) { const k = (rt ? rt.name : 'default') + '-' + (mrt ? mrt.name : 'default') + '-' + depth; if (!made.has(k)) made.set(k, { k }); return made.get(k); } };
  const h = W.create(r), sp = pass(1), other = pass(2), mrt = sp.getMRT();
  if (r._renderContexts.get(sp.renderTarget, mrt, 0) === r._renderContexts.get(sp.renderTarget, mrt, 2)) bad('fake: depths already share a context');
  const t = h.begin(sp);
  const compile = r._renderContexts.get(sp.renderTarget, mrt), draw = r._renderContexts.get(sp.renderTarget, mrt, 2);
  if (compile !== draw) bad('pin: compileAsync (depth 0) and the nested scene-pass draw (depth 2) get different render contexts: every object is built twice');
  h.end(t, sp, null);
  if (r._renderContexts.get(sp.renderTarget, mrt, 3) !== compile) bad('pin: the scene pass target is not pinned after the warm-up ends (draws and later warm-ups would differ)');
  if (r._renderContexts.get(sp.renderTarget, mrt, -1) === compile) bad('pin: three\'s clear context (depth -1) was pinned too');
  if (r._renderContexts.get(other.renderTarget, mrt, 0) === r._renderContexts.get(other.renderTarget, mrt, 2)) bad('pin: a target that was never a scene pass was pinned');
  if (r._renderContexts.get(null, null, 0) === r._renderContexts.get(null, null, 1)) bad('pin: the canvas (no target) was pinned');
  const t2 = h.begin(other); h.end(t2, other, null);
  if (r._renderContexts.get(other.renderTarget, mrt, 0) !== r._renderContexts.get(other.renderTarget, mrt, 2)) bad('pin: a newer scene pass (tier change) is not pinned');
  if (r._renderContexts.get(sp.renderTarget, mrt, 1) !== compile) bad('pin: wrapping twice lost the first pin');
}
{ /* part 15: the sky's PMREM render runs with no MRT, during a warm hold, a late hold and with none */
  for (const mode of ['warm', 'late']) {
    const r = fake(), h = W.create(r), sp = pass(1), t = h.begin(sp);
    if (mode === 'late') h.end(t, sp, new Promise(() => {}));
    let seen = 'unset'; const out = W.bare(r, () => { seen = r.getMRT(); return 'env'; });
    if (seen !== null) bad(`bare (${mode} hold): the PMREM render still sees the scene pass MRT (empty WGSL OutputType)`);
    if (out !== 'env') bad(`bare (${mode} hold): the render target it returns is lost`);
    if (!on(r, sp)) bad(`bare (${mode} hold): the scene pass MRT is not back after the side render`);
    try { W.bare(r, () => { throw new Error('x'); }); } catch (e) { /* skyEnv's own catch */ }
    if (!on(r, sp)) bad(`bare (${mode} hold): the scene pass MRT is not back after a side render that threw`);
  }
  const r = fake(); let n = 0; W.bare(r, () => { n++; });
  if (n !== 1 || !isOwn(r)) bad('bare with no MRT: the side render did not run once on the own state');
}
{ /* part 16: one warm-up compiles at a time */
  const later = ms => new Promise(res => setTimeout(res, ms));
  { /* max boot: run 1 still building when maxLoad's setTier(0) starts run 2 */
    const r = fake(), h = W.create(r), q = W.queue(1000), a = pass(1), b = pass(2);
    const qa = q.enter();
    if (await qa.ready !== 'ok') bad('queue: the first warm-up waited');
    const ta = h.begin(a);
    let readA = null; const build = later(20).then(() => { readA = r.getMRT(); });
    const qb = q.enter(); let bIn = false;
    const runB = qb.ready.then(v => { bIn = true; const tb = h.begin(b); h.end(tb, b, null); return v; });
    await tick();
    if (bIn) bad('queue: a newer warm-up began while the older one was still building');
    h.end(ta, a, build); qa.leave(build);
    const vb = await runB;
    if (readA !== a.getMRT()) bad('queue: an older build read the newer warm-up\'s scene pass (targets[2] on max)');
    if (vb !== 'ok') bad('queue: the newer warm-up timed out although the older one left');
    if (!isOwn(r) || h.held()) bad('queue: the own target is not back after both warm-ups');
  }
  { /* an older warm-up that never leaves holds a newer one for ms only */
    const q = W.queue(30); q.enter();
    const t0 = Date.now(), v = await q.enter().ready;
    if (v !== 'timeout' || Date.now() - t0 > 500) bad('queue: a stuck older warm-up is not let go after ms');
  }
  { /* a waiter that was superseded frees the next one; leaving twice is harmless */
    const q = W.queue(1000), a = q.enter(), b = q.enter(), c = q.enter();
    await a.ready; a.leave(); a.leave();
    if (await b.ready !== 'ok') bad('queue: the second warm-up did not get in');
    b.leave();
    if (await c.ready !== 'ok') bad('queue: a superseded waiter did not free the next one');
  }
}

if (problems.length) { console.error('warmhold check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('warmhold check ok');
