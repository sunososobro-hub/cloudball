/* Miss distance follows ctrl (#1100 part 2): over GAMES games, pitches out of the zone from the best-control third of pitchers
 * miss the plate's x axis by less on average than those of the worst-control third by at least MIN_RATIO, every miss stays
 * inside MISS_LIMIT, in-zone pitches stay inside ZONE_HALF_WIDTH, and the same seed gives the same game. static.mjs runs this file.
 * Usage: node tests/miss_ctrl.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const K = await import(pathToFileURL(path.join(ROOT, 'engine/constants.js')));
const GAMES = 150, MIN_RATIO = 1.08, MISS_LIMIT = K.ZONE_HALF_WIDTH + (K.MISS_X_MIN - K.ZONE_HALF_WIDTH + K.MISS_X_SPAN) * K.MISS_X_SCALE_RANGE[1] + 1e-9;
const errs = [], bad = m => { if (errs.length < 20) errs.push(m); };
const rows = [];
for (let s = 1; s <= GAMES; s++) {
  const teams = [s % 4, (s + 1) % 4], g = simGame(s, {}, { teams });
  if (s <= 2 && JSON.stringify(simGame(s, {}, { teams }).stream) !== JSON.stringify(g.stream)) bad(`seed ${s}: two runs differ`);
  for (const e of g.ev) {
    if (e.k !== 'P' || e.r === 'ibb' || e.zx === undefined) continue;
    if (e.inZ) { if (Math.abs(e.zx) > K.ZONE_HALF_WIDTH + 1e-9) bad(`seed ${s}: in-zone zx ${e.zx} too wide`); continue; }
    if (Math.abs(e.zx) <= K.ZONE_HALF_WIDTH) bad(`seed ${s}: a miss at ${e.zx} lies inside the zone width`);
    if (Math.abs(e.zx) > MISS_LIMIT) bad(`seed ${s}: miss ${e.zx} beyond ${MISS_LIMIT}`);
    const r = ROSTERS[teams[e.pit[0]]], p = [r.pit[s % K.ROTATION_SIZE], ...r.pit.filter(q => q.role !== 'SP')][e.pit[1]];   /* the engine's pitcher order (no opts.starters / opts.pen) */
    if (p) rows.push({ ctrl: p.ctrl, x: Math.abs(e.zx) });
  }
}
if (rows.length < 3000) bad(`only ${rows.length} misses: too few to check`);
else {
  rows.sort((a, b) => a.ctrl - b.ctrl);
  const n = Math.floor(rows.length / 3), mean = a => a.reduce((t, r) => t + r.x, 0) / a.length;
  const wild = mean(rows.slice(0, n)), sharp = mean(rows.slice(-n));
  if (wild / sharp < MIN_RATIO) bad(`worst-control third misses ${wild.toFixed(3)} vs best ${sharp.toFixed(3)}: ratio under ${MIN_RATIO}`);
  console.log(`misses ${rows.length}: worst-control third ${wild.toFixed(3)}, best third ${sharp.toFixed(3)}`);
}
if (errs.length) { console.error('FAIL\n' + errs.join('\n')); process.exit(1); }
console.log('ok');
