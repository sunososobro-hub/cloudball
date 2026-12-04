/* #1154: what a created pitcher's pitch list does in games. Seeded, no clock: every pitcher of team 0 gets the build,
 * team 1 bats against him for G games; prints runs allowed per 9 innings (RA9, every run), K % and BB % per build.
 * Builds: one pitch (直球); three at creation (直球 滑球 曲球, the two extras CREATE.extraPitchDrop display points under
 * his stuff); three trained (all at his stuff). Usage: node league/tools/pitch_mix_sim.mjs [games=400]
 * #1165: then per role (SP, MR, RP, CL) a created one-pitch and three-pitch pitcher at creation and after TRAIN_DAYS of
 * league/training.js (the role's defaultSplit, hands-off, same RNG seed for both builds). Roles only change the training
 * split; the engine uses a pitcher as a starter (SP: the starter's line) or a reliever (the others: every reliever's line). */
import { simGame, ROSTERS } from '../../engine/index.js';
import { pitchFactors } from '../pitch_factor.js';
import { CREATE } from '../freeagents.js';
import { ratingsOf } from '../ratings.js';
import { defaultSplit, trainDay, DAYS_PER_SEASON, POT_START } from '../training.js';
import { mulberry32 } from '../../engine/rng.js';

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

/* #1165: the training run. A created pitcher with every ability at S (pitches as at creation), age TRAIN_AGE,
 * potential TRAIN_POT (every created player starts at POT_START, #1092; hands-off = no 覺醒 rolls), TRAIN_DAYS (one season) hands-off. */
export const ROLES = ['SP', 'MR', 'RP', 'CL'], TRAIN_AGE = 22, TRAIN_POT = POT_START, TRAIN_DAYS = DAYS_PER_SEASON, TRAIN_SEED = 1165;
export function trained(role, pitches, days = TRAIN_DAYS) {
  const abil = { stuff: S, ctrl: S, arm: S, ...Object.fromEntries(pitches.map((n, i) => [n, i ? S - D : S])) };
  const st = { pit: true, age0: TRAIN_AGE, day: 0, pot: TRAIN_POT, split: defaultSplit('pit', role, pitches), abil }, r = mulberry32(TRAIN_SEED);
  for (let d = 0; d < days; d++) trainDay(st, r, 0);
  return st.abil;
}
/* a build from trained abilities: stuff at its trained value, ctrl / arm scaled from each roster pitcher's own by the
 * trained gain (so creation keeps the roster's ctrl / arm, like BUILDS), pitch factors against the trained stuff */
export function trainedBuild(role, pitches, days = TRAIN_DAYS) {
  const a = trained(role, pitches, days), raw = (k, v) => ratingsOf.raw(true, k, v);
  const stuffD = Math.round(a.stuff), stuff = raw('stuff', stuffD);
  const pitchF = pitchFactors(Object.fromEntries(pitches.map(n => [n, Math.round(a[n])])), stuffD);
  const gain = k => raw(k, Math.round(a[k])) / raw(k, S);
  return { abil: a, build: q => ({ stuff, ctrl: q.ctrl * gain('ctrl'), arm: q.arm * gain('arm'), pitches, pitchF }) };
}
/* RA9 / K / BB of team 0's starter (SP) or relievers (other roles) when every team-0 pitcher gets build(q) */
export function measureRole(role, build, games, from = 1) {
  let r = 0, outs = 0, bf = 0, k = 0, bb = 0;
  for (let s = from; s < from + games; s++) {
    const rosters = ROSTERS.map((t, i) => (i === 0 ? { ...t, pit: t.pit.map(q => ({ ...q, ...build(q) })) } : t));
    const lines = simGame(s, {}, { teams: [0, 1], rosters }).pst[0];
    for (const x of role === 'SP' ? lines.slice(0, 1) : lines.slice(1)) { r += x.r; outs += x.outs; bf += x.bf; k += x.k; bb += x.bb; }
  }
  return { ra9: 27 * r / outs, k: k / bf, bb: bb / bf };
}
export function roleTable(games, days = TRAIN_DAYS) {
  const stuff = ratingsOf.raw(true, 'stuff', S), one = ['直球'];
  const atCreation = { one: () => ({ stuff, pitches: one }), three: () => ({ stuff, pitches: three, pitchF: pitchFactors({ 直球: S, 滑球: S - D, 曲球: S - D }, S) }) };
  return Object.fromEntries(ROLES.map(role => {
    const t1 = trainedBuild(role, one, days), t3 = trainedBuild(role, three, days);
    return [role, {
      new1: measureRole(role, atCreation.one, games), new3: measureRole(role, atCreation.three, games),
      tr1: measureRole(role, t1.build, games), tr3: measureRole(role, t3.build, games), abil1: t1.abil, abil3: t3.abil,
    }];
  }));
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, b] of Object.entries(BUILDS)) {
    const m = measure(b, G);
    console.log(`${name.padEnd(14)} RA9 ${m.ra9.toFixed(2)}  K% ${(m.k * 100).toFixed(1)}  BB% ${(m.bb * 100).toFixed(1)}`);
  }
  const fm = m => `RA9 ${m.ra9.toFixed(2)} K% ${(m.k * 100).toFixed(1)} BB% ${(m.bb * 100).toFixed(1)}`;
  const fa = a => Object.entries(a).map(([k, v]) => `${k} ${Math.round(v)}`).join(' ');
  console.log(`\nper role (#1165): created stuff/ctrl/arm ${S}, age ${TRAIN_AGE}, pot ${TRAIN_POT}, ${TRAIN_DAYS} training days, ${G} games`);
  for (const [role, x] of Object.entries(roleTable(G))) {
    const pct = (a, b) => `${((a.ra9 / b.ra9 - 1) * 100).toFixed(1)} %`;
    console.log(`${role} new   1: ${fm(x.new1)} | 3: ${fm(x.new3)} | 3 vs 1 ${pct(x.new3, x.new1)}`);
    console.log(`${role} train 1: ${fm(x.tr1)} | 3: ${fm(x.tr3)} | 3 vs 1 ${pct(x.tr3, x.tr1)}`);
    console.log(`${role} abil  1: ${fa(x.abil1)} | 3: ${fa(x.abil3)}`);
  }
}
