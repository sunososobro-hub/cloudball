/* #1100 part 7: the same ability number drives the outcome and the picture (owner 2026-11-30). The render reads the engine stream only,
 * so a stream that differs by ability is a picture that differs by ability. Fails when
 *   - a batter with high `eye` does not chase fewer out-of-zone pitches (swing event after a pitch with inZone false) than one with low `eye`,
 *   - a defence with high `def` does not reach the ball sooner (seconds from contact to the field / catch action) than one with low `def`,
 *   - the same seed and rosters give two different streams.
 * static.mjs runs this file. Usage: node tests/ability_drive.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { simGame, ROSTERS, DEF_MIN, DEF_MAX } = await import(pathToFileURL(path.join(ROOT, 'engine/index.js')));
const GAMES = 200, EYE_LO = 0.7, EYE_HI = 1.3;
const withBat = patch => ROSTERS.map(t => ({ ...t, bat: t.bat.map(b => ({ ...b, ...patch })) }));
const play = (s, rosters) => simGame(s, {}, { teams: [s % 4, (s + 1) % 4], rosters });

function chaseRate(rosters) {
  let out = 0, chase = 0;
  for (let s = 1; s <= GAMES; s++) {
    const st = play(s, rosters).stream;
    for (let i = 0; i + 1 < st.length; i++) if (st[i].type === 'pitch' && st[i].inZone === false) { out++; if (st[i + 1].type === 'swing') chase++; }
  }
  return chase / out;
}
function reachLag(rosters) {
  let n = 0, sum = 0;
  for (let s = 1; s <= GAMES; s++) {
    const st = play(s, rosters).stream;
    for (let i = 0; i < st.length; i++) {
      if (st[i].type !== 'contact' || st[i].bunt) continue;
      for (let j = i + 1; j < st.length && st[j].t - st[i].t < 8; j++) {
        const a = st[j];
        if (a.type === 'fielder_action' && (a.action === 'field' || a.action === 'catch') && a.fielder === st[i].fielder) { sum += a.t - st[i].t - st[i].hang; n++; break; }
      }
    }
  }
  return sum / n;
}

const problems = [];
const cLo = chaseRate(withBat({ eye: EYE_LO })), cHi = chaseRate(withBat({ eye: EYE_HI }));
if (!(cHi < cLo)) problems.push(`high eye chases ${cHi.toFixed(3)} of out-of-zone pitches, low eye ${cLo.toFixed(3)}: eye does not reach the swing`);
const lLo = reachLag(withBat({ def: DEF_MIN })), lHi = reachLag(withBat({ def: DEF_MAX }));
if (!(lHi < lLo)) problems.push(`high def reaches the ball ${lHi.toFixed(3)} s after it lands, low def ${lLo.toFixed(3)} s: def does not reach the fielder`);
const a = play(7, withBat({ eye: EYE_HI })), b = play(7, withBat({ eye: EYE_HI }));
if (JSON.stringify(a.stream) !== JSON.stringify(b.stream)) problems.push('same seed and rosters, two streams');

if (problems.length) { console.log('FAIL ability_drive'); for (const p of problems) console.log('  ' + p); process.exit(1); }
console.log(`ok ability_drive: chase eye ${cHi.toFixed(3)} < ${cLo.toFixed(3)}, reach lag def ${lHi.toFixed(3)} < ${lLo.toFixed(3)} s`);
