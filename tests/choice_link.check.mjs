/* 友誼賽 choice on the play link (#1299 b2 rest, league/friendly_choice.js choiceParam / parseChoiceParam / linkChoice). Fails when
 *   - 平衡 in his own band puts a `c=` on the link, or a choice he cannot make does,
 *   - a param does not read back as the same choice, or a bad param is not refused (null),
 *   - play.html's rebuild (guildPlay rosters + linkChoice) gives another nine than the 預測 lock hashed (ui/friendly_pick.js lockGame),
 *     or other agents than applyChoice, or changes the rosters it was given or the other side,
 *   - the game play.html runs (league/friendly.js friendlyOpening) for 積極 is the 平衡 game (the preset never reached the engine),
 *     or the same link gives other bytes (rule 11).
 * Usage: node tests/choice_link.check.mjs */
import * as engine from '../engine/index.js';
import { BANDS, PRESETS, DEFAULT_CHOICE, bandOf, applyChoice, choiceParam, parseChoiceParam, linkChoice } from '../league/friendly_choice.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { guildPlay } from '../league/practice_guild.js';
import { parseFriendly, friendlyOpening } from '../league/friendly.js';
import { lineupHash } from '../league/odds.js';
import { matchupOf, whoOf, lockGame } from '../ui/friendly_pick.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('choice_link.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), commit = 'c'.repeat(40), DATE = '2026-12-01';
const PID = 'fa-1a2b3c', player = { name: 'Fay Free', kind: 'bat', ovr: 71, pos: 'SS' };

const pool = teamIds.map((t, i) => ({ kind: 'team', id: i }));
const opp = opponentForGame({ day: DATE, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
const view = freeView(PID, player), mine = { ...view, members: view.members.map(x => ({ ...x, me: true })) };
const link = friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], median: undefined, seed: 777, commit, teamIds }).link;
const m = matchupOf(link, ROSTERS), q = new URLSearchParams(link.slice(link.indexOf('?') + 1)), x = q.get('x'), a = parseFriendly(x);
if (!m || !a) { console.error('choice_link.check FAIL: no matchup'); process.exit(1); }
const who = whoOf(m, mine), sp = { slot: null, isSP: true };
if (!Number.isInteger(who.slot)) fail('test player is not in the nine');

/* nothing to carry */
for (const c of [DEFAULT_CHOICE, { band: bandOf(who.slot), ap: 'balanced' }, {}]) if (choiceParam(who, c) !== '') fail('平衡 in his band carries c=: ' + JSON.stringify(c));
if (choiceParam(who, { ap: 'power' }) !== '') fail('a batter carries a pitcher preset');
if (choiceParam({ slot: null, isSP: false }, { ap: 'patient' }) !== '') fail('a player out of the nine carries c=');
for (const s of ['', null, 'x', '0.-.patient', '3.top.power', 'p.top.control', 'p.-.patient', '3.-.balanced.1', '10.-.patient']) if (parseChoiceParam(s)) fail('bad param kept: ' + s);
if (linkChoice(guildPlay(x, q.get('m'), ROSTERS, q.get('n')).rosters, a, 'junk') !== null) fail('linkChoice kept a bad param');

/* every choice: param round trip, play.html rebuild = the lock */
const play = (ros, ag) => JSON.stringify(friendlyOpening(x, engine, ros, ag).opening.game);
const choices = [...Object.keys(BANDS).flatMap(band => Object.keys(PRESETS.bat).map(ap => ({ who, c: { band, ap } }))),
  ...Object.keys(PRESETS.pit).map(ap => ({ who: sp, c: { ap } }))];
let games = new Set(), carried = 0;
for (const { who: w, c } of choices) {
  const s = choiceParam(w, c);
  if (!s) continue;
  carried++;
  const p = parseChoiceParam(s);
  if (!p || p.who.slot !== w.slot || p.who.isSP !== w.isSP) fail(`${s}: reads back as ${JSON.stringify(p)}`);
  const gp = guildPlay(x, q.get('m'), ROSTERS, q.get('n')), before = JSON.stringify(gp.rosters);
  const r = linkChoice(gp.rosters, a, s);
  if (!r) { fail(`${s}: no rebuild`); continue; }
  if (JSON.stringify(gp.rosters) !== before) fail(`${s}: linkChoice changed the rosters it was given`);
  if (JSON.stringify(r.rosters[a.away]) !== JSON.stringify(gp.rosters[a.away])) fail(`${s}: the other side changed`);
  const lock = w.isSP ? null : lockGame(m, mine, { oppId: `team:${opp.id}`, guildId: freeGuildId(PID), date: DATE, commit }, c);
  if (lock && lineupHash(r.rosters[a.home]) !== lock.hash) fail(`${s}: play.html nine is not the locked nine`);
  if (JSON.stringify(r.agents) !== JSON.stringify(applyChoice(m, w, c).agents)) fail(`${s}: agents differ from applyChoice`);
  games.add(play(r.rosters, r.agents || undefined));
}
if (!carried) fail('no choice carried a param');
const gp0 = guildPlay(x, q.get('m'), ROSTERS, q.get('n'));
const plain = play(gp0.rosters, undefined), agg = linkChoice(gp0.rosters, a, choiceParam(who, { ap: 'aggressive' }));
if (!agg || !agg.agents) fail('積極 carries no agent set');
else {
  if (play(agg.rosters, agg.agents) === plain) fail('積極 plays the 平衡 game: the preset never reached the engine');
  if (play(agg.rosters, agg.agents) !== play(agg.rosters, agg.agents)) fail('same link, other bytes');
}
if (games.size < 2) fail('every carried choice plays the same game');

if (bad) process.exit(1);
console.log(`choice_link.check OK (${carried} choices carried, ${games.size} distinct games)`);
