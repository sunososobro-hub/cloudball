/* HR distance follows pow (#1100 part 1): over GAMES games, the home runs of the strongest third of batters (by roster pow)
 * fly farther on average than those of the weakest third by at least MIN_GAP metres, every HR stays inside FB_HR_DIST, and
 * the same seed gives the same game. static.mjs runs this file. Usage: node tests/hr_dist.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS, FB_HR_DIST } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const GAMES = 300, MIN_GAP = 6;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const powOf = new Map(ROSTERS.flatMap(t => t.bat.map(b => [b.name, b.pow])));
const rows = [];
for (let s = 1; s <= GAMES; s++) {
  const g = simGame(s, {}, { teams: [s % 4, (s + 1) % 4] });
  if (s <= 2 && JSON.stringify(simGame(s, {}, { teams: [s % 4, (s + 1) % 4] }).stream) !== JSON.stringify(g.stream)) bad(`seed ${s}: two runs differ`);
  for (const e of g.ev) {
    if (e.k !== 'P' || e.r !== 'inplay' || e.play?.res !== 'HR') continue;
    const d = e.play.dist, name = e.moves.find(m => m[0] === 0)?.[2], pow = powOf.get(name);
    if (!(d >= FB_HR_DIST[0] && d <= FB_HR_DIST[0] + FB_HR_DIST[1])) bad(`seed ${s}: HR distance ${d} outside FB_HR_DIST`);
    if (pow !== undefined) rows.push({ pow, d });
  }
}
if (rows.length < 60) bad(`only ${rows.length} home runs: too few to check`);
else {
  rows.sort((a, b) => a.pow - b.pow);
  const n = Math.floor(rows.length / 3), mean = a => a.reduce((t, r) => t + r.d, 0) / a.length;
  const lo = mean(rows.slice(0, n)), hi = mean(rows.slice(-n));
  if (hi - lo < MIN_GAP) bad(`weak-third HR ${lo.toFixed(1)} m vs strong-third ${hi.toFixed(1)} m: gap under ${MIN_GAP} m`);
  console.log(`HR ${rows.length}: weak third ${lo.toFixed(1)} m, strong third ${hi.toFixed(1)} m`);
}
if (errs.length) { console.error('FAIL\n' + errs.join('\n')); process.exit(1); }
console.log('ok');
