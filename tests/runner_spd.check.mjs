/* A runner already on base runs a batted ball at RUN_SPEED * runPace(his spd) (#1100 part 4): over GAMES games every
 * in-play timeline of a runner who starts on a base (not a home run) has that speed, the fastest third of runners is
 * faster than the slowest third, and the same seed gives the same game. static.mjs runs this file.
 * Usage: node tests/runner_spd.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const K = await import(pathToFileURL(path.join(ROOT, 'engine/constants.js')));
const { runPace } = await import(pathToFileURL(path.join(ROOT, 'engine/rules/field.js')));
const GAMES = 100;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const rows = [];
for (let s = 1; s <= GAMES; s++) {
  const teams = [s % 4, (s + 1) % 4], g = simGame(s, {}, { teams });
  if (s <= 2 && JSON.stringify(simGame(s, {}, { teams }).stream) !== JSON.stringify(g.stream)) bad(`seed ${s}: two runs differ`);
  const spdOf = {};
  for (const t of teams) for (const b of [...ROSTERS[t].bat, ...ROSTERS[t].bench]) spdOf[b.name] = b.spd || 1;
  for (const e of g.ev) {
    if (e.r !== 'inplay' || !e.play || e.play.res === 'HR') continue;
    for (const m of e.moves) {
      if (m[0] < 1 || !m[3] || spdOf[m[2]] === undefined) continue;
      const want = K.RUN_SPEED * runPace(spdOf[m[2]]);
      if (Math.abs(m[3].spd - want) > 1e-9) bad(`seed ${s}: ${m[2]} runs ${m[0]}->${m[1]} at ${m[3].spd}, want ${want}`);
      rows.push({ spd: spdOf[m[2]], v: m[3].spd });
    }
  }
}
if (rows.length < 200) bad(`only ${rows.length} runner moves: too few to check`);
else {
  rows.sort((a, b) => a.spd - b.spd);
  const n = Math.floor(rows.length / 3), mean = a => a.reduce((t, r) => t + r.v, 0) / a.length;
  const slow = mean(rows.slice(0, n)), fast = mean(rows.slice(-n));
  if (!(fast > slow)) bad(`fastest third runs ${fast.toFixed(3)} m/s, slowest ${slow.toFixed(3)}: not faster`);
  console.log(`runner moves ${rows.length}: slowest third ${slow.toFixed(3)} m/s, fastest ${fast.toFixed(3)} m/s`);
}
if (errs.length) { console.error('FAIL\n' + errs.join('\n')); process.exit(1); }
console.log('ok');
