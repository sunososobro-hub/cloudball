/* 友誼賽: a guild against another guild's published members (#918 part 9, league/guild_versus.js + league/practice_guild.js versusLink / guildPlay n=). Fails when
 *   - the lock URL is built from anything but a YYYY-MM-DD standings date, or the opponent list keeps myself, my base team, an empty guild or a bad row,
 *   - versusLink accepts two guilds on one base team, or its m= / n= do not parse back to the two sides,
 *   - guildPlay patches only one team, accepts n without m or n on the same side as m,
 *   - both guilds' members do not play in the game, the same link does not replay byte for byte, or a game touches an official file (rule 24).
 * Usage: node tests/guild_versus.check.mjs */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as engine from '../engine/index.js';
import { ROSTERS } from '../league/players.js';
import { friendlyOpening } from '../league/friendly.js';
import { parseMembers, versusLink, guildPlay } from '../league/practice_guild.js';
import { lockUrl, versusOpponents, versusTeams } from '../league/guild_versus.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bad = [], fail = m => bad.push(m);
const digest = () => { const h = createHash('sha256'); for (const d of ['league/site', 'league/preseason']) for (const f of readdirSync(path.join(ROOT, d)).sort()) if (/\.(json|js)$/.test(f)) h.update(f).update(readFileSync(path.join(ROOT, d, f))); return h.digest('hex'); };
const before = digest();

if (lockUrl({ date: '2026-11-28' }) !== 'league/site/guilds/lock-2026-11-28.json') fail('lock url');
for (const s of [null, {}, { date: '../x' }, { date: '2026-1-1' }, { date: 20261128 }]) if (lockUrl(s) !== null) fail(`bad standings accepted: ${JSON.stringify(s)}`);

const p = (name, kind, pos, ovr) => ({ player: { name, kind, pos, ovr } });
const lock = { guilds: [
  { id: 'aaaaaaaaaaaa', name: '我們', base: 'a', members: [p('甲', 'bat', 'SS', 80)] },
  { id: 'bbbbbbbbbbbb', name: '乙團', base: 'b', sp: 3, members: [p('阿乙', 'bat', 'CF', 99), p('小乙', 'pit', 'SP', 99), { player: null }] },
  { id: 'cccccccccccc', name: '同基地', base: 'a', members: [p('丙', 'bat', 'SS', 70)] },
  { id: 'dddddddddddd', name: '空團', base: 'c', members: [] },
  { id: 'eeeeeeeeeeee', name: '壞資料', base: 'c', members: [p('', 'bat', 'SS', 70), p('x', 'bat', 'ZZ', 70)] },
  { id: 'ffffffffffff', name: '丁團', base: 'd', members: [p('阿丁', 'pit', 'CL', 60)] },
  null, { id: 5 },
] };
const mine = { id: 'aaaaaaaaaaaa', base: { id: 'a' } };
const opps = versusOpponents(lock, mine);
if (opps.map(o => o.id).join() !== 'ffffffffffff,bbbbbbbbbbbb') fail(`opponents ${opps.map(o => o.id)}`);
if (opps[1] && opps[1].sp !== 3) fail('the saved starter must ride along'); if (opps[0] && opps[0].sp !== 0) fail('no sp in the lock must read slot 0');
if (opps[1] && opps[1].bo.join() !== '0,1,2,3,4,5,6,7,8') fail('no bo in the lock must read the automatic order');
{ const bo = [2, 0, 1, 3, 4, 5, 6, 7, 8], o = versusOpponents({ guilds: [{ ...lock.guilds[1], bo }] }, mine)[0];
  if (o.bo.join() !== bo.join() || o.bo === bo) fail('the saved batting order must ride along (a copy)');
  for (const x of [[0], [0, 0, 2, 3, 4, 5, 6, 7, 8], 'x', null]) if (versusOpponents({ guilds: [{ ...lock.guilds[1], bo: x }] }, mine)[0].bo.join() !== '0,1,2,3,4,5,6,7,8') fail(`bad bo ${JSON.stringify(x)} must read the automatic order`); }
for (const sp of [-1, 5, 1.5, '2', null]) if (versusOpponents({ guilds: [{ ...lock.guilds[1], sp }] }, mine)[0].sp !== 0) fail(`bad sp ${sp} must read slot 0`);
if (opps[1] && opps[1].members.length !== 2) fail('a member with no player stays in the list');
if (opps[0] && opps[0].members[0].player.pos !== 'CL') fail('a closer stays CL (#1049)');
if (versusOpponents(null, mine).length || versusOpponents(lock, null).length || versusOpponents({ guilds: 5 }, mine).length) fail('bad lock gives rows');

const MINE = [p('阿傑', 'bat', 'SS', 99), p('大雄', 'pit', 'SP', 99)], THEIRS = [p('阿乙', 'bat', 'CF', 95), p('小乙', 'pit', 'SP', 90)];
const args = { mine: MINE, theirs: THEIRS, baseMine: 0, baseTheirs: 2, spMine: 1, seed: 918, commit: 'abcdef1' };
if (!versusLink({ ...args, baseTheirs: 0 }).problem) fail('two guilds on one base team accepted');
if (!versusLink({ ...args, theirs: [] }).problem) fail('an empty opponent accepted');
const spLink = new URL(versusLink({ ...args, spTheirs: 3 }).link, 'https://example.test/').searchParams.get('x');
if (spLink !== '2-0-3-1-918') fail(`their starter must reach x, got ${spLink}`);
const { link } = versusLink(args), u = new URL(link, 'https://example.test/');
const g1 = parseMembers(u.searchParams.get('m')), g2 = parseMembers(u.searchParams.get('n'));
if (!g1 || g1.side !== 1 || !g2 || g2.side !== 0) fail(`m / n sides: ${link}`);
if (u.searchParams.get('x') !== '2-0-0-1-918') fail(`x ${u.searchParams.get('x')}`);

const x = u.searchParams.get('x'), m = u.searchParams.get('m'), n = u.searchParams.get('n');
const gp = guildPlay(x, m, ROSTERS, n);
if (gp.status !== 'ok' || gp.teams.join() !== '0,2') fail(`guildPlay ${gp.status} ${gp.reason} ${gp.teams}`);
else {
  const names = new Set(); for (const t of gp.teams) for (const pl of [...gp.rosters[t].bat, ...gp.rosters[t].pit]) names.add(pl.name);
  for (const nm of ['阿傑', '大雄', '阿乙', '小乙']) if (!names.has(nm)) fail(`${nm} is not on a roster`);
  if (gp.rosters[1] !== ROSTERS[1] || gp.rosters[3] !== ROSTERS[3]) fail('another team was touched');
  const run = () => JSON.stringify(friendlyOpening(x, engine, gp.rosters));
  const o1 = run(); if (o1 !== run()) fail('the same link does not replay the same game');
  if (!/阿乙/.test(o1) && !/小乙/.test(o1) && !/阿傑/.test(o1)) fail('no member shows in the game');
}
if (guildPlay(x, m, ROSTERS).teams.join() !== '0') fail('without n, one team is patched');
if (guildPlay(x, '', ROSTERS, n).status !== 'invalid') fail('n without m accepted');
if (guildPlay(x, m, ROSTERS, m).status !== 'invalid') fail('n on the same side as m accepted');
if (guildPlay(x, m, ROSTERS, 'junk').status !== 'invalid') fail('bad n accepted');
if (guildPlay(x, '', ROSTERS).status !== 'none') fail('no m, no n is not none');
/* #1001 part 9: 友誼賽 with guilds that have no base team (stand-ins fill every seat) */
{
  const free = { id: 'gggggggggggg', name: '新團', base: '', members: [] }, free2 = { id: 'hhhhhhhhhhhh', name: '新團二', base: '', members: [p('阿新', 'bat', 'SS', 55)] };
  const lock2 = { guilds: [lock.guilds[0], lock.guilds[1], lock.guilds[3], free, free2, { id: 'iiiiiiiiiiii', name: '沒基地欄', members: [] }] };
  const o1 = versusOpponents(lock2, mine).map(o => o.id).join();
  if (o1 !== 'bbbbbbbbbbbb,gggggggggggg,hhhhhhhhhhhh') fail(`opponents of a guild with a base: ${o1} (a base-less guild may have 0 members, an old guild still needs 1, no base field is a bad row)`);
  const o2 = versusOpponents(lock2, { id: 'gggggggggggg', base: null }).map(o => o.id).join();
  if (o2 !== 'bbbbbbbbbbbb,aaaaaaaaaaaa,hhhhhhhhhhhh') fail(`opponents of a base-less guild: ${o2}`);
  if (versusOpponents(lock2, { id: 'gggggggggggg', base: { id: '' } }).length !== 3) fail('an empty base id is no base');
  const ids = ['a', 'b', 'c', 'd'];
  const eq = (v, w) => JSON.stringify(v) === JSON.stringify(w);
  if (!eq(versusTeams('a', 'c', ids), { mine: 0, theirs: 2 })) fail('two real bases keep their indexes');
  if (versusTeams('a', 'a', ids) !== null || versusTeams('zz', 'a', ids) !== null || versusTeams('', '', ['a']) !== null) fail('same, unknown or too few teams must give null');
  for (const [m, t] of [['', 'a'], ['a', ''], ['', 'b'], ['', ''], ['d', '']]) { const r = versusTeams(m, t, ids); if (!r || r.mine === r.theirs || r.mine < 0 || r.theirs < 0 || r.mine > 3 || r.theirs > 3) fail(`versusTeams(${m || '-'}, ${t || '-'}) = ${JSON.stringify(r)}`); else { if (m && r.mine !== ids.indexOf(m)) fail('a real base lost its index'); if (t && r.theirs !== ids.indexOf(t)) fail('a real base lost its index'); } }
  for (const [mm, tm, sm, st, label] of [[[], [], 70, 70, '0 and 0'], [MINE.slice(0, 1), [], 70, 70, '1 and 0'], [MINE, THEIRS, 70, 70, '2 and 2'], [[], THEIRS, 70, undefined, '0 and a real base']]) {
    const base = versusTeams(sm === undefined ? 'a' : '', st === undefined ? 'b' : '', ids), vl = versusLink({ mine: mm, theirs: tm, baseMine: base.mine, baseTheirs: base.theirs, standinMine: sm, standinTheirs: st, seed: 1001, commit: 'abcdef1' });
    if (!vl.link) { fail(`stand-in versus ${label}: ${vl.problem}`); continue; }
    const q = new URL(vl.link, 'https://example.test/').searchParams, x2 = q.get('x'), g = guildPlay(x2, q.get('m'), ROSTERS, q.get('n'));
    if (g.status !== 'ok' || g.teams.length !== 2) { fail(`stand-in versus ${label}: guildPlay ${g.status} ${g.reason}`); continue; }
    const a = g.rosters[g.teams[0]], b = g.rosters[g.teams[1]];
    for (const r of [a, b]) if (!r.bat || r.bat.length < 9 || !r.pit || r.pit.length < 5) fail(`stand-in versus ${label}: a side has no full roster`);
    const names = r => new Set([...r.bat, ...r.pit].map(z => z.name));
    const sa = names(a); if ([...names(b)].some(nm => sa.has(nm))) fail(`stand-in versus ${label}: the same name on both sides`);
    const run = () => JSON.stringify(friendlyOpening(x2, engine, g.rosters));
    const r1 = run(); if (r1 !== run()) fail(`stand-in versus ${label}: the same link does not replay the same game`);
    const op = friendlyOpening(x2, engine, g.rosters); if (op.status !== 'ok') fail(`stand-in versus ${label}: game ${op.status} ${op.reason}`);
    for (const m of mm.concat(tm)) if (!r1.includes(m.player.name)) fail(`stand-in versus ${label}: member ${m.player.name} not in the game`);
  }
  if (!versusLink({ mine: [], theirs: THEIRS, baseMine: 0, baseTheirs: 2, seed: 1, commit: 'abcdef1' }).problem) fail('0 members without a stand-in accepted');
  if (!versusLink({ mine: MINE, theirs: [], baseMine: 0, baseTheirs: 2, standinMine: 70, seed: 1, commit: 'abcdef1' }).problem) fail('an opponent with 0 members and no stand-in accepted (only mine has one)');
  if (!versusLink({ mine: MINE, theirs: THEIRS, baseMine: 0, baseTheirs: 2, standinTheirs: 0, seed: 1, commit: 'abcdef1' }).problem) fail('stand-in overall 0 accepted');
}
if (digest() !== before) fail('an official file changed (rule 24)');

for (const f of ['league/guild_versus.js']) { const src = readFileSync(path.join(ROOT, f), 'utf8'); if (/Math\.random|Date\.|fetch\(|localStorage|document\./.test(src)) fail(`${f} uses a clock, randomness, network, storage or DOM`); }
if (bad.length) { console.error(`guild_versus check FAILED:\n- ${bad.join('\n- ')}`); process.exit(1); }
console.log('guild_versus check ok');
