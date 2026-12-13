/* #1674 part 5: the crowd reacts by side (render/crowd_react.js, plain Node, over real engine games). On every frame the engine marks
 * big: a quiet frame excites nobody; a run, home run or walk-off lifts the batting side to the frame's level and leaves the other
 * side below IMP_STAND_EX (nobody stands there); an out lifts the fielding side the same way; a bench-clearing brawl lifts both.
 * Through crowd_imp.js fanPose: the favoured side's stand share rises, the other side's stays 0. static.mjs runs this file. */
import { simGame } from '../engine/index.js';
import { reactTargets, favoured, REACT_OPP, REACT_NOTABLE, REACT_HUGE } from '../render/crowd_react.js';
import { IMP_STAND_EX, fanVariant, fanPose, isStanding, gameFans } from '../render/park_looks/crowd_imp.js';
const bad = [], b = m => { if (bad.length < 20) bad.push(m); };
if (!(REACT_OPP < IMP_STAND_EX)) b(`REACT_OPP ${REACT_OPP} would stand the other side (IMP_STAND_EX ${IMP_STAND_EX})`);
const V = Array.from({ length: 600 }, (_, i) => fanVariant(i)), standing = ex => V.filter(v => isStanding(fanPose(v, ex))).length / V.length;
if (standing(REACT_OPP) !== 0) b('the unfavoured side stands');
if (!(standing(REACT_HUGE) > standing(REACT_NOTABLE) && standing(REACT_NOTABLE) > 0)) b(`stand share not rising: ${standing(REACT_NOTABLE)} / ${standing(REACT_HUGE)}`);
let n = { quiet: 0, off: 0, def: 0, both: 0, huge: 0 };
for (let seed = 1; seed <= 12; seed++) for (const e of simGame(seed, {}).ev) {
  if (!e.s0 || !e.s1) continue;
  const t = reactTargets(e), lvl = e.big > 1 ? REACT_HUGE : REACT_NOTABLE, off = e.s0.half, f = favoured(e);
  if (!e.big) { if (t[0] || t[1]) b(`seed ${seed} frame ${e.t}: quiet frame excites ${t}`); n.quiet++; continue; }
  if (e.big > 1) n.huge++;
  if (f < 0) { if (t[0] !== lvl || t[1] !== lvl) b(`seed ${seed} ${e.k}: brawl ${t}`); n.both++; continue; }
  if (t[f] !== lvl || t[1 - f] >= IMP_STAND_EX) b(`seed ${seed} ${e.k} big ${e.big}: favoured ${f} gets ${t}`);
  const runs = e.s1.sc[off] - e.s0.sc[off];
  if ((runs > 0 || e.walkoff) && f !== off) b(`seed ${seed}: a scoring frame favours the fielding side`);
  if (f === off) n.off++; else n.def++;
}
if (!n.off || !n.def) b(`games gave no frames for one side: ${JSON.stringify(n)}`);
{ const ppl = [{ wx: 0, wy: 0, wz: -30, ry: 0, k: 1, shirt: 1, team: 0 }, { wx: 1, wy: 0, wz: -30, ry: 0, k: 1, shirt: 2, team: 1 }], g = gameFans(ppl);
  if (g.side[0] !== 0 || g.side[1] !== 1) b(`gameFans side ${[...g.side]}`); }
if (bad.length) { console.error('crowd_react.check FAILED:\n' + bad.join('\n')); process.exit(1); }
console.log(`crowd_react.check ok: ${n.quiet} quiet frames silent, ${n.off} batting-side and ${n.def} fielding-side frames lift one side, ${n.both} brawl frames lift both, ${n.huge} huge; other side stays seated (${REACT_OPP} < ${IMP_STAND_EX})`);
