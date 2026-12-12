/* Guard for the scoreboard animation plan (#1571, ui/bug_anim.js). Runs the real script.
 * Fails when: a run does not roll the scoring team's number only; an inning or half change does not wipe; the first draw or a draw
 * right after a seek (prev null) animates; prefers-reduced-motion animates; the timings leave the issue's limits (roll 0.6 s, wipe 1 s);
 * play.html lacks the script tag, the keyframes, the reduced-motion rule, or game.js forgets to clear bugPrev in seekTo.
 * Usage: node tests/bug_anim.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);
const rd = f => readFileSync(path.join(ROOT, f), 'utf8');
const ctx = { window: {} }; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(rd('ui/bug_anim.js'), ctx);
const B = ctx.BUGANIM;
if (!B) bad('window.BUGANIM missing');
else {
  const a = { sc: [1, 2], inn: 3, half: 0 }, same = () => JSON.stringify(B.plan(a, { ...a, sc: [...a.sc] }, false));
  if (same() !== JSON.stringify({ roll: [false, false], wipe: false })) bad('no change must not animate: ' + same());
  let p = B.plan(a, { sc: [2, 2], inn: 3, half: 0 }, false);
  if (!p.roll[0] || p.roll[1] || p.wipe) bad('away run: roll away only, no wipe: ' + JSON.stringify(p));
  p = B.plan(a, { sc: [1, 5], inn: 3, half: 0 }, false);
  if (p.roll[0] || !p.roll[1]) bad('home runs: roll home only: ' + JSON.stringify(p));
  p = B.plan(a, { sc: [1, 2], inn: 3, half: 1 }, false);
  if (!p.wipe || p.roll.some(Boolean)) bad('half change: wipe only: ' + JSON.stringify(p));
  p = B.plan(a, { sc: [1, 2], inn: 4, half: 0 }, false);
  if (!p.wipe) bad('inning change must wipe');
  p = B.plan(null, { sc: [4, 4], inn: 9, half: 1 }, false);
  if (p.wipe || p.roll.some(Boolean)) bad('prev null (first draw / after a seek) must not animate');
  p = B.plan(a, { sc: [3, 3], inn: 4, half: 1 }, true);
  if (p.wipe || p.roll.some(Boolean)) bad('reduced motion must not animate');
  p = B.plan({ sc: [3, 3], inn: 4, half: 1 }, { sc: [0, 0], inn: 1, half: 0 }, false);
  if (p.roll.some(Boolean)) bad('a score going down (new game) must not roll');
  if (!(B.ROLL_MS > 0 && B.ROLL_MS <= 600)) bad('roll must take <= 0.6 s: ' + B.ROLL_MS);
  if (!(B.WIPE_MS > 0 && B.WIPE_MS < 1000)) bad('wipe must take < 1 s: ' + B.WIPE_MS);
}
const html = rd('play.html'), game = rd('render/game.js');
if (!/<script src="ui\/bug_anim\.js"><\/script>/.test(html)) bad('play.html lacks the bug_anim.js script tag');
if (!/@keyframes scRoll/.test(html) || !/@keyframes bugWipe/.test(html)) bad('play.html lacks the keyframes');
if (!/prefers-reduced-motion:reduce\)\{#bug \.tm \.sc\.roll,#bug\.wipe::after\{animation:none\}/.test(html)) bad('play.html lacks the reduced-motion rule');
if (!/\.sc\.roll\{[^}]*animation:scRoll \.45s/.test(html) || !/#bug\.wipe::after\{[^}]*animation:bugWipe \.8s/.test(html)) bad('CSS durations do not match ROLL_MS / WIPE_MS');
if (!/function seekTo\([^)]*\)\{[^\n]*bugPrev=null/.test(game)) bad('seekTo must clear bugPrev so a jump never animates');
if (problems.length) { console.error('bug_anim check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('bug_anim check ok');
