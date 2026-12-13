/* #42: half-inning jog ends (render/brkjog.js), plain Node over real engine games. The module is run, not read:
 *   - the retiring side starts its jog off where the last pitch of the half posed it (fielderStart of that pitch), so no
 *     fielder jumps on the first frame of the break; the new side ends its jog on the spot the next pitch poses it on
 *   - those spots really differ from the break's own base state in some games (double-play depth, extra-inning runner),
 *     i.e. the check covers the case that used to jump
 *   - every new fielder, jogging from his dugout at BRK_ON_AT (game.js jog order), is on his spot before the break ends
 *   - the pregame jog (game.js preEndOf) ends on the spot the first pitch poses each fielder on, before the pregame ends
 *   - same input = same output
 * static.mjs runs this file. Usage: node tests/brkjog.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { simGame } from '../engine/index.js';
import { fielderStart, FIELDER_KEYS, FIELD_HOME } from '../engine/rules/field.js';
import { brkEnds, brkJog, BRK_JOG_SPEED, BRK_JOG_GAP, BRK_OFF_AT, BRK_ON_AT } from '../render/brkjog.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), problems = [], bad = m => { if (problems.length < 30) problems.push(m); };
const game = readFileSync(path.join(ROOT, 'render/game.js'), 'utf8');
const num = k => { const m = game.match(new RegExp('\\b' + k + '=(-?[0-9.]+)')); return m ? +m[1] : NaN; };
const C = { on: num('BRK_ON_AT'), speed: num('JOG_SPEED'), gap: num('JOG_GAP'), ix: num('INTRO_X'), iz: num('INTRO_Z') };
if (!Object.values(C).every(Number.isFinite)) bad('could not read BRK_ON_AT / JOG_SPEED / JOG_GAP / INTRO_X / INTRO_Z from game.js');
/* #1622: brkJog (measured by tests/realism/measured.mjs) uses brkjog.js's copies of the numbers game.js draws with */
if (C.on !== BRK_ON_AT || C.speed !== BRK_JOG_SPEED || C.gap !== BRK_JOG_GAP || num('BRK_OFF_AT') !== BRK_OFF_AT) bad('render/brkjog.js BRK_* constants differ from game.js JOG_SPEED / JOG_GAP / BRK_OFF_AT / BRK_ON_AT');
{ const a = brkJog(false, [0, 0], [13, 0], 1, 2), b = brkJog(false, [0, 0], [13, 0], 1, 3.01), c = brkJog(true, [0, 0], [13, 0], 1, .5), d = brkJog(true, [0, 0], [13, 0], 1, 1);
  if (Math.abs(a.x - 6.5) > 1e-9 || !a.visible || b.visible || c.visible || !d.visible || d.k !== 0) bad('brkJog: 6.5 m/s jog, leaver gone at the door, incomer drawn from t0'); }
/* game.js jogRank: farthest from home plate goes first */
const ORDER = FIELDER_KEYS.slice().sort((a, b) => Math.hypot(...FIELD_HOME[b]) - Math.hypot(...FIELD_HOME[a]));
const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
let breaks = 0, offDiffers = 0, onDiffers = 0, pres = 0;
for (let seed = 1; seed <= 60; seed++) {
  const ev = simGame(seed, {}, {}).ev;
  ev.forEach((e, i) => {
    if (e.k === 'PRE' && ev[i + 1] && ev[i + 1].s0) {/* game.js preEndOf: the opening jog ends where the first pitch poses him */
      pres++;const n = ev[i + 1].s0, dug = [(e.s0.half === 0 ? -1 : 1) * C.ix, C.iz];/* fielding side = 1 - half */
      let slowest = 0;
      FIELDER_KEYS.forEach(k => {
        const to = brkEnds(ev, i, k, fielderStart).to;
        if (!same(to, fielderStart(k, n.b, n.outs))) bad(`seed ${seed} PRE ${k}: opening jog does not end where the first pitch poses him`);
        slowest = Math.max(slowest, ORDER.indexOf(k) * C.gap + Math.hypot(to[0] - dug[0], to[1] - dug[1]) / C.speed);
      });
      if (slowest > e.d) bad(`seed ${seed} PRE: last fielder on his spot at ${slowest.toFixed(2)} s, pregame ends at ${e.d.toFixed(2)} s`);
    }
    if (e.k !== 'BRK') return;
    breaks++;
    const prev = ev[i - 1], next = ev[i + 1], dug = [(e.s0.half === 0 ? 1 : -1) * C.ix, C.iz];/* the new fielding side = old batting side */
    let slowest = 0;
    FIELDER_KEYS.forEach(k => {
      const r = brkEnds(ev, i, k, fielderStart), r2 = brkEnds(ev, i, k, fielderStart);
      if (!same(r.from, r2.from) || !same(r.to, r2.to)) bad(`seed ${seed} ev ${i} ${k}: not pure`);
      if (prev && prev.k === 'P') {
        if (!same(r.from, fielderStart(k, prev.s0.b, prev.s0.outs))) bad(`seed ${seed} ev ${i} ${k}: jog off does not start where the last pitch left him`);
        if (!same(r.from, fielderStart(k, e.s0.b, e.s0.outs))) offDiffers++;
      }
      if (next && next.s0) {
        if (!same(r.to, fielderStart(k, next.s0.b, next.s0.outs))) bad(`seed ${seed} ev ${i} ${k}: jog out does not end where the next pitch poses him`);
        if (!same(r.to, fielderStart(k, [0, 0, 0], 0))) onDiffers++;
      }
      slowest = Math.max(slowest, C.on + ORDER.indexOf(k) * C.gap + Math.hypot(r.to[0] - dug[0], r.to[1] - dug[1]) / C.speed);
    });
    if (slowest > e.d) bad(`seed ${seed} ev ${i}: last fielder on his spot at ${slowest.toFixed(2)} s, break ends at ${e.d.toFixed(2)} s`);
  });
}
if (!breaks) bad('no half-inning breaks in 60 games');
if (pres !== 60) bad(`${pres} pregame events followed by a pitch in 60 games, expected 60`);
if (!offDiffers) bad('no break where the last pitch left a fielder off his break spot: the double-play case is not covered');
if (!onDiffers) bad('no break where the next pitch poses a fielder off his home: the extra-inning runner case is not covered');
if (problems.length) { console.error('brkjog: FAIL\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`brkjog: OK (${pres} pregames, ${breaks} breaks, ${offDiffers} jog-off starts and ${onDiffers} jog-out ends away from the old spots)`);
