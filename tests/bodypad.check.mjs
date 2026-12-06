/* #1409 part 1: the 身形 pad. Same budget at every pad position, inside floor / cap, 綜合 at most OVR_SLACK above the even spread;
 * light = faster, heavy = more power; a nudge keeps the sum, stays inside base +- NUDGE_MAX and never lifts 綜合 past the slack. */
import { CREATE } from '../league/freeagents.js';
import { overallOfPoints } from '../league/needs.js';
import { bodyProblems, baseSpread, bodyOfPad, padOfBody, nudge, NUDGE_MAX, OVR_SLACK } from '../league/bodypad.js';
let bad = 0; const fail = m => { bad++; console.error('FAIL', m); };
const KEYS = { bat: ['con', 'pow', 'eye', 'spd', 'arm', 'def'], pit: ['stuff', 'ctrl', 'arm'] };
const sum = p => Object.values(p).reduce((t, v) => t + v, 0);
for (const kind of ['bat', 'pit']) {
  const keys = KEYS[kind], budget = CREATE.budget[kind] + (kind === 'bat' ? CREATE.defBudget : 0), even = baseSpread(kind, keys, 0.5, 0.5), ceil = overallOfPoints(kind, even) + OVR_SLACK;
  for (let w = 0; w <= 1.001; w += 0.25) for (let h = 0; h <= 1.001; h += 0.25) {
    const b = baseSpread(kind, keys, w, h);
    if (sum(b) !== budget) fail(`${kind} ${w},${h}: sum ${sum(b)} != ${budget}`);
    for (const k of keys) if (b[k] < CREATE.floor || b[k] > CREATE.cap[kind]) fail(`${kind} ${w},${h}: ${k}=${b[k]} outside floor/cap`);
    if (overallOfPoints(kind, b) > ceil) fail(`${kind} ${w},${h}: 綜合 ${overallOfPoints(kind, b)} > ${ceil}`);
    const nb = bodyOfPad(w, h), s3 = nb.body.slim + nb.body.power + nb.body.heavy;
    if (s3 > CREATE.bodyMax || nb.ht < CREATE.htRange[0] || nb.ht > CREATE.htRange[1]) fail(`${kind} ${w},${h}: body/height outside the creation limits`);
  }
  const light = baseSpread(kind, keys, 0, 0.5), heavy = baseSpread(kind, keys, 1, 0.5);
  if (kind === 'bat' && !(light.spd > heavy.spd && heavy.pow > light.pow)) fail('bat: light must be faster, heavy more powerful');
  if (kind === 'pit' && !(heavy.stuff > light.stuff && light.ctrl > heavy.ctrl)) fail('pit: heavy more stuff, light better control');
  const base = baseSpread(kind, keys, 0.2, 0.7), k = keys[0];
  for (const want of [base[k] + 99, base[k] - 99, base[k] + 2]) {
    const n = nudge(kind, base, base, k, want);
    if (sum(n) !== sum(base)) fail(`${kind} nudge ${want}: sum moved`);
    for (const x of keys) if (Math.abs(n[x] - base[x]) > NUDGE_MAX || n[x] < CREATE.floor || n[x] > CREATE.cap[kind]) fail(`${kind} nudge ${want}: ${x}=${n[x]} out of bounds`);
    if (overallOfPoints(kind, n) > overallOfPoints(kind, base) + OVR_SLACK) fail(`${kind} nudge ${want}: 綜合 lifted`);
  }
}
const p = padOfBody(bodyOfPad(0.25, 0.5).body, bodyOfPad(0.25, 0.5).ht); if (Math.abs(p.w - 0.25) > 0.02 || Math.abs(p.h - 0.5) > 0.03) fail(`pad round trip: ${JSON.stringify(p)}`);
/* #1409 part 2: the server's judge. Pad points pass (also nudged); a spread the body cannot make, or a lifted 綜合, does not; a preset build is not judged */
for (const kind of ['bat', 'pit']) {
  const keys = KEYS[kind], { body, ht } = bodyOfPad(0.1, 0.9), pad = padOfBody(body, ht), base = baseSpread(kind, keys, pad.w, pad.h);
  const mk = points => ({ kind, body, ht, points });
  if (bodyProblems(mk(base)).length) fail(`${kind}: base spread refused: ${bodyProblems(mk(base))}`);
  const n = nudge(kind, base, base, keys[0], base[keys[0]] + 3); if (bodyProblems(mk(n)).length) fail(`${kind}: nudged spread refused: ${bodyProblems(mk(n))}`);
  const far = { ...base, [keys[0]]: base[keys[0]] + 8, [keys[1]]: base[keys[1]] - 8 }; if (!bodyProblems(mk(far)).length) fail(`${kind}: a spread 8 points off the body's base passed`);
  const all = Object.fromEntries(keys.map(k => [k, CREATE.floor])); all[keys[0]] = sum(base) - CREATE.floor * (keys.length - 1);
  if (!bodyProblems(mk(all)).length) fail(`${kind}: a one-ability spread passed`);
  if (bodyProblems({ kind, build: 'normal', points: far }).length) fail(`${kind}: a build without a body was judged`);
}
if (!bad) console.log('OK body pad (budget kept, floor/cap, 綜合 slack, light=speed heavy=power, nudges zero-sum)'); else process.exit(1);
