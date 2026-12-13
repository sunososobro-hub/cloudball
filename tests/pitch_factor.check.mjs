/* #1100 part 9: league turns per-pitch display ratings into the engine's pitchF, render scales the break by pf.
 * Fails when
 *   - a pitch rated like his stuff (untrained) gets a factor, or a pitcher with no pitches / all equal gets a pitchF field (byte-identical games),
 *   - a stronger pitch does not get a factor > 1, a weaker one < 1, or the factors are not monotone in the rating,
 *   - sitePlayer drops the factor, or the engine plays a different stream for factor-carrying pitchers than for the same pitcher without,
 *   - the render break does not grow with pf (and stay unchanged without pf).
 * static.mjs runs this file. Usage: node tests/pitch_factor.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { pitchFactors } = await import(pathToFileURL(path.join(ROOT, 'league/pitch_factor.js')));
const { sitePlayer } = await import(pathToFileURL(path.join(ROOT, 'league/site_roster.js')));
const { simGame, ROSTERS } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const problems = [], S = 60;
const f = pitchFactors({ 直球: S, 滑球: 80, 曲球: 40, 變速球: S }, S);
if ('直球' in f || '變速球' in f) problems.push('a pitch rated like his stuff got a factor');
if (!(f['滑球'] > 1)) problems.push(`strong pitch factor ${f['滑球']} is not > 1`);
if (!(f['曲球'] < 1)) problems.push(`weak pitch factor ${f['曲球']} is not < 1`);
const g = pitchFactors({ a: 50, b: 70, c: 90 }, S);
if (!(g.a < g.b && g.b < g.c)) problems.push('factors are not increasing with the rating');
if (Object.keys(pitchFactors(undefined, S)).length || Object.keys(pitchFactors({ 直球: S }, S)).length) problems.push('no differing pitch must give no factor');
const row = pit => ({ name: 'x', num: 1, age: 25, role: 'P', pos: 'SP', hand: 'R', abilities: { stuff: S, ctrl: 60, arm: 60, pot: 50 }, ...(pit ? { pitches: pit } : {}) });
const plain = sitePlayer('p', row()), same = sitePlayer('p', row({ 直球: S })), rated = sitePlayer('p', row({ 直球: S, 滑球: 85 }));
if ('pitchF' in plain || 'pitchF' in same) problems.push('pitchF present without a differing pitch');
if (!rated.pitchF || !(rated.pitchF['滑球'] > 1)) problems.push('sitePlayer dropped the pitch factor');
const play = (p, s) => JSON.stringify(simGame(s, {}, { teams: [0, 1], rosters: ROSTERS.map((t, i) => (i === 0 ? { ...t, pit: t.pit.map((q, k) => (k === 0 ? { ...q, ...(p.pitchF ? { pitchF: p.pitchF } : {}) } : q)) } : t)) }).stream);
if (play(plain, 3) !== play(same, 3)) problems.push('equal pitch ratings change the stream');
const src = fs.readFileSync(path.join(ROOT, 'render/game.js'), 'utf8'), a = src.indexOf('const PITCH_BRK_IN='), b = src.indexOf('\n', src.indexOf('const pitchBreak='));
const { pitchBreak } = new Function(src.slice(a, b) + ';return{pitchBreak}')();
const base = pitchBreak('滑球', [1, 0, 0]), strong = pitchBreak('滑球', [1, 0, 0], 1.4), weak = pitchBreak('滑球', [1, 0, 0], 0.6);
if (!(Math.abs(strong[0]) > Math.abs(base[0]) && Math.abs(weak[0]) < Math.abs(base[0]))) problems.push('render break does not follow pf');
if (JSON.stringify(pitchBreak('滑球', [1, 0, 0], 1)) !== JSON.stringify(base)) problems.push('pf 1 changes the break');
if (problems.length) { console.log('FAIL pitch_factor'); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log(`ok pitch_factor: 滑球 80 x${f['滑球']}, 曲球 40 x${f['曲球']}, equal ratings byte-identical, break x1.4 ${Math.abs(strong[0]).toFixed(3)} m vs ${Math.abs(base[0]).toFixed(3)} m`);
