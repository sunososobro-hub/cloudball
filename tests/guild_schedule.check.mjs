/* Guild night schedule, pure (#917 part 1): league/guild_schedule.js. Fails when
 *   - a division is bigger than DIVISION_SIZE, a guild sits in two divisions, a 休賽 or dormant guild plays, or divisions are not sorted by power;
 *   - a division season (round robin + final) does not meet every pair once in the round-robin nights, or a guild plays twice in one night;
 *   - the last night of a division season is not a game of its top two; a lone guild has a game;
 *   - the same inputs (any input order) give different output, or `night` wraps wrongly.
 *   - #1308: with `teams` an active guild (lone, bye, non-finalist, any count) does not play exactly one game a night, a resting or dormant one
 *     plays, a guild meets one computer team two nights in a row, or a plan without `teams` gains a key.
 * Usage: node tests/guild_schedule.check.mjs */
import * as P from '../league/guild_schedule.js';

const problems = [], bad = m => problems.push(m);
const mk = (n, over = {}) => Array.from({ length: n }, (_, i) => ({ id: 'g' + String(i).padStart(2, '0'), power: 100 - i, ...(over[i] || {}) }));

/* divisions */
for (const n of [0, 1, 2, 7, 8, 9, 16, 17, 25]) {
  const d = P.divisionsOf(mk(n)), flat = d.flat();
  if (flat.length !== n || new Set(flat).size !== n) bad(`${n} guilds: every guild exactly once, got ${flat.length}`);
  if (d.some(x => x.length > P.DIVISION_SIZE)) bad(`${n} guilds: a division above ${P.DIVISION_SIZE}`);
  if (n >= 2 && d.some(x => x.length < 2)) bad(`${n} guilds: a lone division`);
  if (d.length !== Math.ceil(n / P.DIVISION_SIZE)) bad(`${n} guilds: ${d.length} divisions`);
  if (flat.join() !== mk(n).map(g => g.id).join()) bad(`${n} guilds: divisions are not in power order`);
}
{ const d = P.divisionsOf(mk(9)); if (d.map(x => x.length).join() !== '5,4') bad(`9 guilds split 5,4, got ${d.map(x => x.length)}`); }
/* 休賽 and dormant never play */
{ const gs = mk(6, { 1: { rest: true }, 2: { idleDays: P.DORMANT_DAYS }, 3: { idleDays: P.DORMANT_DAYS - 1 } });
  const p = P.nightPlan({ guilds: gs, night: 0 });
  if (p.rest.join() !== 'g01' || p.dormant.join() !== 'g02') bad(`rest/dormant lists wrong: ${p.rest} / ${p.dormant}`);
  if (p.divisions.flatMap(d => d.ids).join() !== 'g00,g03,g04,g05') bad('only active guilds sit in a division'); }
/* a full division season: round robin meets every pair once, then the final of the top two */
for (const n of [2, 3, 4, 5, 8]) {
  const gs = mk(n), L = P.seasonNights(n), met = new Map();
  for (let night = 0; night < L; night++) {
    const d = P.nightPlan({ guilds: gs, night, rank: ids => ids.slice().reverse() }).divisions[0], seen = new Set();
    for (const { home, away } of d.games) {
      if (seen.has(home) || seen.has(away) || home === away) bad(`n=${n} night ${night}: a guild plays twice`);
      seen.add(home); seen.add(away);
      if (d.kind === 'round') { const k = [home, away].sort().join(); met.set(k, (met.get(k) || 0) + 1); }
    }
    if (night === L - 1) {
      if (d.kind !== 'final' || d.games.length !== 1) bad(`n=${n}: last night is not one final`);
      else if (d.games[0].home !== gs[n - 1].id || d.games[0].away !== gs[n - 2].id) bad(`n=${n}: the final is not the top two of rank()`);
    } else if (d.kind !== 'round') bad(`n=${n} night ${night}: final too early`);
    if (d.games.length * 2 + d.byes.length !== n) bad(`n=${n} night ${night}: games + byes do not add up`);
  }
  if (met.size !== n * (n - 1) / 2 || [...met.values()].some(v => v !== 1)) bad(`n=${n}: round robin did not meet every pair once (${met.size} pairs)`);
  const wrap = P.nightPlan({ guilds: gs, night: L, rank: ids => ids });
  if (JSON.stringify(wrap.divisions[0].games) !== JSON.stringify(P.nightPlan({ guilds: gs, night: 0, rank: ids => ids }).divisions[0].games)) bad(`n=${n}: night ${L} does not wrap to night 0`);
}
/* a lone guild has no game; byte-stable under input order */
{ const p = P.nightPlan({ guilds: mk(1), night: 3 }); if (p.divisions[0].games.length) bad('a lone guild has a game'); }
{ const a = mk(11), b = a.slice().reverse();
  for (let night = 0; night < 12; night++) if (JSON.stringify(P.nightPlan({ guilds: a, night })) !== JSON.stringify(P.nightPlan({ guilds: b, night }))) bad(`input order changes night ${night}`); }

/* #1308 part 1: one game a night for every active guild */
{ const teams = ['t0', 't1', 't2', 't3', 't4', 't5'];
  for (const n of [1, 2, 3, 7, 8, 9, 17, 26]) {
    const gs = mk(n).concat(n > 2 ? [{ id: 'zrest', power: 50, rest: true }, { id: 'zdorm', power: 50, idleDays: 99 }] : []);
    const last = {};
    for (let night = 0; night < 20; night++) {
      const pl = P.nightPlan({ guilds: gs, night, teams, season: 3 }), count = {};
      for (const d of pl.divisions) for (const g of d.games) for (const id of [g.home, g.away]) count[id] = (count[id] || 0) + 1;
      for (const g of pl.npcGames) { count[g.guild] = (count[g.guild] || 0) + 1; if (!teams.includes(g.team)) bad(`${n} guilds night ${night}: unknown computer team ${g.team}`); }
      for (const g of mk(n)) if (count[g.id] !== 1) bad(`#1308 ${n} guilds night ${night}: ${g.id} plays ${count[g.id] || 0} games`);
      if (count.zrest || count.zdorm) bad(`#1308 ${n} guilds night ${night}: a resting or dormant guild plays`);
      const fin = pl.divisions.find(d => d.kind === 'final');
      if (fin && fin.ids.length > 2 && !fin.byes.every(id => pl.npcGames.some(g => g.guild === id))) bad(`#1308 ${n} guilds night ${night}: a non-finalist sits out the final night`);
      for (const g of pl.npcGames) { if (last[g.guild] === `${night - 1}|${g.team}`) bad(`#1308 ${g.guild}: computer team ${g.team} two nights in a row`); last[g.guild] = `${night}|${g.team}`; }
      if (JSON.stringify(pl) !== JSON.stringify(P.nightPlan({ guilds: gs.slice().reverse(), night, teams, season: 3 }))) bad(`#1308 ${n} guilds night ${night}: not deterministic`);
    }
  }
  const lone = P.nightPlan({ guilds: mk(1), night: 0, teams, season: 1 });
  if (lone.npcGames.length !== 1 || lone.npcGames[0].guild !== 'g00') bad('#1308: a lone guild does not play the computer');
  if ('npcGames' in P.nightPlan({ guilds: mk(3), night: 0 })) bad('#1308: a plan without teams gained npcGames');
  if (P.cpuTeamFor(['only'], 1, 5, 'g00') !== 'only') bad('#1308: one team in the pool must still be drawn');
  /* the draw comes from (season, night, guild): some guild gets another team in another season */
  if (mk(9).every(g => P.cpuTeamFor(teams, 1, 4, g.id) === P.cpuTeamFor(teams, 2, 4, g.id))) bad('#1308: the season does not reach the draw');
}

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('guild_schedule.check: ok');
