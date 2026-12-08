/* Auto-quality guard (#1465 part 1, plain Node). render/frameguard.js is run, not read:
 *   - hitches are ignored: 60 Hz frames with a 180 ms hitch every second never shed anything (the old mean-of-90 guard dropped a tier)
 *   - sustained load sheds in order: scale .85, .7, then tuft / crowd counts .6, .35, then one tier; each step waits a fresh window
 *   - it recovers: steady 60 Hz brings the steps back one by one, and a tier the guard dropped only when allowed
 *   - a step up that is followed by a drop doubles the wait before the next step up (no flip-flop)
 *   - hold() skips frames right after a warm-up or a tier change
 *   - a stored tier expires and never survives a new build
 * static.mjs runs this file. Usage: node tests/frameguard.check.mjs */
import { GUARD, frameGuard, quantile, savedTier } from '../render/frameguard.js';

const problems = [], bad = m => { if (problems.length < 30) problems.push(m); };
/* feeds `secs` seconds of frames from frameMs(i) and returns the actions with their time */
function run(g, t, secs, frameMs, canUp = false) {
  const acts = []; let i = 0;
  for (const end = t.now + secs * 1000; t.now < end; i++) { const dt = frameMs(i); t.now += dt; const a = g.push(dt, t.now, canUp); if (a) acts.push({ ...a, at: t.now }); }
  return acts;
}
const steady = ms => () => ms;

if (quantile([1, 2, 3, 4], .75) !== 3 || quantile([5], .75) !== 5) bad('quantile');

{ /* hitches */
  const g = frameGuard(), t = { now: 0 };
  const acts = run(g, t, 60, i => (i % 60 === 59 ? 180 : 16.7));
  if (acts.length) bad(`hitch every second shed something: ${JSON.stringify(acts[0])}`);
  if (g.step !== 0) bad('hitches shed a step');
  /* what the old guard did with the same frames: mean of 90 frames */
  let old = 0, acc = 0, n = 0; for (let i = 0; i < 3600; i++) { acc += i % 60 === 59 ? 180 : 16.7; if (++n === 90) { if (acc / n > 19) old++; acc = n = 0; } }
  if (!old) bad('test premise: the old mean guard should have dropped on these frames');
}

{ /* sustained load sheds in order, then recovers */
  const g = frameGuard(), t = { now: 0 };
  const N = GUARD.STEPS.length;
  const down = run(g, t, N * (GUARD.WIN_MS + GUARD.HOLD_MS) / 1000 + 1, steady(24));
  const kinds = down.map(a => a.act === 'step' ? `${a.scale}/${a.counts}` : `t${a.dir}`);
  if (kinds.slice(0, N).join(' ') !== '0.85/1 0.7/1 0.7/0.6 0.7/0.35 t1') bad(`shed order ${kinds.join(' ')}`);
  /* the order the owner asked for: every scale step comes before any count step */
  for (let i = 1; i < N; i++) { const a = GUARD.STEPS[i - 1], b = GUARD.STEPS[i]; if (b.scale > a.scale || b.counts > a.counts) bad(`step ${i} gives something back`); if (b.counts < 1 && GUARD.STEPS.some((x, j) => j > i && x.scale < b.scale)) bad(`counts shed before scale at step ${i}`); }
  for (let i = 1; i < down.length; i++) if (down[i].at - down[i - 1].at < GUARD.WIN_MS + GUARD.HOLD_MS - 50) bad('a shed step did not wait a fresh window');
  if (down[0] && down[0].at < GUARD.WIN_MS) bad('shed before one full window');
  /* after a tier drop the scale is back at 1 */
  const g2 = frameGuard(), t2 = { now: 0 };
  run(g2, t2, GUARD.STEPS.length * (GUARD.WIN_MS + GUARD.HOLD_MS) / 1000 + .5, steady(24));
  if (g2.step !== 0) bad(`step after a tier drop ${g2.step}`);
  /* recovery: two steps down (scale .7), then steady 60 Hz */
  const g3 = frameGuard(), t3 = { now: 0 };
  run(g3, t3, 2 * (GUARD.WIN_MS + GUARD.HOLD_MS) / 1000 + .5, steady(24));
  if (g3.scale !== .7) bad(`expected scale .7 before recovery, got ${g3.scale}`);
  const early = run(g3, t3, GUARD.RECOVER_MS / 1000 - 4, steady(16.7));
  if (early.length) bad('stepped up before RECOVER_MS of headroom');
  const up = run(g3, t3, 2 * GUARD.RECOVER_MS / 1000 + 10, steady(16.7));
  if (up.map(a => a.step).join(' ') !== '1 0') bad(`recovery steps ${JSON.stringify(up)}`);
  const noTier = run(g3, t3, 60, steady(16.7), false);
  if (noTier.length) bad('tier up without canTierUp');
  const tierUp = run(g3, t3, GUARD.WIN_MS / 1000 + 1, steady(16.7), true);
  if (!(tierUp.length === 1 && tierUp[0].act === 'tier' && tierUp[0].dir === -1)) bad(`tier up ${JSON.stringify(tierUp)}`);
  if (g3.step !== GUARD.STEPS.length - 1) bad('a tier up should start the better tier at the last step');
}

{ /* flip-flop: up, then load again -> longer wait */
  const g = frameGuard(), t = { now: 0 };
  run(g, t, (GUARD.WIN_MS + GUARD.HOLD_MS) / 1000 + .5, steady(24));
  const w0 = g.wait;
  run(g, t, GUARD.RECOVER_MS / 1000 + 5, steady(16.7));
  if (g.step !== 0) bad('did not step up');
  run(g, t, GUARD.WIN_MS / 1000 + .5, steady(24));
  if (g.step !== 1) bad('did not shed again');
  if (!(g.wait === 2 * w0)) bad(`wait after a failed step up ${g.wait}, want ${2 * w0}`);
}

{ /* hold */
  const g = frameGuard(), t = { now: 0 };
  g.hold(0);
  const a = run(g, t, GUARD.HOLD_MS / 1000 - .1, steady(200));
  if (a.length) bad('acted during hold');
  /* a 5 s compile freeze right after hold counts as nothing */
  const g2 = frameGuard(), t2 = { now: 0 };
  g2.hold(0); t2.now = GUARD.HOLD_MS + 1;
  if (run(g2, t2, GUARD.WIN_MS / 1000 + .5, i => (i < 3 ? 1500 : 16.7)).length) bad('three long warm-up frames shed');
  /* too few frames in a window: not judged */
  const g3 = frameGuard(), t3 = { now: 0 };
  if (run(g3, t3, 12, steady(400)).length) bad('a window of 8 frames was judged');
}

{ /* stored tier */
  const H = 36e5, now = 100 * H;
  if (savedTier(`2@${now - H}@abc1234`, now, 'abc1234', 6 * H, 0, 3) !== 2) bad('fresh same-build tier not kept');
  if (savedTier(`2@${now - H}@abc1234`, now, 'def5678', 6 * H, 0, 3) !== 0) bad('tier survived a new build');
  if (savedTier(`2@${now - 7 * H}@abc1234`, now, 'abc1234', 6 * H, 0, 3) !== 0) bad('tier did not expire');
  if (savedTier(`2@${now - H}`, now, '', 6 * H, 0, 3) !== 2) bad('build unknown: expiry alone');
  if (savedTier('2', now, '', 6 * H, 0, 3) !== 0) bad('old plain number used');
  if (savedTier(`1@${now - H}`, now, '', 6 * H, 1, 3) !== 1 || savedTier(`5@${now - H}`, now, '', 6 * H, 0, 3) !== 0) bad('floor / max');
}

if (problems.length) { console.error('frameguard check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('frameguard check OK: hitches ignored, sheds scale .85 -> .7 -> counts .6 -> .35 -> tier, recovers with back-off, hold, stored tier expires per build');
