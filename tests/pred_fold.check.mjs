/* #1232 part 1: league/pred_fold.js (預測 hits -> 大覺醒 draws). Fails when
 *   - over 20000 secrets the own draw rate of a hit at p is not jackChance(p) (within 4 sigma), or the team draw rate not payouts teamJk,
 *   - a miss, a void game, a coach's own hit (for himself) or a member who did not play that day draws,
 *   - the same secret + day + shard does not give the same draws and the same state (rule 11), or another day gives the same r,
 *   - foldDay does not add JACKPOT_STEP (capped at ABIL_MAX) per won draw, or draws without a rollSeed or from ROLL_LAST_AGE,
 *   - part 2: foldDay draws on an off-team day (onTeam false, #1307), abilityOf maps a pick to the wrong ability (#1210 pass 2),
 *     reshapeDay moves an ability far below the cap, on a miss / void / team pick, moves the overall, or is not deterministic.
 * static.mjs runs this file. Usage: node tests/pred_fold.check.mjs */
import { jackDraws, foldDay, drawOf, COACH_ROLE, abilityOf, reshapeDay } from '../league/pred_fold.js';
import { jackChance, payouts } from '../league/predict.js';
import { JACKPOT_STEP, ABIL_MAX, ROLL_LAST_AGE, RESHAPE_STEP, POT_SLOW_BAND, overallOf } from '../league/training.js';

const problems = [];
const bad = m => problems.push(m);
const shard = {
  date: '2026-12-02', commit: 'x',
  players: { a: [{ n: 1, p: 0.2, hit: true }, { n: 2, p: 0.5, hit: false }, { n: 3, void: true }], b: [{ n: 1, p: 0.35, hit: true }], z: [{ n: 1, p: 0.5, hit: true }] },
  guilds: { g1: { played: ['a', 'b'], leader: [], coach: [{ pid: 'b', n: 1, p: 0.35 }] }, g2: { played: ['z'], leader: [], coach: [] } },
};

/* who draws what */
const a = jackDraws(7, 3, 'a', shard), b = jackDraws(7, 3, 'b', shard), c = jackDraws(7, 3, 'c', shard);
if (a.length !== 2 || a[0].src !== 'own' || a[0].n !== 1 || a[1].src !== 'team' || a[1].n !== 1) bad(`a: ${JSON.stringify(a)}`);
if (b.length !== 1 || b[0].src !== 'own') bad(`coach b draws a team draw from his own hit: ${JSON.stringify(b)}`);
if (c.length) bad('a member who did not play draws');
if (jackDraws(undefined, 3, 'a', shard).length || jackDraws(null, 3, 'a', shard).length) bad('draws without a rollSeed');
const zOnly = jackDraws(7, 3, 'z', shard);
if (zOnly.length !== 1 || zOnly[0].src !== 'own') bad('a member of another guild gets g1 coach draws');

/* rates */
const N = 20000, teamP = payouts([COACH_ROLE], 0.35).teamJk;
let own = 0, team = 0;
for (let i = 0; i < N; i++) { const d = jackDraws(1000 + i, 3, 'a', shard); own += d[0].won; team += d[1].won; }
const within = (k, q) => Math.abs(k / N - q) <= 4 * Math.sqrt(q * (1 - q) / N);
if (!within(own, jackChance(0.2))) bad(`own rate ${own / N}, want ${jackChance(0.2)}`);
if (!within(team, teamP)) bad(`team rate ${team / N}, want ${teamP}`);
if (own === 0) bad('no own draw won in 20000');
if (a[0].chance !== jackChance(0.2) || a[1].chance !== teamP) bad('chances differ from predict.js');

/* determinism and seeds */
if (JSON.stringify(jackDraws(7, 3, 'a', shard)) !== JSON.stringify(a)) bad('same input, other draws');
if (drawOf(7, 'jk', 3, 1) === drawOf(7, 'jk', 4, 1) || drawOf(7, 'jk', 3, 1) === drawOf(7, 'team', 3, 1)) bad('day or kind not in the seed');

/* foldDay: find a secret whose own draw wins */
let seed = 0;
while (!jackDraws(seed, 3, 'a', shard)[0].won) seed++;
const base = () => ({ rollSeed: seed, age0: 22, day: 3, pot: 70, wins: 0, split: { con: 50, pow: 50 } });
const s1 = base(), s2 = base(), got = foldDay(s1, 3, 'a', shard);
foldDay(s2, 3, 'a', shard);
const wonN = jackDraws(seed, 3, 'a', shard).filter(d => d.won).length;
if (got !== wonN || s1.pot !== Math.min(ABIL_MAX, 70 + wonN * JACKPOT_STEP) || s1.wins !== wonN || s1.rolls.length !== wonN) bad(`foldDay: ${JSON.stringify(s1)}`);
if (JSON.stringify(s1) !== JSON.stringify(s2)) bad('foldDay not deterministic');
const top = { ...base(), pot: ABIL_MAX - 1 };
foldDay(top, 3, 'a', shard);
if (top.pot !== ABIL_MAX) bad(`pot past ABIL_MAX: ${top.pot}`);
const old = { ...base(), age0: ROLL_LAST_AGE };
if (foldDay(old, 3, 'a', shard) !== 0 || old.pot !== 70) bad('draws at ROLL_LAST_AGE');
const npc = base(); delete npc.rollSeed;
if (foldDay(npc, 3, 'a', shard) !== 0 || npc.pot !== 70) bad('NPC draws');

/* part 2: off-team day = no draws (#1307) */
const off = base();
if (foldDay(off, 3, 'a', shard, false) !== 0 || off.pot !== 70 || off.rolls) bad('off-team day draws');
if (foldDay(base(), 3, 'a', shard, true) !== wonN) bad('onTeam true changes the draws');

/* part 2: pick -> ability */
const want = { hit: 'con', hr: 'pow', tb2: 'pow', 'k-over-5.5': 'stuff', 'ra-max-2': 'ctrl', win: null, lose: null, 'runs-over-7.5': null, 'no-hit': null, x: null };
for (const [id, k] of Object.entries(want)) if (abilityOf(id) !== k) bad(`abilityOf(${id}) = ${abilityOf(id)}, want ${k}`);
if (abilityOf(undefined) !== null) bad('abilityOf(undefined)');

/* part 2: reshape at or near the cap only, weight-neutral */
const rs = { date: 'd', commit: 'x', players: { m: [{ n: 2, p: 0.4, hit: true, id: 'hr' }, { n: 1, p: 0.6, hit: true, id: 'hit' }, { n: 3, p: 0.5, hit: false, id: 'hit' }],
  t: [{ n: 1, p: 0.5, hit: true, id: 'win' }, { n: 2, void: true }] }, guilds: {} };
const bat = pot => { const s = { pit: false, age0: 26, day: 40, pot: 0, split: { con: 40, pow: 30, eye: 10, spd: 10, arm: 10 }, abil: { con: 70, pow: 70, eye: 70, spd: 70, arm: 70 } }; s.pot = overallOf(s) + pot; return s; };
const capped = bat(0), ovr0 = overallOf(capped), moves = reshapeDay(capped, 'm', rs);
if (JSON.stringify(moves.map(m => `${m.n}${m.key}`)) !== '["1con","2pow"]' || moves.some(m => m.add !== RESHAPE_STEP)) bad(`reshape moves at the cap: ${JSON.stringify(moves)}`);
if (capped.abil.con !== 70 + RESHAPE_STEP || capped.abil.pow !== 70 + RESHAPE_STEP) bad(`reshape keys: ${JSON.stringify(capped.abil)}`);
if (overallOf(capped) !== ovr0) bad('reshape moved the overall');
const capped2 = bat(0); reshapeDay(capped2, 'm', rs);
if (JSON.stringify(capped2) !== JSON.stringify(capped)) bad('reshapeDay not deterministic');
if (!reshapeDay(bat(POT_SLOW_BAND - 1), 'm', rs).length) bad('no reshape near the cap');
const far = bat(POT_SLOW_BAND);
if (reshapeDay(far, 'm', rs).length || far.abil.con !== 70) bad('reshape below the cap band');
if (reshapeDay(bat(0), 't', rs).length || reshapeDay(bat(0), 'nobody', rs).length) bad('reshape on a team pick, void or no hits');

if (problems.length) { console.error(`pred_fold.check: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`pred_fold.check: ok (own ${own}/${N}, team ${team}/${N}, seed ${seed})`);
