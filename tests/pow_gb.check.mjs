/* #1100 part 6: pow scales a grounder's exit speed: over GAMES games, the grounders (not slow rollers) of the strongest third of batters
 * (by roster pow) leave the bat faster on average than those of the weakest third by at least MIN_GAP m/s (play.dist / play.hang),
 * and the same seed gives the same game. static.mjs runs this file. Usage: node tests/pow_gb.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS, GB_SLOW_DIST } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const GAMES = 300, MIN_GAP = 1.2;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const powOf = new Map(ROSTERS.flatMap(t => t.bat.map(b => [b.name, b.pow])));
const rows = [];
for (let s = 1; s <= GAMES; s++) {
  const g = simGame(s, {}, { teams: [s % 4, (s + 1) % 4] });
  if (s <= 2 && JSON.stringify(simGame(s, {}, { teams: [s % 4, (s + 1) % 4] }).stream) !== JSON.stringify(g.stream)) bad(`seed ${s}: two runs differ`);
  for (const e of g.ev) {
    if (e.k !== 'P' || e.r !== 'inplay' || !e.play || e.play.type !== 'GB' || e.play.foul || e.play.bunt) continue;
    const p = e.play, name = e.moves.find(m => m[0] === 0)?.[2], pow = powOf.get(name);
    if (p.res === 'out' && p.dist < GB_SLOW_DIST[0] + GB_SLOW_DIST[1]) continue; /* slow roller: own speed */
    if (pow !== undefined && p.hang > 0) rows.push({ pow, v: p.dist / p.hang });
  }
}
if (rows.length < 300) bad(`only ${rows.length} grounders: too few to check`);
else {
  rows.sort((a, b) => a.pow - b.pow);
  const n = Math.floor(rows.length / 3), mean = a => a.reduce((t, r) => t + r.v, 0) / a.length;
  const lo = mean(rows.slice(0, n)), hi = mean(rows.slice(-n));
  if (hi - lo < MIN_GAP) bad(`weak-third grounder ${lo.toFixed(1)} m/s vs strong-third ${hi.toFixed(1)} m/s: gap under ${MIN_GAP}`);
  console.log(`grounders ${rows.length}: weak third ${lo.toFixed(1)} m/s, strong third ${hi.toFixed(1)} m/s`);
}
if (errs.length) { console.error('FAIL\n' + errs.join('\n')); process.exit(1); }
console.log('ok');
