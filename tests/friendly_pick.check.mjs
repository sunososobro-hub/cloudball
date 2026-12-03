/* ui/friendly_pick.js (#1207 part 2): the game link of the 友誼賽 box -> the two rosters + starters the odds need, and who the picker is.
 * Fails when: a link with a guild side does not seat the guild's members (his batter is not in mine.bat); the computer opponent is not
 * rosters[away]; the starters are not [mine home SP, their away SP]; a bad link gives a matchup; whoOf misses his batting slot, the SP,
 * the 領隊 / 總教練 roles, or finds a slot for someone who does not play; the input is changed. */
import { matchupOf, whoOf, pickBody, lockGame } from '../ui/friendly_pick.js';
import { lineupHash } from '../league/odds.js';
import { cleanPick } from '../functions/lib/agents.js';
import { practiceLink } from '../league/practice_guild.js';
import { ROSTERS } from '../league/players.js';
import { SAMPLE_ODDS, mirrorOdds } from '../ui/sample-api.js';
import { pickChoices } from '../ui/pick_box.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_pick.check FAIL: ' + m); };

const bat = ROSTERS[1].bat[3], members = [
  { player: { name: 'Ann Tester', kind: 'bat', pos: bat.pos, ovr: 77 } },
  { player: { name: 'Bo Tester', kind: 'pit', pos: 'SP', ovr: 70 } },
];
const r = practiceLink({ members, base: 1, opp: 2, sp: 1, seed: 7, commit: 'a'.repeat(40) });
if (!r.link) fail('practiceLink gave no link: ' + JSON.stringify(r));
const m = matchupOf(r.link, ROSTERS);
if (!m) fail('matchupOf did not parse its own link');
else {
  const [mine, theirs] = m.rosters;
  if (!mine.bat.some(b => b.name === 'Ann Tester')) fail('his batter is not seated in mine');
  if (JSON.stringify(theirs) !== JSON.stringify(ROSTERS[2])) fail('the computer opponent is not the factory roster of its team');
  if (m.starters.length !== 2 || m.starters[0] !== 1 || m.starters[1] !== 0) fail('starters ' + JSON.stringify(m.starters) + ', want [1, 0]');
  const view = { members: [{ me: true, leader: true, coach: true, player: members[0].player }, { player: members[1].player }] };
  const snap = JSON.stringify(view), w = whoOf(m, view);
  if (!(w.slot >= 1 && w.slot <= 9)) fail('his batting slot is ' + w.slot);
  if (m.rosters[0].bat[w.slot - 1].name !== 'Ann Tester') fail('slot does not point at him');
  if (w.isSP) fail('a batter is not the SP');
  if (w.roles.join() !== '領隊,總教練') fail('roles ' + w.roles.join());
  if (JSON.stringify(view) !== snap) fail('whoOf changed its input');
  const wp = whoOf(m, { members: [{ me: true, player: members[1].player }] });
  if (wp.slot !== null || wp.roles.length) fail('pitcher: ' + JSON.stringify(wp));
  if (!wp.isSP && m.rosters[0].pit[m.starters[0]].name === 'Bo Tester') fail('the starting pitcher is not found');
  const none = whoOf(m, { members: [{ me: true, player: { name: 'Nobody Else', kind: 'bat', pos: 'C', ovr: 50 } }] });
  if (none.slot !== null || none.isSP) fail('someone who does not play got a slot');
  const watcher = whoOf(m, { members: [{ player: members[0].player }] });
  if (watcher.slot !== null || watcher.roles.length) fail('a view without `me` got a slot');
  /* #1208: the lock carries what the nightly replay needs; the server keeps it whole, and drops a malformed one but keeps the pick */
  const a = { oppId: 'team:2', guildId: 'sys-owls', date: '2026-12-02', commit: 'a'.repeat(40) }, lg = lockGame(m, view, a);
  if (!lg || lg.opp !== 'team:2' || lg.guild !== 'sys-owls' || lg.date !== '2026-12-02' || lg.hash !== lineupHash(mine) || lg.slot !== w.slot || lg.sp !== false || lg.commit !== a.commit) fail('lockGame: ' + JSON.stringify(lg));
  if (lockGame(m, { members: [{ me: true, player: members[1].player }] }, a).sp !== wp.isSP) fail('lockGame sp is not whoOf isSP');
  const sent = JSON.parse(pickBody({ id: 'hit', p: 0.31 }, lg)), kept = cleanPick({ ...sent.pick, p: 0.5 });
  if (!kept || JSON.stringify(kept.game) !== JSON.stringify(lg)) fail('server cleanPick lost the lock game: ' + JSON.stringify(kept));
  for (const bad1 of [{ hash: 'zz' }, { slot: 10 }, { sp: 'no' }, { opp: 'team:x' }, { commit: 'abc' }, { guild: '../x' }, { date: 'today' }]) {
    const c = cleanPick({ id: 'hit', p: 0.5, game: { ...lg, ...bad1 } });
    if (!c || 'game' in c || c.id !== 'hit') fail('a malformed lock game was kept or dropped the pick: ' + JSON.stringify(bad1));
  }
  if (lockGame(null, view, a) !== null) fail('lockGame without a matchup');
}
for (const link of ['', 'play.html?x=bad', 'play.html?x=1-2-0-0-5&m=nonsense', null]) if (matchupOf(link, ROSTERS)) fail('bad link gave a matchup: ' + link);
if (whoOf(null, { members: [] }).slot !== null) fail('no matchup must give no slot');
{
  const b = JSON.parse(pickBody({ id: 'hit', p: 0.31, label: '有安打', mult: '×3.2' }) || 'null');
  if (!b || Object.keys(b).join() !== 'pick' || Object.keys(b.pick).join() !== 'id,p' || b.pick.id !== 'hit' || b.pick.p !== 0.31) fail('pickBody: ' + JSON.stringify(b));
  for (const c of [null, undefined, {}, { id: 'hit' }, { id: 'hit', p: NaN }, { id: 5, p: 0.3 }]) if (pickBody(c) !== undefined) fail('bad choice gave a body: ' + JSON.stringify(c));
}
{ /* #1207 part 4: the mirror's sample table goes through the real pick box: team picks first for the sample 領隊, his batter picks, every × finite > 1; only on the mirror */
  if (mirrorOdds({ name: 'mirror' }) !== SAMPLE_ODDS) fail('mirror does not get the sample odds');
  for (const site of [null, undefined, { name: 'production' }, { name: 'preview' }]) if (mirrorOdds(site) !== null) fail('sample odds outside the mirror: ' + JSON.stringify(site));
  const cs = pickChoices(SAMPLE_ODDS, { slot: 1, isSP: false, roles: ['領隊', '總教練'] });
  if (cs.length < 4) fail('sample odds give ' + cs.length + ' choices');
  if (!/^(win|lose|runs-)/.test(cs[0].id)) fail('sample 領隊 does not see team picks first: ' + cs[0].id);
  if (!cs.some(c => /hit|hr|tb/.test(c.id))) fail('no batter pick from the sample odds: ' + cs.map(c => c.id).join());
  for (const c of cs) { const x = Number(c.gain.slice(1)); if (!(x > 1 && Number.isFinite(x)) || !c.risk || !(c.p > 0 && c.p < 1)) fail('sample choice ' + JSON.stringify({ id: c.id, p: c.p, gain: c.gain, risk: c.risk })); }
  const sp = pickChoices(SAMPLE_ODDS, { slot: null, isSP: true, roles: [] });
  if (!sp.some(c => /^(k-over|ra-max)/.test(c.id))) fail('no starter pick from the sample odds: ' + sp.map(c => c.id).join());
}
if (bad) process.exit(1);
console.log('friendly_pick.check OK');
