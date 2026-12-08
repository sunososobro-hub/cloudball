/* #1100 part 8: a pitch's own rating drives the outcome (owner 2026-11-30: what the animation shows must match the ability).
 * The league turns each pitch rating into `pitchF` { name: factor } on the pitcher; the engine hits the thrown pitch against stuff * factor.
 * Fails when
 *   - a pitcher with pitchF all 1 (or none) does not give the byte-identical stream of the same pitcher without it,
 *   - a strong pitch factor does not give fewer hits per PA than a weak one (the same seeds),
 *   - the pitch event carries no `pf` when the factor is not 1.
 * static.mjs runs this file. Usage: node tests/pitch_rating.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS, PITCH_TYPES } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const GAMES = 150, names = PITCH_TYPES.map(t => t[0]);
const withF = f => ROSTERS.map(t => ({ ...t, pit: t.pit.map(p => ({ ...p, pitchF: Object.fromEntries(names.map(n => [n, f])) })) }));
const play = (s, rosters) => simGame(s, {}, { teams: [s % 4, (s + 1) % 4], rosters });
const hitRate = rosters => {
  let pa = 0, hit = 0, pf = 0, pitches = 0;
  for (let s = 1; s <= GAMES; s++) for (const x of play(s, rosters).stream) {
    if (x.type === 'pitch') { pitches++; if (x.pf !== undefined) pf++; }
    if (x.type === 'pa_end') pa++;
    if (x.type === 'pa_end' && ['single', 'infield_single', 'double', 'triple', 'home_run'].includes(x.result)) hit++;
  }
  return { rate: hit / pa, pf, pitches };
};
const problems = [];
const s0 = JSON.stringify(play(5, ROSTERS).stream), s1 = JSON.stringify(play(5, withF(1)).stream);
if (s0 !== s1) problems.push('pitchF all 1 changes the stream (must be byte-identical)');
const lo = hitRate(withF(0.6)), hi = hitRate(withF(1.4)), one = hitRate(withF(1));
if (!(hi.rate < lo.rate)) problems.push(`strong pitches (x1.4) give ${hi.rate.toFixed(3)} hits per PA, weak (x0.6) ${lo.rate.toFixed(3)}: the pitch rating does not reach the outcome`);
if (!(lo.pf === lo.pitches && hi.pf === hi.pitches)) problems.push('pitch events miss pf when the factor is not 1');
if (one.pf !== 0) problems.push('pitch events carry pf at factor 1');
if (problems.length) { console.log('FAIL pitch_rating'); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log(`ok pitch_rating: hits per PA x1.4 ${hi.rate.toFixed(3)} < x0.6 ${lo.rate.toFixed(3)}, x1 byte-identical`);
