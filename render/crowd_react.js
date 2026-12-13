/* #1674 part 5: the crowd reacts to the play, by side. Pure and display only (rules 10, 12, 15): it reads the finished frame `e`
 * (s0 / s1 snapshots, big) and says how excited each side's fans are. Side = the team slot a fan's seat belongs to (0 / 1, the same
 * index as `s.half`). The fans of the team the play favours get the frame's full level; the other side stays below IMP_STAND_EX
 * (crowd_imp.js), so nobody there stands. Runs, a home run, a walk-off or a steal that works favour the batting side; an out
 * (strike-out, double play, caught stealing, pickoff, the third out) favours the fielding side; a bench-clearing brawl lifts both. */
export const REACT_OPP = .2, REACT_NOTABLE = .6, REACT_HUGE = 1;
export function favoured(e) {
  if (!e || !e.s0 || !e.s1) return -1;
  const off = e.s0.half, runs = e.s1.sc[off] - e.s0.sc[off];
  if (e.k === 'BENCH') return -1;
  if (runs > 0 || e.walkoff || e.r === 'home_run') return off;
  if (e.s1.outs !== e.s0.outs || e.s1.half !== e.s0.half || e.s1.inn !== e.s0.inn) return 1 - off;
  return off;
}
/* Target excitement [side 0, side 1] for frame e: 0 for a quiet frame. */
export function reactTargets(e) {
  const lvl = !e || !e.big ? 0 : e.big > 1 ? REACT_HUGE : REACT_NOTABLE;
  if (!lvl) return [0, 0];
  const f = favoured(e);
  if (f < 0) return [lvl, lvl];
  return f === 0 ? [lvl, Math.min(lvl, REACT_OPP)] : [Math.min(lvl, REACT_OPP), lvl];
}
