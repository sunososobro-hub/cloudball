/* Stat gap between overall tiers and ceilings per play style (#1101). Hand-run, deterministic, prints only; no constant is changed here.
 *
 *   node league/tools/tier_sim.mjs --stats [--players N] [--games G] [--starts S] [--kind bat|pit] [--tiers 70,80,...] [--pairs 80-89,...|all] [--steep con=1.6,pow=2]
 *   node league/tools/tier_sim.mjs --ceilings [--careers N] [--grown N]
 *
 * --stats: N created players (choiceOf of train_sim: random legal points and split) per kind and tier, each trained by league/training.js with
 *   the tier as his potential until his overall reads exactly the tier, so a tier has the ability shapes the product makes. They play engine games:
 *     batters  all 18 lineup spots of a game are test batters of mixed tiers, shuffled every round, against the factory pitchers, G games each;
 *     pitchers both starters of a game are test pitchers, against the factory lineups and with the factory bullpen, S starts each.
 *   A test player keeps the name, position and temper of the factory player whose seat he takes; only the abilities differ. The engine counts
 *   runs, not earned runs, so the pitcher line is RA9; a hit batter counts as a walk (engine stat lines). "+-" = standard error over players.
 *   gapRow: gap between two tiers, the games two single players need until the gap is Z_95 standard errors of their difference (from the
 *   measured game-to-game variance), and the measured chance that a player of the higher tier shows the better line after his G games.
 *   --steep what-if for a steeper ability-to-outcome mapping, with no engine change: each listed raw ability x of a test player is played as
 *   m (x / m) ^ e, m = the raw value of RATING_MID (the factory mean); an engine exponent e on that ability gives the same outcome chances.
 *   It also prints the factory league (untouched rosters vs the same rule on everybody), so a drift of the league rates shows.
 * --ceilings: N careers (ages 20..24) per play style and constant set: ceiling = potential + sure lift at ROLL_LAST_AGE (whole points), then
 *   `--grown` careers through trainDay to RETIRE_AGE for the peak overall. The rolls are modelled here from the set (SETS), except the set
 *   `dev`, which is league/training.js as it is (rollK, capOf). Also the seats of the day-1 一軍 below each start potential. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { simGame, ROSTERS } from '../../engine/index.js';
import { mulberry32 } from '../../engine/rng.js';
import { makePlayer } from '../freeagents.js';
import { ratingsOf, RATING_MID } from '../ratings.js';
import { RETIRE_AGE } from '../callup.js';
import { choiceOf } from './train_sim.mjs';
import { trainDay, overallOf, capOf, rollK, KEYS, POT_START, ROLL_EVERY, ROLL_LAST_AGE, DAYS_PER_SEASON, ABIL_MAX, ACTIVE_BONUS } from '../training.js';

export const SEED = 1101, TIERS = [66, 70, 72, 75, 77, 79, 80, 81, 84, 86, 89, 95, 99], PLAYERS = 2000, GAMES = DAYS_PER_SEASON, STARTS = 3;
export const Z_95 = 1.96, TRAIN_DAYS_MAX = 600, HR_PA = 600, FACTORY_GAMES = 1200;
export const PAIRS = ['80-89', '66-84', '70-75', '70-79', '72-81', '75-84', '77-86', '86-95', '89-95'];
const MATCHES = [[0, 1], [2, 3], [2, 0], [3, 1], [0, 3], [1, 2]];
const mix = (...a) => a.reduce((h, x) => Math.imul(h ^ (x >>> 0), 2654435761) >>> 0, 0x9e3779b9);
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;

/* growth state of created player i of a kind (0 batters, 1 pitchers) with that potential */
function stateOf(i, pit, pot, salt) {
  const seed = mix(SEED, salt, i, pit), made = makePlayer(seed, choiceOf(i * 2 + pit, mulberry32(seed ^ 0x5bd1e995)));
  return { pit: !!pit, age0: made.player.age, day: 0, pot, split: made.player.train, abil: Object.fromEntries(Object.keys(made.player.train).map(k => [k, made.ratings[k] ?? made.player.pitches[k]])) };
}
/* raw engine abilities of created player i once his overall reads `tier` (kept at his creation age); null when that split cannot get there */
export function tierPlayer(i, pit, tier) {
  const s = stateOf(i, pit, tier, tier), r = mulberry32(mix(SEED, i, tier, 7));
  for (let d = 0; d < TRAIN_DAYS_MAX && overallOf(s) < tier; d++) { trainDay(s, r, ACTIVE_BONUS, 0); s.day = 0; }
  if (overallOf(s) !== tier) return null;
  return Object.fromEntries(KEYS[pit ? 'pit' : 'bat'].map(k => [k, ratingsOf.raw(!!pit, k, Math.round(s.abil[k]))]));
}
export function tierPlayers(pit, tier, n) {
  const out = []; let tried = 0;
  while (out.length < n && tried < n * 20) { const p = tierPlayer(tried++, pit, tier); if (p) out.push(p); }
  return { players: out, tried };
}
export const steepen = (p, pit, exps) => (exps ? { ...p, ...Object.fromEntries(Object.entries(exps).filter(([k]) => k in p).map(([k, e]) => { const m = ratingsOf.raw(!!pit, k, RATING_MID); return [k, m * (p[k] / m) ** e]; })) } : p);
/* the factory league's rates over n games, every player steepened by exps (null = as he is) */
export function factoryRates(n, exps) {
  const rosters = ROSTERS.map(t => ({ ...t, bat: t.bat.map(p => steepen(p, 0, exps)), pit: t.pit.map(p => steepen(p, 1, exps)) })), T = { ab: 0, h: 0, hr: 0, bb: 0, k: 0, r: 0, outs: 0 };
  for (let g = 0; g < n; g++) {
    const x = simGame(mix(SEED, 55, g), {}, { teams: MATCHES[g % MATCHES.length], rosters });
    for (const l of x.stats.flat()) for (const k of ['ab', 'h', 'hr', 'bb', 'k']) T[k] += l[k];
    for (const l of x.pst.flat()) { T.r += l.r; T.outs += l.outs; }
  }
  return { avg: T.h / T.ab, obp: (T.h + T.bb) / (T.ab + T.bb), hr600: HR_PA * T.hr / (T.ab + T.bb), ra9: 27 * T.r / T.outs, k9: 27 * T.k / T.outs };
}
function shuffle(list, r) { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; }

const BAT = { avg: [l => l.h, l => l.ab], obp: [l => l.h + l.bb, l => l.ab + l.bb], hr600: [l => HR_PA * l.hr, l => l.ab + l.bb], kPct: [l => 100 * l.k, l => l.ab + l.bb] };
const PIT = { ra9: [l => 27 * l.r, l => l.outs], k9: [l => 27 * l.k, l => l.outs], bb9: [l => 27 * l.bb, l => l.outs], hr9: [l => 27 * l.hr, l => l.outs] };
export const METRICS = pit => (pit ? PIT : BAT);

/* { tier: { n, tried, rows: [per player: [line per game]] } } */
export function play(pit, tiers, players, rounds, log = () => {}, exps = null) {
  const out = {}, all = [];
  for (const t of tiers) { const m = tierPlayers(pit, t, players); out[t] = { n: m.players.length, tried: m.tried, rows: m.players.map(() => []) }; m.players.forEach((abil, i) => all.push({ t, i, abil: steepen(abil, pit, exps) })); }
  const seats = pit ? 2 : 18;
  let game = 0;
  for (let round = 0; round < rounds; round++) {
    const order = shuffle(all.slice(), mulberry32(mix(SEED, 31, pit, round)));
    for (let at = 0; at < order.length; at += seats) {
      const here = order.slice(at, at + seats), teams = MATCHES[game % MATCHES.length], seed = mix(SEED, 77, pit, game), sp = [seed % 5, (seed >>> 8) % 5];
      const rosters = ROSTERS.slice();
      teams.forEach((ti, k) => {
        const r = ROSTERS[ti];
        rosters[ti] = pit ? { ...r, pit: r.pit.map((p, j) => (j === sp[k] && here[k] ? { ...p, ...here[k].abil } : p)) }
          : { ...r, bat: r.bat.map((p, j) => (here[k * 9 + j] ? { ...p, ...here[k * 9 + j].abil } : p)) };
      });
      const g = simGame(seed, {}, { teams, starters: sp, rosters });
      here.forEach((x, j) => out[x.t].rows[x.i].push(pit ? g.pst[j][0] : g.stats[Math.floor(j / 9)][j % 9]));
      game++;
    }
    log(`round ${round + 1} of ${rounds}, ${game} games`);
  }
  return { out, games: game };
}
/* a tier's line: { metric: { v, se, gv } }; se over players (clusters), gv = one player's variance of the rate after ONE game */
export function lineOf(tier, pit) {
  const res = {};
  for (const [name, [num, den]] of Object.entries(METRICS(pit))) {
    const games = tier.rows.flat(), N = games.reduce((a, l) => a + num(l), 0), D = games.reduce((a, l) => a + den(l), 0), v = N / D, d = D / games.length;
    const per = tier.rows.map(r => r.reduce((a, l) => a + num(l) - v * den(l), 0));
    res[name] = { v, se: Math.sqrt(per.reduce((a, x) => a + x * x, 0)) / D, gv: mean(games.map(l => (num(l) - v * den(l)) ** 2)) / (d * d) };
  }
  return res;
}
const LOW_IS_GOOD = new Set(['kPct', 'ra9', 'bb9', 'hr9']);
/* gap of tier b over tier a in one metric */
export function gapRow(a, b, pit, name, la = lineOf(a, pit)[name], lb = lineOf(b, pit)[name]) {
  const d = lb.v - la.v, [num, den] = METRICS(pit)[name], sign = LOW_IS_GOOD.has(name) ? -1 : 1;
  const rate = t => t.rows.map(r => r.reduce((s, l) => s + num(l), 0) / Math.max(1, r.reduce((s, l) => s + den(l), 0)));
  const ra = rate(a), rb = rate(b); let win = 0;
  for (let i = 0; i < Math.min(ra.length, rb.length); i++) { const x = sign * (rb[i] - ra[i]); win += x > 0 ? 1 : x === 0 ? 0.5 : 0; }
  return { d, pct: 100 * d / la.v, se: Math.hypot(la.se, lb.se), games: Math.ceil(Z_95 ** 2 * (la.gv + lb.gv) / (d * d)), better: win / Math.min(ra.length, rb.length) };
}

/* ---------- ceilings ---------- */
/* one draw u per roll: u < topP = straight to ABIL_MAX, u < jackP = +step, then small +1 with rollP (at most cap, the pity-th dry roll is a win) */
const base = { lift: 5, liftDays: 56, rollP: 0.30, cap: 4, pity: 3, jackP: 0.023, topP: 0, step: 8 };
export const SETS = { dev: null, 'A8 80 +8': { ...base, start: 80 } };
/* per start: the #1098 rule as written, then two rules with a top draw whose step puts the best career with ONE 大覺醒 at ONE_JACK_TOP
 * (so 99 needs the top draw or a second 大覺醒): the #1098 lift of 5, and the lift of 10 that dev has */
const ONE_JACK_TOP = 98, TOP_P = 0.003;
for (const start of [70, 72, 75]) {
  SETS[`${start} #1098`] = { ...base, start };
  for (const lift of [5, 10]) { const step = ONE_JACK_TOP - start - lift - base.cap; SETS[`${start} lift ${lift} +${step} top`] = { ...base, start, lift, step, topP: TOP_P }; }
}
export const STYLES = { 'hands-off': () => false, '1 day in 7': d => d % 7 === 0, casual: d => d % 7 < 3, daily: () => true };

/* the hidden part of one career: { cap(), day(played, age) } */
function luck(set, secret) {
  if (!set) {
    const s = { pot: POT_START, effort: 0 };
    return { cap: () => capOf(s.pot, s.effort), day(on, age) { if (!on) return; s.effort++; if (s.effort % ROLL_EVERY === 0 && age < ROLL_LAST_AGE) s.pot = rollK(secret, s.effort / ROLL_EVERY, s.pot).pot; } };
  }
  const r = mulberry32(secret), s = { effort: 0, pot: set.start, small: 0, dry: 0 };
  return {
    cap: () => Math.min(ABIL_MAX, s.pot + set.lift * Math.min(1, s.effort / set.liftDays)),
    day(on, age) {
      if (!on) return;
      s.effort++;
      if (s.effort % ROLL_EVERY || age >= ROLL_LAST_AGE) return;
      const u = r();
      if (u < set.topP) { s.pot = ABIL_MAX; s.dry = 0; } else if (u < set.jackP) { s.pot = Math.min(ABIL_MAX, s.pot + set.step); s.dry = 0; }
      else if (u < set.jackP + set.rollP || s.dry + 1 >= set.pity) { s.dry = 0; if (s.small < set.cap) { s.small++; s.pot = Math.min(ABIL_MAX, s.pot + 1); } } else s.dry++;
    },
  };
}
export function ceiling(set, plays, i) {
  const age0 = 20 + i % 5, l = luck(set, mix(SEED, 99, i));
  for (let d = 0; d < (ROLL_LAST_AGE - age0) * DAYS_PER_SEASON; d++) l.day(plays(d), age0 + Math.floor(d / DAYS_PER_SEASON));
  return Math.floor(l.cap() + 1e-9);
}
/* peak overall of a career grown by trainDay under that ceiling (his potential is set to the ceiling of the day, effort lift 0) */
export function peak(set, plays, i) {
  const s = stateOf(i >> 1, i % 2, POT_START, 5), l = luck(set, mix(SEED, 99, i)), r = mulberry32(mix(SEED, 98, i));
  let top = 0;
  while (s.age0 + Math.floor(s.day / DAYS_PER_SEASON) < RETIRE_AGE) {
    const on = plays(s.day); l.day(on, s.age0 + Math.floor(s.day / DAYS_PER_SEASON)); s.pot = l.cap(); s.effort = 0;
    trainDay(s, r, on ? ACTIVE_BONUS : 0, 0); top = Math.max(top, overallOf(s));
  }
  return top;
}
export function summary(list) {
  const s = [...list].sort((a, b) => a - b), q = x => s[Math.max(0, Math.ceil(x * s.length) - 1)], share = t => s.filter(x => x >= t).length / s.length;
  return { p10: q(0.1), p50: q(0.5), p90: q(0.9), mean: mean(s), s90: share(90), s95: share(95), s99: share(99) };
}

const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? Number(process.argv[i + 1]) : dflt; };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const f = (x, d) => x.toFixed(d), D = { avg: 3, obp: 3, hr600: 1, kPct: 1, ra9: 2, k9: 2, bb9: 2, hr9: 2 };
  if (process.argv.includes('--stats')) {
    const i = process.argv.indexOf('--tiers'), tiers = i > 0 ? process.argv[i + 1].split(',').map(Number) : TIERS, n = arg('--players', PLAYERS);
    const st = process.argv.indexOf('--steep'), exps = st > 0 ? Object.fromEntries(process.argv[st + 1].split(',').map(x => x.split('=')).map(([k, e]) => [k, Number(e)])) : null;
    if (exps) for (const [name, e] of [['factory league', null], [`factory league ${JSON.stringify(exps)}`, exps]]) console.log(name, Object.entries(factoryRates(FACTORY_GAMES, e)).map(([k, v]) => `${k} ${f(v, D[k])}`).join('  '));
    const kind = process.argv.includes('--kind') ? process.argv[process.argv.indexOf('--kind') + 1] : null;
    for (const pit of [0, 1]) if (!kind || kind === (pit ? 'pit' : 'bat')) {
      const rounds = pit ? arg('--starts', STARTS) : arg('--games', GAMES), { out, games } = play(pit, tiers, n, rounds, m => console.error(m), exps);
      const names = Object.keys(METRICS(pit)), lines = Object.fromEntries(tiers.map(t => [t, lineOf(out[t], pit)]));
      console.log(`\n${pit ? 'pitchers (starters)' : 'batters'}: ${n} players per tier, ${rounds} ${pit ? 'starts' : 'games'} each, ${games} games, seed ${SEED}`);
      console.log(`| tier | players (tried) | ${names.join(' | ')} |\n|---|---|${names.map(() => '---|').join('')}`);
      for (const t of tiers) console.log(`| ${t} | ${out[t].n} (${out[t].tried}) | ${names.map(k => `${f(lines[t][k].v, D[k])} +-${f(lines[t][k].se, D[k] + 1)}`).join(' | ')} |`);
      console.log(`\n| gap | ${names.map(k => `${k}: gap, %, games, better`).join(' | ')} |\n|---|${names.map(() => '---|').join('')}`);
      const j = process.argv.indexOf('--pairs'), want = j > 0 ? process.argv[j + 1].split(',') : PAIRS;
      tiers.forEach((a, x) => tiers.slice(x + 1).filter(b => want[0] === 'all' || want.includes(`${a}-${b}`)).forEach(b => console.log(`| ${a} -> ${b} | ${names.map(k => { const g = gapRow(out[a], out[b], pit, k, lines[a][k], lines[b][k]); return `${g.d > 0 ? '+' : ''}${f(g.d, D[k])}, ${f(g.pct, 0)} %, ${g.games}, ${f(100 * g.better, 0)} %`; }).join(' | ')} |`)));
    }
  } else if (process.argv.includes('--ceilings')) {
    const n = arg('--careers', 50000), grown = arg('--grown', 300), pc = x => `${f(100 * x, 2)} %`;
    console.log(`ceilings: ${n} careers per row, peak overall from ${grown} grown careers, seed ${SEED}\n| set | style | ceiling p10 / 50 / 90 (mean) | >= 90 | >= 95 | 99 | peak overall p10 / 50 / 90 |\n|---|---|---|---|---|---|---|`);
    const only = process.argv.includes('--set') ? process.argv[process.argv.indexOf('--set') + 1] : null;
    for (const [name, set] of Object.entries(SETS)) if (!only || name === only) for (const [style, plays] of Object.entries(STYLES)) {
      const c = summary(Array.from({ length: n }, (_, i) => ceiling(set, plays, i))), g = grown ? summary(Array.from({ length: grown }, (_, i) => peak(set, plays, i))) : null;
      console.log(`| ${name} | ${style} | ${c.p10} / ${c.p50} / ${c.p90} (${f(c.mean, 1)}) | ${pc(c.s90)} | ${pc(c.s95)} | ${pc(c.s99)} | ${g ? `${g.p10} / ${g.p50} / ${g.p90}` : '-'} |`);
    }
    const all = Object.values(JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../site/players.json'), 'utf8')));
    const rows = { '一軍': all.filter(p => p.tier === 1), '二軍': all.filter(p => p.tier === 2), '自由市場': all.filter(p => p.tier === 3) };
    console.log('\n| NPC | n | max ceiling | ' + [66, 70, 72, 75, 80].map(t => `below ${t} now / at full growth`).join(' | ') + ' |\n|---|---|---|---|---|---|---|---|');
    for (const [k, l] of Object.entries(rows)) { const top = p => Math.max(p.overall, p.abilities.pot);
      console.log(`| ${k} | ${l.length} | ${Math.max(...l.map(top))} | ${[66, 70, 72, 75, 80].map(t => `${l.filter(p => p.overall < t).length} / ${l.filter(p => top(p) < t).length}`).join(' | ')} |`); }
  } else console.log('usage: --stats or --ceilings (see the top of the file)');
}
