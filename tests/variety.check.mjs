/* #1154: a created pitcher's pitch list matters in games, both ways.
 * Fails when
 *   - a one-pitch list plays differently from a factory pitcher (variety must be exactly 1 for one pitch),
 *   - three pitches at creation (extras CREATE.extraPitchDrop under his stuff) are not worse than one pitch (RA9),
 *   - three trained pitches are not better than one, or better by more than MAX_EDGE,
 *   - #1165: a zero-day trained build plays differently from the creation build, or a season of training does not raise his stuff,
 *     or (part 3) leaves a thrown pitch with less gain than his stuff (PITCH_FOLLOW),
 *     or (part 4) an extra below his stuff does not close at least half the creation gap, or the catch-up lifts it past his stuff,
 *   - makePlayer does not start the extras lower, or sitePlayer drops the list or throws a pitch still being learned.
 * #1165: 800 games (about 8 s): at 150 the 3 % edges of the retuned VARIETY_PER_PITCH drown in seed noise.
 * Factory games stay byte-identical: run.mjs. static.mjs runs this file. Usage: node tests/variety.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { BUILDS, measure, trainedBuild, measureRole } = await import(pathToFileURL(path.join(ROOT, 'league/tools/pitch_mix_sim.mjs')));
const { makePlayer, CREATE } = await import(pathToFileURL(path.join(ROOT, 'league/freeagents.js')));
const { sitePlayer } = await import(pathToFileURL(path.join(ROOT, 'league/site_roster.js')));
const { LEARN_AT } = await import(pathToFileURL(path.join(ROOT, 'league/training.js')));
const GAMES = 800, MAX_EDGE = 0.08, problems = [];
const m = Object.fromEntries(Object.entries(BUILDS).map(([k, b]) => [k, measure(b, GAMES)]));
if (JSON.stringify(m.one) !== JSON.stringify(m.factory)) problems.push(`one pitch ${JSON.stringify(m.one)} != factory ${JSON.stringify(m.factory)}`);
if (!(m['three new'].ra9 > m.one.ra9)) problems.push(`three at creation RA9 ${m['three new'].ra9.toFixed(2)} not worse than one ${m.one.ra9.toFixed(2)}`);
if (!(m['three trained'].ra9 < m.one.ra9)) problems.push(`three trained RA9 ${m['three trained'].ra9.toFixed(2)} not better than one ${m.one.ra9.toFixed(2)}`);
if (!(m['three trained'].ra9 > m.one.ra9 * (1 - MAX_EDGE))) problems.push(`three trained beats one by more than ${MAX_EDGE * 100} %`);
const { ratingsOf } = await import(pathToFileURL(path.join(ROOT, 'league/ratings.js')));
const t0 = trainedBuild('MR', ['直球'], 0), stuff60 = ratingsOf.raw(true, 'stuff', 60);
const a0 = measureRole('MR', t0.build, 30), b0 = measureRole('MR', () => ({ stuff: stuff60, pitches: ['直球'] }), 30);
if (JSON.stringify(a0) !== JSON.stringify(b0)) problems.push(`zero-day trained ${JSON.stringify(a0)} != creation ${JSON.stringify(b0)}`);
if (!(trainedBuild('CL', ['直球', '滑球', '曲球']).abil.stuff > 60)) problems.push('a season of training did not raise stuff');
/* #1165 part 3: thrown pitches follow the stuff gain (PITCH_FOLLOW), so a season never leaves the fastball under his stuff */
for (const role of ['SP', 'CL']) { const a = trainedBuild(role, ['直球']).abil, a3 = trainedBuild(role, ['直球', '滑球', '曲球']).abil;
  if (!(a['直球'] >= a.stuff) || !(a3['直球'] >= a3.stuff)) problems.push(`${role}: trained 直球 ${a['直球'].toFixed(1)} / ${a3['直球'].toFixed(1)} under stuff ${a.stuff.toFixed(1)} / ${a3.stuff.toFixed(1)}`);
  if (!(a3['滑球'] - (60 - CREATE.extraPitchDrop) >= a3.stuff - 60)) problems.push(`${role}: trained 滑球 ${a3['滑球'].toFixed(1)} gained less than stuff ${a3.stuff.toFixed(1)}`);
  /* part 4: PITCH_CATCHUP closes the CREATE.extraPitchDrop gap (at least half in a season) but never lifts an extra past his stuff */
  const gap = a3.stuff - a3['滑球'];
  if (!(gap <= CREATE.extraPitchDrop / 2)) problems.push(`${role}: trained 滑球 ${a3['滑球'].toFixed(1)} still ${gap.toFixed(1)} under stuff ${a3.stuff.toFixed(1)}`);
  if (!(gap >= 0)) problems.push(`${role}: trained 滑球 ${a3['滑球'].toFixed(1)} past stuff ${a3.stuff.toFixed(1)}`); }
const c = { kind: 'pit', role: 'SP', throws: 'R', build: 'normal', look: { head: 0, skin: 0, hair: 0 }, points: { stuff: 66, ctrl: 66, arm: 51 }, pitches: ['直球', '滑球', '曲球'] };
let p = null; try { p = makePlayer(7, c).player; } catch (e) { problems.push('makePlayer: ' + e.message); }
if (p && JSON.stringify(p.pitches) !== JSON.stringify({ 直球: 66, 滑球: 66 - CREATE.extraPitchDrop, 曲球: 66 - CREATE.extraPitchDrop })) problems.push(`created pitches ${JSON.stringify(p && p.pitches)}`);
const row = { name: 'x', num: 1, age: 25, role: 'P', pos: 'SP', hand: 'R', abilities: { stuff: 60, ctrl: 60, arm: 60, pot: 50 }, pitches: { 直球: 60, 滑球: 45, 曲球: LEARN_AT - 1 } };
const sp = sitePlayer('p', row);
if (JSON.stringify(sp.pitches) !== JSON.stringify(['直球', '滑球'])) problems.push(`sitePlayer pitches ${JSON.stringify(sp.pitches)}`);
if (problems.length) { console.log('FAIL variety'); for (const q of problems) console.log('  ' + q); process.exit(1); }
const f = k => `${k} RA9 ${m[k].ra9.toFixed(2)} K ${(m[k].k * 100).toFixed(1)}% BB ${(m[k].bb * 100).toFixed(1)}%`;
console.log(`ok variety (${GAMES} games): ${f('one')}; ${f('three new')}; ${f('three trained')}`);
