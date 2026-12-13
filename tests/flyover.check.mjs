/* #1601: the opening flyover (render/flyover.js, plain Node): smooth, ends exactly on the normal camera, off switches. Usage: node tests/flyover.check.mjs */
import { flyBlend, flyWanted, FLY_S } from '../render/flyover.js';
const bad = [];
if (!(FLY_S >= 3 && FLY_S <= 5)) bad.push('length outside 3 to 5 s');
if (flyBlend(0).k !== 0 || flyBlend(0).done) bad.push('does not start at the flyover pose');
if (flyBlend(FLY_S).k !== 1 || !flyBlend(FLY_S).done || flyBlend(99).k !== 1) bad.push('does not end on the normal camera');
let prev = 0;
for (let t = 0; t <= FLY_S; t += 0.01) { const k = flyBlend(t).k; if (k < prev - 1e-12) bad.push('k not monotonic at ' + t); if (k - prev > 0.05) bad.push('k jumps at ' + t); prev = k; }
if (flyBlend(-1).k !== 0 || flyBlend(NaN).k !== 0) bad.push('bad input not clamped');
if (flyBlend(1.234).k !== flyBlend(1.234).k) bad.push('not deterministic');
if (!flyWanted({}) || flyWanted({ reduced: true }) || flyWanted({ webdriver: true }) || flyWanted({ query: '0' }) || flyWanted({ deepLink: true })) bad.push('off switches wrong');
if (bad.length) { console.error('flyover.check FAILED\n' + bad.join('\n')); process.exit(1); }
console.log('flyover.check ok');
