/* 友誼賽 choices before the click (#1299 part b1, league/friendly_choice.js). Fails when
 *   - a preset is not a valid agent set within the pool, or spends other points than the all-neutral grid,
 *   - 平衡 in his own band does not play today's game byte for byte (same seed, no agents),
 *   - a band pick does not move him to the band's first slot, or moves anyone but him and that slot's occupant, or changes m,
 *   - a choice he cannot make (a band for a starter, an unknown preset, a player out of the nine) is kept,
 *   - the odds table does not differ between the 打法 presets, or the same choice gives other bytes (rule 11).
 * Usage: node tests/friendly_choice.check.mjs */
import * as engine from '../engine/index.js';
import { BANDS, PRESETS, DEFAULT_CHOICE, bandOf, cleanChoice, applyChoice, presetProblems } from '../league/friendly_choice.js';
import { AGENT_POOL, pointsUsed } from '../league/agentset.js';
import { computeOdds } from '../league/odds.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { matchupOf, whoOf } from '../ui/friendly_pick.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_choice.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), commit = 'c'.repeat(40), DATE = '2026-12-01', SIMS = 120;
const PID = 'fa-1a2b3c', player = { name: 'Fay Free', kind: 'bat', ovr: 71, pos: 'SS' };

/* presets */
for (const w of presetProblems()) fail('preset: ' + w);
for (const kind of Object.keys(PRESETS)) for (const [id, s] of Object.entries(PRESETS[kind])) {
  if (pointsUsed(s) !== AGENT_POOL[kind]) fail(`${kind} ${id} spends ${pointsUsed(s)} points, not ${AGENT_POOL[kind]}`);
}
if (Object.keys(PRESETS.bat).length !== 3 || Object.keys(PRESETS.pit).length !== 3) fail('not three presets per kind');
for (let s = 1; s <= 9; s++) if (!bandOf(s)) fail('slot without a band: ' + s);
if (bandOf(0) || bandOf(10)) fail('a band for a slot out of 1..9');

/* a guildless player's 友誼賽 (as tests/friendly_free.check.mjs) */
const pool = teamIds.map((t, i) => ({ kind: 'team', id: i }));
const opp = opponentForGame({ day: DATE, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
const view = freeView(PID, player);
const m = matchupOf(friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], median: undefined, seed: 0, commit, teamIds }).link, ROSTERS);
if (!m) { console.error('friendly_choice.check FAIL: no matchup'); process.exit(1); }
const who = whoOf(m, { ...view, members: view.members.map(x => ({ ...x, me: true })) });   /* the page marks his own seat */
if (!Number.isInteger(who.slot)) fail('test player is not in the nine: ' + JSON.stringify(who));
const before = JSON.stringify(m);
const names = r => r.bat.slice(0, 9).map(b => b.name);

/* 平衡 in his own band = today's game */
const SEED = 12345;
const play = x => JSON.stringify(engine.simGame(SEED, {}, { teams: [0, 1], starters: x.starters, rosters: x.rosters, ...(x.agents ? { agents: x.agents } : {}) }));
for (const c of [DEFAULT_CHOICE, { band: bandOf(who.slot), ap: 'balanced' }, {}]) {
  const a = applyChoice(m, who, c);
  if (a.agents !== null) fail('平衡 carries an agent set: ' + JSON.stringify(c));
  if (play(a) !== play(m)) fail('平衡 in his band is not today\'s game: ' + JSON.stringify(c));
}

/* bands */
for (const band of Object.keys(BANDS)) {
  const a = applyChoice(m, who, { band, ap: 'balanced' }), want = bandOf(who.slot) === band ? who.slot : BANDS[band][0];
  const got = names(a.rosters[0]).indexOf(names(m.rosters[0])[who.slot - 1]) + 1;
  if (got !== want) fail(`band ${band}: he bats ${got}, want ${want}`);
  const moved = names(a.rosters[0]).map((n, i) => n !== names(m.rosters[0])[i]).filter(Boolean).length;
  if (moved !== (want === who.slot ? 0 : 2)) fail(`band ${band}: ${moved} spots moved`);
  if (JSON.stringify(applyChoice(m, who, { band, ap: 'aggressive' })) !== JSON.stringify(applyChoice(m, who, { band, ap: 'aggressive' }))) fail('same choice, other bytes');
}
if (JSON.stringify(m) !== before) fail('applyChoice changed the matchup it was given');

/* choices he cannot make */
if (cleanChoice({ band: 'top', ap: 'power' }, who)) fail('a batter kept a pitcher preset');
if (cleanChoice({ band: 'x', ap: 'balanced' }, who)) fail('unknown band kept');
if (cleanChoice({ band: 'top', ap: 'control' }, { slot: null, isSP: true })) fail('a starter kept a band');
if (!cleanChoice({ ap: 'control' }, { slot: null, isSP: true })) fail('a starter lost his pitch preset');
if (cleanChoice({ ap: 'patient' }, { slot: null, isSP: false })) fail('a player out of the nine kept a choice');
if (applyChoice(m, { slot: null, isSP: false }, { ap: 'patient' }).agents !== null) fail('agents for a player out of the nine');

/* the starter's preset rides on his roster name */
const sp = m.rosters[0].pit[m.starters[0]];
const ap = applyChoice(m, { slot: null, isSP: true }, { ap: 'power' });
if (!ap.agents || ap.agents[sp.name] !== PRESETS.pit.power) fail('the starter preset is not keyed by his name');

/* the odds move with the 打法 */
const odds = c => { const a = applyChoice(m, who, c); return JSON.stringify(computeOdds({ engine, rosters: a.rosters, starters: a.starters, agents: a.agents, date: DATE, guildId: freeGuildId(PID), oppId: `team:${opp.id}`, sims: SIMS })); };
const base = JSON.stringify(computeOdds({ engine, rosters: m.rosters, starters: m.starters, date: DATE, guildId: freeGuildId(PID), oppId: `team:${opp.id}`, sims: SIMS }));
if (odds(DEFAULT_CHOICE) !== base) fail('平衡 odds differ from today\'s table');
const tables = Object.keys(PRESETS.bat).map(id => odds({ ap: id }));
if (new Set(tables).size !== tables.length) fail('two 打法 presets give the same odds table');
if (odds({ ap: 'aggressive' }) !== odds({ ap: 'aggressive' })) fail('same choice, other odds bytes');

if (bad) process.exit(1);
console.log('friendly_choice.check OK');
