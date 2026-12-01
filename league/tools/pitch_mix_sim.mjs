/* #1154: what a created pitcher's pitch list does in games. Seeded, no clock: every pitcher of team 0 gets the build,
 * team 1 bats against him for G games; prints runs allowed per 9 innings (RA9, every run), K % and BB % per build.
 * Builds: one pitch (直球); three at creation (直球 滑球 曲球, the two extras CREATE.extraPitchDrop display points under
 * his stuff); three trained (all at his stuff). Usage: node league/tools/pitch_mix_sim.mjs [games=400] */
import { simGame, ROSTERS } from '../../engine/index.js';
import { pitchFactors } from '../pitch_factor.js';
import { CREATE } from '../freeagents.js';
import { ratingsOf } from '../ratings.js';

const G = Number(process.argv[2]) || 400, S = 60, D = CREATE.extraPitchDrop;
const three = ['直球', '滑球', '曲球'];
export const BUILDS = {
  factory: () => ({}),
  one: () => ({ pitches: ['直球'] }),
  'three new': () => ({ pitches: three, pitchF: pitchFactors({ 直球: S, 滑球: S - D, 曲球: S - D }, S) }),
  'three trained': () => ({ pitches: three }),
};
export function measure(build, games, from = 1) {
  const stuff = ratingsOf.raw(true, 'stuff', S);
  let r = 0, outs = 0, bf = 0, k = 0, bb = 0;
  for (let s = from; s < from + games; s++) {
    const rosters = ROSTERS.map((t, i) => (i === 0 ? { ...t, pit: t.pit.map(q => ({ ...q, stuff, ...build() })) } : t));
    for (const x of simGame(s, {}, { teams: [0, 1], rosters }).pst[0]) { r += x.r; outs += x.outs; bf += x.bf; k += x.k; bb += x.bb; }
  }
  return { ra9: 27 * r / outs, k: k / bf, bb: bb / bf };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, b] of Object.entries(BUILDS)) {
    const m = measure(b, G);
    console.log(`${name.padEnd(14)} RA9 ${m.ra9.toFixed(2)}  K% ${(m.k * 100).toFixed(1)}  BB% ${(m.bb * 100).toFixed(1)}`);
  }
}
