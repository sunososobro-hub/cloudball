/* A steal's running speed follows the runner's spd (#1100 part 3): over GAMES games every steal timeline runs at
 * STEAL_SPEED * runPace(his spd), the fastest third of stealers runs faster than the slowest third, the stolen-base
 * rate stays between MIN_SB and MAX_SB, and the same seed gives the same game. static.mjs runs this file.
 * Usage: node tests/steal_spd.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const K = await import(pathToFileURL(path.join(ROOT, 'engine/constants.js')));
const { runPace } = await import(pathToFileURL(path.join(ROOT, 'engine/rules/field.js')));
const GAMES = 150, MIN_SB = 0.55, MAX_SB = 0.95;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const rows = []; let ok = 0, tries = 0;
for (let s = 1; s <= GAMES; s++) {
  const teams = [s % 4, (s + 1) % 4], g = simGame(s, {}, { teams });
  if (s <= 2 && JSON.stringify(simGame(s, {}, { teams }).stream) !== JSON.stringify(g.stream)) bad(`seed ${s}: two runs differ`);
  const spdOf = {};
  for (const t of teams) for (const b of [...ROSTERS[t].bat, ...ROSTERS[t].bench]) spdOf[b.name] = b.spd || 1;
  for (const e of g.ev) {
    if (!e.sbGo) continue;
    const m = e.moves[0], tl = m[3], want = K.STEAL_SPEED * runPace(spdOf[m[2]] ?? 1);
    if (spdOf[m[2]] === undefined) continue;
    if (Math.abs(tl.spd - want) > 1e-9) bad(`seed ${s}: ${m[2]} steals at ${tl.spd}, want ${want}`);
    rows.push({ spd: spdOf[m[2]], v: tl.spd }); tries++; if (!e.outs.length) ok++;
  }
}
if (rows.length < 200) bad(`only ${rows.length} steals: too few to check`);
else {
  rows.sort((a, b) => a.spd - b.spd);
  const n = Math.floor(rows.length / 3), mean = a => a.reduce((t, r) => t + r.v, 0) / a.length;
  const slow = mean(rows.slice(0, n)), fast = mean(rows.slice(-n)), sb = ok / tries;
  if (!(fast > slow)) bad(`fastest third runs ${fast.toFixed(3)} m/s, slowest ${slow.toFixed(3)}: not faster`);
  if (sb < MIN_SB || sb > MAX_SB) bad(`stolen-base rate ${sb.toFixed(3)} outside ${MIN_SB}-${MAX_SB}`);
  console.log(`steals ${rows.length}: slowest third ${slow.toFixed(3)} m/s, fastest ${fast.toFixed(3)} m/s, SB rate ${sb.toFixed(3)}`);
}
if (errs.length) { console.error('FAIL\n' + errs.join('\n')); process.exit(1); }
console.log('ok');
