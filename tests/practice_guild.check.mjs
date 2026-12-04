/* 友誼賽 with a guild lineup (#800 part 7, league/practice_guild.js). Fails when
 *   - the members do not survive link -> parse, or a bad link is accepted,
 *   - the same link does not replay the same game byte for byte, or one game makes any network call,
 *   - the guild's members do not actually play (names missing from the box score) or the other team's roster is touched,
 *   - a guild game changes an official file (league/site/*, league/preseason/*), rule 24,
 *   - league/practice_guild.js uses a clock, randomness, the network, storage or the ledger by name.
 * Usage: node tests/practice_guild.check.mjs */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { ROSTERS } from '../league/players.js';
import { friendlyParam, parseFriendly } from '../league/friendly.js';
import { guildRoster } from '../league/guild_roster.js';
import { MEMBERS_MAX, memberParam, parseMembers, guildProblem, guildRosters, guildShare, guildOpening, practiceMembers, practiceLink, guildPlay, versusLink, myMemberIndex, memberSeatId } from '../league/practice_guild.js';
import { paClipSegments } from '../render/pa_start.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], fail = m => bad.push(m);
const digest = () => {
  const h = createHash('sha256');
  for (const d of ['league/site', 'league/preseason']) for (const f of readdirSync(path.join(ROOT, d)).sort()) { if (/\.(json|js)$/.test(f)) h.update(f).update(readFileSync(path.join(ROOT, d, f))); }
  return h.digest('hex');
};
const before = digest();
const A = { away: 2, home: 0, sp: [1, 0], seed: 8007 };
const G = { side: 1, members: [
  { player: { name: '阿傑', kind: 'bat', pos: 'SS', ovr: 99 } },
  { player: { name: '小明', kind: 'bat', pos: 'CF', ovr: 95 } },
  { player: { name: '大雄', kind: 'pit', pos: 'SP', ovr: 99 } },
] };

/* link round trip */
const m = memberParam(G), back = parseMembers(m);
if (JSON.stringify(back) !== JSON.stringify(G)) fail(`members do not round-trip: ${m}`);
const link = guildShare(A, G, 'abcdef1'), u = new URL(link, 'https://example.test/');
if (u.searchParams.get('m') !== m || u.searchParams.get('e') !== 'abcdef1' || u.searchParams.get('x') !== friendlyParam(A)) fail(`link ${link}`);
for (const [what, s] of [['no side', 'b.SS.50.a'], ['side 2', '2~b.SS.50.a'], ['no members', '1'], ['bad kind', '1~x.SS.50.a'], ['bat as SP', '1~b.SP.50.a'], ['pit as SS', '1~p.SS.50.a'], ['ovr 0', '1~b.SS.0.a'], ['ovr 101', '1~b.SS.101.a'], ['empty name', '1~b.SS.50.'], ['long name', '1~b.SS.50.1234567890123'], ['too many', `1~${Array(MEMBERS_MAX + 1).fill('b.SS.50.a').join('~')}`]]) {
  if (parseMembers(s) !== null) fail(`bad members accepted: ${what}`);
}
if (guildProblem({ side: 1, members: [] }) === null) fail('a guild without members is playable');
try { guildShare({ ...A, own: { side: 0 } }, G, null); fail('guild + own player accepted'); } catch (e) { /* refused */ }
try { guildShare(A, { side: 0, members: [{ player: { name: 'a.b', kind: 'bat', pos: 'SS', ovr: 50 } }] }, null); fail('a dot in a name accepted'); } catch (e) { /* refused */ }

/* rosters: the guild's side has the members, the other teams are the same objects, the base is not mutated */
const snap = JSON.stringify(ROSTERS);
const rs = guildRosters(G, A, ROSTERS);
const names = rs[A.home].bat.concat(rs[A.home].pit).map(p => p.name);
for (const n of ['阿傑', '小明', '大雄']) if (!names.includes(n)) fail(`${n} is not on the guild roster`);
if (rs.some((r, i) => i !== A.home && r !== ROSTERS[i])) fail('another team was changed');
if (JSON.stringify(ROSTERS) !== snap) fail('the base rosters were mutated');
if (rs.names.length !== 3) fail(`names that play: ${rs.names.join(',')}`);

/* one game: zero calls, members play, same link = same game */
const calls = [], realFetch = globalThis.fetch;
globalThis.fetch = (...x) => { calls.push(String(x[0])); return Promise.reject(new Error('no network in a practice game')); };
const r1 = guildOpening(friendlyParam(A), m, engine, ROSTERS), r2 = guildOpening(u.searchParams.get('x'), u.searchParams.get('m'), engine, ROSTERS);
globalThis.fetch = realFetch;
if (r1.status !== 'ok' || !r1.opening) fail(`guild game: ${r1.status} ${r1.reason}`);
if (calls.length) fail(`guild game made ${calls.length} call(s): ${calls.join(', ')}`);
if (!r1.opening || !r2.opening || JSON.stringify(r1.opening.game.stream) !== JSON.stringify(r2.opening.game.stream)) fail('the link does not replay the same game');
else {
  const box = engine.boxFromStream(r1.opening.game.stream);
  const seen = new Set(box.players.flatMap(s => Object.keys(s)));
  if (!seen.has('阿傑') || !seen.has('小明')) fail('a guild batter has no line in the box score');
  const plain = guildOpening(friendlyParam(A), memberParam({ side: 1, members: [{ player: { name: '小明', kind: 'bat', pos: 'CF', ovr: 1 } }] }), engine, ROSTERS);
  if (JSON.stringify(plain.opening.game.stream) === JSON.stringify(r1.opening.game.stream)) fail('members make no difference to the game');
}
for (const [what, x, mm] of [['bad x', 'zz', m], ['bad m', friendlyParam(A), '9~b.SS.5.a'], ['same team', '1-1-0-0-5', m]]) {
  const r = guildOpening(x, mm, engine, ROSTERS);
  if (r.status !== 'invalid' || r.opening) fail(`${what}: ${r.status}`);
}

/* the guild page's button (#800 part 7 screen): view members -> link members -> a game that plays */
const view = { members: [{ leader: true, me: true, player: { name: '阿傑', kind: 'bat', pos: 'SS', ovr: 99 } }, { ref: 'x', player: null }, { player: { name: '大雄', kind: 'pit', pos: 'MR', ovr: 80 } }, { player: { name: '壞.名', kind: 'bat', pos: 'C', ovr: 50 } }, { player: { name: '老王', kind: 'pit', pos: 'SP', ovr: 70 } }] };
const pm = practiceMembers(view);
if (pm.map(x => x.player.name).join() !== '阿傑,老王,大雄') fail(`practiceMembers kept ${pm.map(x => x.player.name).join()}`);
if (pm[2].player.pos !== 'RP' || pm[1].player.pos !== 'SP') fail('practiceMembers did not map pitcher positions');
if (practiceMembers({ members: Array(40).fill(view.members[0]) }).length !== MEMBERS_MAX) fail('practiceMembers is not capped');
const pl = practiceLink({ members: pm, base: 0, opp: 2, sp: 1, seed: 77, commit: 'abcdef1' });
if (!pl.link) fail(`practiceLink: ${pl.problem}`);
else {
  const q = new URL(pl.link, 'https://example.test/').searchParams, back2 = parseMembers(q.get('m'));
  if (q.get('x') !== friendlyParam({ away: 2, home: 0, sp: [0, 1], seed: 77 }) || !back2 || back2.side !== 1) fail(`practiceLink link ${pl.link}`);
  const r = guildOpening(q.get('x'), q.get('m'), engine, ROSTERS);
  if (r.status !== 'ok' || !r.names.includes('阿傑')) fail(`practice link does not play: ${r.status} ${r.reason}`);
}
for (const [what, o] of [['same team', { base: 0, opp: 0 }], ['no members', { members: [], base: 0, opp: 1 }], ['bad starter', { base: 0, opp: 1, sp: 5 }]]) {
  if (!practiceLink({ members: pm, seed: 1, commit: 'abcdef1', ...o }).problem) fail(`practiceLink accepted ${what}`);
}

/* play.html path (guildPlay): no m = none; a good link = the guild's team swapped, the other team the same object; bad ones are named */
{
  const x = friendlyParam(A), g0 = guildPlay(x, null, ROSTERS), g1 = guildPlay(x, m, ROSTERS);
  if (g0.status !== 'none' || g0.rosters) fail(`no m: ${g0.status}`);
  if (g1.status !== 'ok' || g1.team !== A.home) fail(`good link: ${g1.status} ${g1.reason} team ${g1.team}`);
  else {
    const names = g1.rosters[g1.team].bat.map(p => p.name);
    if (!names.includes('阿傑') || !names.includes('小明')) fail('guildPlay: members are not on the guild side');
    if (g1.rosters[A.away] !== ROSTERS[A.away]) fail('guildPlay touched the other team');
    if (ROSTERS[A.home].bat.some(p => p.name === '阿傑')) fail('guildPlay changed the shared ROSTERS');
  }
  for (const [what, xx, mm] of [['bad x', 'zz', m], ['bad m', x, '9~b.SS.5.a'], ['same team', '1-1-0-0-5', m]]) {
    const r = guildPlay(xx, mm, ROSTERS);
    if (r.status !== 'invalid' || !r.reason || r.rosters) fail(`guildPlay ${what}: ${r.status}`);
  }
}
/* #918 part 11: a saved batting order plays the lineup in that order (each seat keeps its position); a bad order changes nothing */
{ const base = ROSTERS[0], rev = [8, 7, 6, 5, 4, 3, 2, 1, 0], mem = [G.members[0]];
  const plain = guildRoster({ id: 'bo', members: mem }, base).roster.bat, ordered = guildRoster({ id: 'bo', members: mem, batting: rev }, base).roster.bat;
  if (ordered.map(b => b.name).join() !== rev.map(i => plain[i].name).join()) fail('the batting order must reorder the lineup');
  if (ordered.length !== plain.length || new Set(ordered.map(b => b.name)).size !== plain.length) fail('a batting order must keep all nine batters once');
  for (const bo of [[0, 1, 2], [0, 0, 1, 2, 3, 4, 5, 6, 7], [9, 1, 2, 3, 4, 5, 6, 7, 8], 'x', null]) if (guildRoster({ id: 'bo', members: mem, batting: bo }, base).roster.bat.map(b => b.name).join() !== plain.map(b => b.name).join()) fail(`bad order ${JSON.stringify(bo)} must leave the lineup alone`);
  if (!ordered.some(b => b.name === '阿傑')) fail('the member must still play after the reorder'); }
/* #918 part 12: the saved order rides the link (m= and n=) and guildPlay plays it; the base order and no order write no item (old links stay byte for byte) */
{ const rev = [8, 7, 6, 5, 4, 3, 2, 1, 0], GO = { ...G, batting: rev }, mo = memberParam(GO), back3 = parseMembers(mo);
  if (!mo.endsWith('~o.876543210') || !back3 || JSON.stringify(back3.batting) !== JSON.stringify(rev) || back3.members.length !== G.members.length) fail(`order does not round-trip: ${mo}`);
  if (memberParam({ ...G, batting: [0, 1, 2, 3, 4, 5, 6, 7, 8] }) !== m || memberParam({ ...G, batting: [1, 1, 2, 3, 4, 5, 6, 7, 8] }) !== m) fail('the base order or a bad order must write no link item');
  for (const s of [`${m}~o.012345677`, `${m}~o.01234567`, `${m}~o.012345678~o.012345678`, '1~o.876543210']) if (parseMembers(s) !== null) fail(`bad order item accepted: ${s}`);
  const x = friendlyParam(A), gp = guildPlay(x, mo, ROSTERS), g1 = guildPlay(x, m, ROSTERS);
  if (gp.status !== 'ok' || gp.rosters[A.home].bat.map(b => b.name).join() !== rev.map(i => g1.rosters[A.home].bat[i].name).join()) fail(`guildPlay does not play the saved order: ${gp.status} ${gp.reason}`);
  const vl = versusLink({ mine: G.members, theirs: G.members, baseMine: 0, baseTheirs: 2, boMine: rev, boTheirs: [1, 0, 2, 3, 4, 5, 6, 7, 8], seed: 5, commit: 'abcdef1' });
  const q = vl.link ? new URL(vl.link, 'https://example.test/').searchParams : null;
  if (!q || !q.get('m').endsWith('~o.876543210') || !q.get('n').endsWith('~o.102345678')) fail(`versusLink does not carry both orders: ${vl.link || vl.problem}`);
  else { const v = guildPlay(q.get('x'), q.get('m'), ROSTERS, q.get('n')), vp = guildPlay(q.get('x'), memberParam({ side: 1, members: G.members }), ROSTERS, memberParam({ side: 0, members: G.members }));
    if (v.status !== 'ok' || v.rosters[2].bat[0].name !== vp.rosters[2].bat[1].name || v.rosters[0].bat[0].name !== vp.rosters[0].bat[8].name) fail('友誼賽 link does not play both saved orders'); }
  const pl2 = practiceLink({ members: G.members, base: 0, opp: 2, bo: rev, seed: 77, commit: 'abcdef1' });
  if (!pl2.link || !new URL(pl2.link, 'https://example.test/').searchParams.get('m').endsWith('~o.876543210')) fail('practiceLink does not carry the saved order');
  const o1 = guildOpening(friendlyParam(A), mo, engine, ROSTERS), o2 = guildOpening(friendlyParam(A), mo, engine, ROSTERS);
  if (o1.status !== 'ok' || JSON.stringify(o1.opening.game.stream) !== JSON.stringify(o2.opening.game.stream)) fail('an ordered link does not replay the same game'); }
/* #1001 part 7: a guild with no base team plays its 友誼賽 on generated stand-ins (`s.<median>` in m=): 0, 3 and 9 members all play a full game, the
 * stand-ins never come from the named team, the same link replays byte for byte, and links without the item stay as they were */
{ const NINE = [...['C', '1B', '2B', '3B', 'SS', 'LF', 'CF'].map((pos, i) => ({ player: { name: `員${i}`, kind: 'bat', pos, ovr: 60 } })), { player: { name: '投一', kind: 'pit', pos: 'SP', ovr: 70 } }, { player: { name: '投二', kind: 'pit', pos: 'RP', ovr: 65 } }];
  const official = new Set(ROSTERS[0].bat.concat(ROSTERS[0].pit, ROSTERS[0].bench || []).map(p => p.name));
  for (const mem of [[], G.members, NINE]) {
    const pl = practiceLink({ members: mem, base: 0, opp: 2, sp: 0, seed: 4242, commit: 'abcdef1', standin: 52 });
    if (!pl.link) { fail(`stand-in practiceLink with ${mem.length} members: ${pl.problem}`); continue; }
    const q = new URL(pl.link, 'https://example.test/').searchParams, back = parseMembers(q.get('m'));
    if (!back || back.standin !== 52 || back.members.length !== mem.length || !q.get('m').startsWith('1~s.52')) { fail(`stand-in members do not round-trip: ${q.get('m')}`); continue; }
    const gp = guildPlay(q.get('x'), q.get('m'), ROSTERS);
    if (gp.status !== 'ok') { fail(`stand-in guildPlay with ${mem.length} members: ${gp.reason}`); continue; }
    const side = gp.rosters[0], all = side.bat.concat(side.pit);
    if (side.bat.length !== 9 || side.pit.length < 5) fail(`stand-in side with ${mem.length} members has ${side.bat.length} batters / ${side.pit.length} pitchers`);
    if (all.some(p => official.has(p.name))) fail(`a player of the named team plays for a base-less guild (${mem.length} members)`);
    if (gp.rosters[2] !== ROSTERS[2]) fail('a stand-in link touched the other team');
    for (const x of mem) if (!all.some(p => p.name === x.player.name)) fail(`member ${x.player.name} has no seat on the stand-in side`);
    const o1 = guildOpening(q.get('x'), q.get('m'), engine, ROSTERS), o2 = guildOpening(q.get('x'), q.get('m'), engine, ROSTERS);
    if (o1.status !== 'ok' || !o1.opening || JSON.stringify(o1.opening.game.stream) !== JSON.stringify(o2.opening.game.stream)) { fail(`stand-in game with ${mem.length} members does not play / replay: ${o1.status} ${o1.reason}`); continue; }
    const st = o1.opening.game.stream, last = st[st.length - 1];
    if (!st.some(e => e && /final|end/i.test(String(e.type || e.kind || ''))) && !(last && (last.final || /final|end/i.test(String(last.type))))) fail(`stand-in game with ${mem.length} members has no final event`);
  }
  if (memberParam(G) !== m) fail('a link without the stand-in item changed');
  for (const s of ['1~s.0', '1~s.101', '1~s.5x', '1~b.SS.50.a~s.50', '1~s.50~s.50']) if (parseMembers(s) !== null) fail(`bad stand-in item accepted: ${s}`);
  if (parseMembers('1') !== null) fail('no members and no stand-in item must stay invalid');
  if (!parseMembers('1~b.C.50.捕手')) fail('a catcher member (one-letter position C) must survive the link');
  if (!practiceLink({ members: G.members, base: 0, opp: 2, seed: 1, commit: 'abcdef1', standin: 0 }).problem) fail('stand-in overall 0 accepted'); }
if (digest() !== before) fail('a guild practice game changed an official file (rule 24)');
const src = readFileSync(path.join(ROOT, 'league/practice_guild.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
if (/Math\.random|Date\b|fetch\(|XMLHttpRequest|sendBeacon|ledger|farm_games|localStorage|sessionStorage/.test(src)) fail('league/practice_guild.js uses a clock, randomness, the network, storage or the ledger by name');


/* #1299 part c: 「看他的精華」 finds the viewer's own member in a guild 友誼賽: myMemberIndex (the `me: true` row in seating order) ->
 * play.html `me=` -> memberSeatId = his engine id in the played game, and his clip is not empty; the other members are not him. */
{
  const view = { members: [
    { player: { name: '甲', kind: 'bat', pos: 'C', ovr: 40 } }, { me: true, player: { name: '我', kind: 'bat', pos: 'SS', ovr: 70 } },
    { player: { name: '乙', kind: 'pit', pos: 'SP', ovr: 55 } }, { player: null }, { player: { name: '丙', kind: 'bat', pos: 'SS', ovr: 80 } }] };
  const me = myMemberIndex(view), mem = practiceMembers(view);
  if (me < 0 || mem[me].player.name !== '我') bad.push(`myMemberIndex ${me} is not his place in practiceMembers (${mem.map(m => m.player.name)})`);
  if (myMemberIndex({ members: view.members.map(({ me: _, ...m }) => m) }) !== -1) bad.push('myMemberIndex without a me row must be -1');
  if (myMemberIndex({ members: [{ me: true, player: null }] }) !== -1) bad.push('myMemberIndex of a member with no player must be -1');
  for (const seed of [11, 12]) {
    const q = new URL(practiceLink({ members: mem, base: 1, opp: 3, sp: 0, seed, commit: 'abcdef1' }).link, 'https://example.test/').searchParams;
    const x = q.get('x'), m = q.get('m'), a = parseFriendly(x), r = guildOpening(x, m, engine, ROSTERS), g = r.opening && r.opening.game;
    if (!g) { bad.push(`me seed ${seed} does not play: ${r.reason}`); continue; }
    const ros = guildRosters(parseMembers(m), a, ROSTERS), id = memberSeatId(x, m, String(me));
    if (id !== `practice-${a.home}:${me}`) bad.push(`memberSeatId ${id}`);
    const segs = paClipSegments(g, ros, id, [a.away, a.home]);
    if (!segs.length) bad.push(`seed ${seed}: his clip (${id}) is empty`);
    if (paClipSegments(g, ros, memberSeatId(x, m, String(mem.length + 3)), [a.away, a.home]).length) bad.push(`seed ${seed}: a member place with no member gave a clip`);
  }
  for (const [x, m, n] of [['bad', '1~b.C.50.a', '0'], ['0-1-0-0-5', 'x', '0'], ['0-1-0-0-5', '1~b.C.50.a', '-1'], ['0-1-0-0-5', '1~b.C.50.a', 'a'], ['0-1-0-0-5', '1~b.C.50.a', String(MEMBERS_MAX)], ['0-1-0-0-5', '1~b.C.50.a', null]])
    if (memberSeatId(x, m, n) !== null) bad.push(`memberSeatId(${x}, ${m}, ${n}) must be null`);
  if (memberSeatId('0-1-0-0-5', '0~b.C.50.a', '3') !== 'practice-0:3') bad.push('memberSeatId of an away guild names the away team');
}

if (bad.length) { console.log(`practice_guild FAIL (${bad.length})`); for (const b of bad) console.log(' - ' + b); process.exit(1); }
console.log('practice_guild ok: members in the link, same link = same game, 0 calls, members play');

/* #1049: the whole 26-man roster in one link: 9 batters (8 positions + DH), 4 bench, 5 SP, 7 RP, 1 CL; guild relievers pitch before stand-ins; an old 9-member link is unchanged */
{
  const P = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'], mem = [];
  P.forEach((pos, i) => mem.push({ player: { name: `打${i}`, kind: 'bat', pos, ovr: 60 + i } }));
  ['C', 'SS', '1B', 'CF'].forEach((pos, i) => mem.push({ player: { name: `板${i}`, kind: 'bat', pos, ovr: 40 + i } }));
  for (let i = 0; i < 5; i++) mem.push({ player: { name: `先${i}`, kind: 'pit', pos: 'SP', ovr: 70 - i } });
  for (let i = 0; i < 7; i++) mem.push({ player: { name: `中${i}`, kind: 'pit', pos: 'MR', ovr: 65 - i } });
  mem.push({ player: { name: '救援', kind: 'pit', pos: 'CL', ovr: 75 } });
  if (mem.length !== MEMBERS_MAX || MEMBERS_MAX !== 26) fail(`full roster is ${mem.length}, MEMBERS_MAX ${MEMBERS_MAX}`);
  const pm26 = practiceMembers({ members: mem.slice().reverse() }), pl26 = practiceLink({ members: pm26, base: 0, opp: 1, sp: 0, seed: 5, commit: 'abcdef1' });
  if (pm26.length !== 26 || !pl26.link) fail(`26-man link: ${pm26.length} ${pl26.problem}`);
  else {
    const q = new URL(pl26.link, 'https://example.test/').searchParams, back = parseMembers(q.get('m'));
    if (!back || back.members.length !== 26 || back.members.filter(x => x.player.pos === 'CL').length !== 1) fail('26-man link does not round-trip');
    const r = guildOpening(q.get('x'), q.get('m'), engine, ROSTERS);
    if (r.status !== 'ok' || r.names.length !== 26) fail(`26-man link: ${r.status} ${r.reason} names ${r.names.length}`);
    const ros = guildRosters(back, parseFriendly(q.get('x')), ROSTERS), gr = ros[back.side === 0 ? parseFriendly(q.get('x')).away : parseFriendly(q.get('x')).home];
    const pen = gr.pit.filter(p => p.role !== 'SP'), starters = gr.pit.filter(p => p.role === 'SP');
    if (gr.bench.filter(p => p.name.startsWith('板')).length !== 4) fail('the four bench batters are not on the bench');
    if (gr.pit.length !== 13 || starters.length !== 5 || pen.slice(0, 8).some(p => !/^(中|救)/.test(p.name))) fail(`guild relievers do not pitch before stand-ins: ${pen.map(p => p.name).join()}`);
    const bad = mem.slice(); bad.push({ player: { name: '多', kind: 'bat', pos: 'C', ovr: 1 } });
    if (practiceMembers({ members: bad }).length !== 26) fail('practiceMembers must cap at 26');
    if (parseMembers(`1~${Array(27).fill('b.SS.50.a').join('~')}`) !== null) fail('27 members accepted');
  }
  const old = memberParam(G);
  if (guildRosters(parseMembers(old), A, ROSTERS).names === undefined) fail('old link no longer loads');
}

/* #1049: a practice game from a full guild uses at least one guild reliever (checked on 10 seeds, a fixed set) */
{
  const mem = [];
  ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'].forEach((pos, i) => mem.push({ player: { name: `打${i}`, kind: 'bat', pos, ovr: 60 } }));
  for (let i = 0; i < 5; i++) mem.push({ player: { name: `先${i}`, kind: 'pit', pos: 'SP', ovr: 50 } });
  for (let i = 0; i < 7; i++) mem.push({ player: { name: `中${i}`, kind: 'pit', pos: 'MR', ovr: 50 } });
  mem.push({ player: { name: '救援', kind: 'pit', pos: 'CL', ovr: 50 } });
  let used = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const q = new URL(practiceLink({ members: practiceMembers({ members: mem }), base: 0, opp: 1, sp: 0, seed, commit: 'abcdef1' }).link, 'https://example.test/').searchParams;
    const r = guildOpening(q.get('x'), q.get('m'), engine, ROSTERS), g = r.opening && r.opening.game;
    if (!g) { fail(`full guild seed ${seed} does not play: ${r.reason}`); continue; }
    if ((g.stream || []).some(e => e.pitcher && /^(中|救)/.test(e.pitcher))) used++;
  }
  if (used < 10) fail(`a full guild used its relievers in ${used} of 10 games`);
}
