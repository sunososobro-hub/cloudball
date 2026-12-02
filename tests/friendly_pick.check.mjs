/* ui/friendly_pick.js (#1207 part 2): the 友誼賽 box's game link -> the 預測 odds input and the viewer's `who`.
 * Fails when: the odds rosters are not the ones play.html plays (guildPlay of the same link), my side is not index 0 or the starters
 * are swapped; a vs-guild link (n=) drops the opponent guild; the viewer's batting slot / starter / roles are wrong; a bad link does
 * not give null; the real odds of the matchup give no pick for his slot, or the team picks are not first for a 領隊.
 * Usage: node tests/friendly_pick.check.mjs */
import * as engine from '../engine/index.js';
import { ROSTERS } from '../league/players.js';
import { practiceLink, practiceMembers, versusLink, guildPlay } from '../league/practice_guild.js';
import { computeOdds } from '../league/odds.js';
import { matchupOf, whoOf } from '../ui/friendly_pick.js';
import { pickChoices } from '../ui/pick_box.js';

const bad = [], fail = m => bad.push(m);
const mem = (name, kind, pos, ovr, extra = {}) => ({ player: { name, kind, pos, ovr }, ...extra });
const g = { id: 'g1', members: [mem('阿明', 'bat', 'SS', 70, { me: true, leader: true }), mem('小華', 'bat', 'CF', 65), mem('大投', 'pit', 'SP', 72, { coach: true })] };
const ctx = { date: '2026-12-02', guildId: 'g1', oppId: 'team:2' };

/* 1. vs a computer team: same rosters as play.html, mine first */
const r = practiceLink({ members: practiceMembers(g), base: 0, opp: 2, sp: 1, seed: 12345, commit: 'abcdef1' });
if (!r.link) fail(`practiceLink: ${r.problem}`);
const m = matchupOf(r.link, ROSTERS, ctx);
const q = new URLSearchParams(r.link.split('?')[1]), gp = guildPlay(q.get('x'), q.get('m'), ROSTERS, q.get('n'));
if (!m) fail('matchupOf gave null for a good link');
else {
  if (JSON.stringify(m.rosters[0]) !== JSON.stringify(gp.rosters[0])) fail('my roster is not the one play.html plays (home team 0)');
  if (JSON.stringify(m.rosters[1]) !== JSON.stringify(gp.rosters[2])) fail('opponent roster is not team 2');
  if (m.starters[0] !== 1 || m.starters[1] !== 0) fail(`starters ${JSON.stringify(m.starters)}, want [1, 0]`);
  if (m.date !== ctx.date || m.guildId !== 'g1' || m.oppId !== 'team:2') fail('ctx not carried');
  const who = whoOf(g, m), slot = m.rosters[0].bat.slice(0, 9).findIndex(p => p.name === '阿明') + 1;
  if (slot < 1 || who.slot !== slot) fail(`who.slot ${who.slot}, 阿明 bats ${slot}`);
  if (who.isSP || who.roles.join() !== '領隊') fail(`who ${JSON.stringify(who)}`);
  /* the coach pitcher: starter only when he holds the chosen rotation slot */
  const coachView = { ...g, members: g.members.map(x => ({ ...x, me: x.player.name === '大投' })) };
  const cw = whoOf(coachView, m), spName = m.rosters[0].pit[m.starters[0]].name;
  if (cw.slot !== null || cw.isSP !== (spName === '大投') || cw.roles.join() !== '總教練') fail(`coach who ${JSON.stringify(cw)} (starter ${spName})`);
  const m0 = matchupOf(practiceLink({ members: practiceMembers(g), base: 0, opp: 2, sp: 0, seed: 12345, commit: 'abcdef1' }).link, ROSTERS, ctx);
  if (!whoOf(coachView, m0).isSP) fail('coach SP in rotation slot 0 is not seen as the starter');
  /* 2. real odds of the matchup -> choices: his slot's picks exist, team picks first for a 領隊 */
  const odds = computeOdds({ ...m, engine, sims: 30 });
  const c = pickChoices(odds, who);
  if (!c.some(x => x.id === 'hit')) fail('no 有安打 pick for his slot');
  if (!/^(win|lose|runs-)/.test(c[0].id)) fail(`a 領隊 sees ${c[0].id} first, want a team pick`);
}

/* 3. vs another guild (n=): the opponent's members are on the opponent roster */
const h = { members: [mem('客隊王', 'bat', 'C', 80)], sp: 0, bo: undefined };
const v = versusLink({ mine: practiceMembers(g), theirs: h.members, baseMine: 0, baseTheirs: 3, seed: 7, commit: 'abcdef1' });
const mv = v.link && matchupOf(v.link, ROSTERS, { ...ctx, oppId: 'guild:g2' });
if (!mv) fail(`versus matchup null (${v.problem})`);
else if (!mv.rosters[1].bat.some(p => p.name === '客隊王')) fail('versus: opponent guild member missing from the opponent roster');

/* 4. bad links */
if (matchupOf('play.html?x=bad', ROSTERS, ctx) !== null) fail('bad x gave a matchup');
if (matchupOf('', ROSTERS, ctx) !== null) fail('empty link gave a matchup');
if (whoOf({ members: [] }, m).slot !== null) fail('no member row must give slot null');

if (bad.length) { console.error('friendly_pick check FAILED:\n- ' + bad.join('\n- ')); process.exit(1); }
console.log('friendly_pick check ok: link -> odds rosters as play.html, who (slot / SP / roles), choices from real odds');
