/* #1232 part 1: league/pred_fold.js (預測 hits -> 大覺醒 draws). Fails when
 *   - over 20000 secrets the own draw rate of a hit at p is not jackChance(p) (within 4 sigma), or the team draw rate not payouts teamJk,
 *   - a miss, a void game, a coach's own hit (for himself) or a member who did not play that day draws,
 *   - the same secret + day + shard does not give the same draws and the same state (rule 11), or another day gives the same r,
 *   - foldDay does not add JACKPOT_STEP (capped at ABIL_MAX) per won draw, or draws without a rollSeed or from ROLL_LAST_AGE.
 * static.mjs runs this file. Usage: node tests/pred_fold.check.mjs */
import { jackDraws, foldDay, drawOf, COACH_ROLE } from '../league/pred_fold.js';
import { jackChance, payouts } from '../league/predict.js';
import { JACKPOT_STEP, ABIL_MAX, ROLL_LAST_AGE } from '../league/training.js';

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

if (problems.length) { console.error(`pred_fold.check: ${problems.length} problem(s)\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log(`pred_fold.check: ok (own ${own}/${N}, team ${team}/${N}, seed ${seed})`);
