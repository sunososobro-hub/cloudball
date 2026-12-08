/* Text-first data site (#335): every view of ui/site-data.js renders with fixtures, with an empty list, and (when published) with the real
 * league/site/*.json files; data text is escaped and unsafe links are dropped; index.html loads the page script and nothing remote but fonts.
 * Usage: node tests/sitedata.check.mjs */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { temperOf } from '../league/temper.js';
import { DATA_FILES, TABS, FILTERS, combine, mergeCreated, render, myPlayerView, replayLink, safeUrl, seasonLabel } from '../ui/site-data.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const problems = [], bad = m => problems.push(m);
const ab = { con: 70, pow: 60, eye: 50, spd: 40, arm: 30 };
const players = {
  a1: { name: '<b>王大明</b>', age: 24, role: 'B', pos: 'SS', overall: 71, abilities: ab, team: 'pheasants', tier: 1 },
  a2: { name: '李二軍', age: 20, role: 'P', pos: 'SP', overall: 55, abilities: { stuff: 60, ctrl: 50, arm: 40 }, team: 'pheasants', tier: 2 },
  a3: { name: '陳自由', age: 30, role: 'B', pos: 'CF', overall: 64, abilities: ab, team: null, tier: 3 },
};
const teamList = [{ id: 'pheasants', name: '台北房貸帝雉', city: '台北', logo: 'javascript:alert(1)', record: { w: 3, l: 1 }, roster: ['a1', 'gone'] }, { id: 'owls', name: '新竹爆肝貓頭鷹', record: { w: 1, l: 3 }, roster: [] }];
const games = [{ id: 'g1', date: '2026-11-21', home: 'pheasants', away: 'owls', score: [5, 2], replay: 'league/preseason/opening.json' }, { id: 'g2', date: '2026-11-22', home: 'owls', away: 'pheasants', score: [1, 0], replay: 'javascript:alert(1)' }];
const full = combine({ teams: { season: '0', teams: teamList }, players, games });
const plain = combine({ teams: teamList, players, games });
const none = combine({ teams: { season: '0', teams: [] }, players: {}, games: [] });
const noTier = combine({ teams: { season: '0', teams: teamList }, players: { a1: players.a1 }, games: [] });
const missing = combine({});

if (TABS.map(t => t[0]).join() !== 'home,teams,games,me,minors,fa') bad('tabs must be home, teams, games, me, minors, fa');
for (const [name, d] of [['fixtures', full], ['array form', plain], ['empty', none], ['no tier 2/3', noTier], ['missing files', missing]])
  for (const [tab] of TABS) {
    let html; try { html = render(tab, d, tab === 'me' ? 'a1' : ''); } catch (e) { bad(`${name}/${tab} threw: ${e.message}`); continue; }
    if (!html || /undefined|NaN|\[object/.test(html)) bad(`${name}/${tab}: bad output ${String(html).slice(0, 80)}`);
    if (/<b>王大明|javascript:/.test(html)) bad(`${name}/${tab}: unescaped data or unsafe link`);
    if (name === 'empty' && tab !== 'me' && !/class="empty"/.test(html)) bad(`empty/${tab}: needs an empty state`);
  }
const t = render('teams', full, '', 'pheasants'), m = render('minors', full), f = render('fa', full), g = render('games', full);
if (!t.includes('&lt;b&gt;王大明') || t.includes('李二軍') || t.includes('gone')) bad('teams tab: shows tier 1 roster ids that exist, nothing else');
if (!m.includes('李二軍') || m.includes('陳自由')) bad('minors tab must list tier 2 only');
if (!f.includes('陳自由') || f.includes('李二軍')) bad('free agents tab must list tier 3 only');
if (g.indexOf('2026-11-22') > g.indexOf('2026-11-21') || !g.includes('href="play.html"') || g.includes('opening.json') || g.includes('javascript:')) bad('games tab: newest first, safe link only');
if (!/還沒有球員/.test(myPlayerView(full, '')) || !/找不到/.test(myPlayerView(full, 'zzz')) || !myPlayerView(full, 'a2').includes('二軍')) bad('my player tab: empty state, unknown id, tier shown');
for (const [what, html] of [['no player', myPlayerView(full, '')], ['unknown id', myPlayerView(full, 'zzz')], ['player', myPlayerView(full, 'a1')]])
  /* #1029 made the no-player view two doors (<a class="door" href="agent.html">), so the link may carry a class */
  if (!/<a (?:class="[^"]*" )?href="agent\.html">/.test(html)) bad(`my player tab (${what}) must link to agent.html (#341)`);
/* created players (#399): API rows merge into the published data as tier-3 free agents; the owner's id resolves in 我的球員 */
{ const rows = [{ id: 'fa-1', kind: 'bat', player: { id: 'fa-1', name: '新打者', num: 9, pos: 'SS', hand: 'R', age: 21 }, ratings: { ovr: 55, con: 60, pow: 50, eye: 50, spd: 50, arm: 50, pot: 77 } },
    { id: 'fa-2', kind: 'pit', player: { id: 'fa-2', name: '新投手', num: 11, role: 'CL', throws: 'L', age: 22 }, ratings: { ovr: 48, stuff: 60, ctrl: 50, arm: 50, pot: 70 } }, { id: 'a3', kind: 'bat', player: { name: '蓋掉', pos: 'C' }, ratings: { ovr: 1 } }, null, { id: 'x' }];
  const d = mergeCreated(full, rows), fa = render('fa', d), mine = myPlayerView(d, 'fa-1');
  if (!fa.includes('新打者') || !fa.includes('新投手') || !fa.includes('陳自由') || fa.includes('蓋掉')) bad('#399: free agents tab lists created players next to the published ones, never replacing a published id');
  if (!mine.includes('新打者') || mine.includes('找不到') || mine.includes('77') || !mine.includes('自由市場')) bad('#399: 我的球員 finds the created player by id, tier 3, no pot');
  if (Object.keys(d.players).length !== 5 || Object.keys(full.players).length !== 3) bad('#399: merge adds the 2 good rows only and does not change its input');
  { const t = mergeCreated(full, [{ ...rows[0], player: { ...rows[0].player, temper: '溫和' } }, { ...rows[1], player: { ...rows[1].player, temper: 'angry' } }]).players;
    if (t['fa-1'].temper !== '溫和' || 'temper' in t['fa-2'] || 'temper' in d.players['fa-1']) bad('#379: a created player keeps a valid chosen temperament only'); }
  if (render('fa', mergeCreated(missing, rows)).includes('目前沒有人') || !/目前沒有人/.test(render('fa', mergeCreated(missing, null)))) bad('#399: no API rows = the old empty state; rows alone fill an empty site'); }
/* #438: a created player placed in 二軍 sits in the 二軍 tab only, one placed in 自由市場 in the 自由市場 tab only; 我的球員 names the place and offers the move */
{ const mk = (id, name, place) => ({ id, kind: 'bat', player: { id, name, num: 5, pos: 'SS', hand: 'R', age: 21, ...(place ? { place } : {}) }, ratings: { ovr: 55, con: 60, pow: 50, eye: 50, spd: 50, arm: 50 } });
  const d = mergeCreated(full, [mk('pl-s', '二軍新人', 'second'), mk('pl-f', '市場新人', 'free'), mk('pl-o', '舊球員', null)]);
  const mi = render('minors', d, '', 'b@-'), fa = render('fa', d), cnt = (h, n) => h.split(n).length - 1;
  if (cnt(mi, '二軍新人') !== 1 || mi.includes('市場新人') || mi.includes('舊球員')) bad('#438: 二軍 tab lists the 二軍-placed player once and nobody else');
  if (cnt(fa, '市場新人') !== 1 || cnt(fa, '舊球員') !== 1 || fa.includes('二軍新人')) bad('#438: 自由市場 tab lists free / unplaced players once, not the 二軍 one');
  const a = myPlayerView(d, 'pl-s'), b = myPlayerView(d, 'pl-f');
  if (!a.includes('目前在二軍') || !a.includes('data-place="free"') || !b.includes('目前在自由市場') || !b.includes('data-place="second"')) bad('#438: 我的球員 shows the place and a button to the other one');
  if (myPlayerView(d, 'a1').includes('data-place')) bad('#438: a published player gets no move button'); }
const ag = readFileSync(path.join(ROOT, 'ui/agent.js'), 'utf8');
if (/Object\.entries\(LOOK\)|外觀：/.test(ag)) bad('agent.js: the look chips (head, skin, hair) stay hidden until #151 (#341)');
if (seasonLabel(full) !== '熱身賽' || seasonLabel(plain) !== '' || seasonLabel(combine({ teams: { season: '1', teams: [] } })) !== '第 1 季') bad('season label comes from teams.json season only: 0 reads 熱身賽 (#343), later seasons 第 N 季');
/* 球團 tab (#343): one card per team on first load, no roster open; a card opens its roster, the open card links back to close it */
const t0 = render('teams', full), cards = h => (h.match(/class="tc"/g) || []).length;
if (cards(t0) !== 2 || /class="mr/.test(t0) || /class="team"/.test(t0)) bad('teams tab: first load is the cards only, no team open');
if (!t0.includes('href="#teams/pheasants"') || !t0.includes('href="#teams/owls"') || !t0.includes('aria-expanded="false"')) bad('teams tab: each card links to its own roster');
if (cards(t) !== 2 || !/class="mr/.test(t) || !t.includes('href="#teams"') || !t.includes('aria-expanded="true"') || t.includes('href="#teams/pheasants"')) bad('teams tab: the open card shows the roster and links back to #teams');
if (/class="mr/.test(render('teams', full, '', 'nope'))) bad('teams tab: an unknown team id opens nothing');
{ const cd = combine({ teams: { season: '0', teams: [{ id: 'x', name: '甲隊', record: { w: 2, l: 1 }, roster: ['p', 'q', 'r', 'z'] }] },
    players: { p: { name: '投一', num: 18, role: 'P', overall: 80, team: 'x', tier: 1 }, q: { name: '投二', role: 'P', overall: 70, team: 'x', tier: 1 }, r: { name: '打一', num: 7, role: 'B', overall: 60, team: 'x', tier: 1 } }, games: [] });
  const h = render('teams', cd);
  if (!/王牌<\/dt><dd>投一 <span class="no">#18/.test(h) || !/主砲<\/dt><dd>打一 <span class="no">#7/.test(h) || !/戰力<\/dt><dd class="num">70\.0</.test(h)) bad('teams card: ace = best pitcher, top bat = best batter, strength = mean overall of the 一軍');
  if (!/王牌<\/dt><dd>—/.test(render('teams', combine({ teams: [{ id: 'e', name: '空隊', roster: [] }], players: {} }))) || /NaN/.test(render('teams', combine({ teams: [{ id: 'e', name: '空隊', roster: [] }], players: {} })))) bad('teams card: a team with no 一軍 shows dashes, not NaN'); }
/* roster cards (#353): filter row, groups, big number = overall, hash links, one builder for 球團 / 二軍 / 自由市場 */
{ const mk = (name, role, pos, overall, num, extra = {}) => [name, { name, num, role, pos, overall, age: 25, hand: 'R', abilities: role === 'P' ? { stuff: 61, ctrl: 52 } : { con: 70, pow: 60 }, team: 'x', tier: 1, ...extra }];
  const list = [mk('rp高', 'P', 'RP', 90, 1), mk('sp低', 'P', 'SP', 50, 2), mk('sp高', 'P', 'SP', 70, 3), mk('cc', 'B', 'C', 60, 4), mk('ss', 'B', 'SS', 80, 5), mk('1b', 'B', '1B', 85, 6), mk('cf', 'B', 'CF', 65, 7), mk('lf', 'B', 'LF', 75, 8), mk('dh', 'B', 'DH', 99, 9)];
  const build = filterIds => combine({ teams: { season: '0', teams: [{ id: 'x', name: '甲隊', roster: filterIds }] }, players: Object.fromEntries(list.filter(([n]) => filterIds.includes(n))) });
  const all = list.map(([n]) => n), d = build(all);
  const at = (h, s) => h.indexOf(s, h.indexOf('<section class="team mn"')), heads = h => [...h.matchAll(/<section class="grp" aria-label="([^"]+)"/g)].map(m => m[1]);
  const hAll = render('teams', d, '', 'x'), row = hAll.match(/<nav class="flt"[^>]*>(.*?)<\/nav>/)?.[1] || '';
  if ((row.match(/<a /g) || []).length !== 5 || FILTERS.map(f => f[1]).join() !== '全部,投手,捕手,內野手,外野手' || ['全部', '投手', '捕手', '內野手', '外野手'].some(x => !row.includes('>' + x + '<')) || row.includes('教練')) bad('roster: the filter row is exactly 全部, 投手, 捕手, 內野手, 外野手');
  if (!row.includes('href="#teams/x/p"') || !row.includes('href="#teams/x/of"')) bad('roster: a filter is a link that keeps the open team in the hash');
  if (heads(hAll).join() !== '投手,捕手,內野手,外野手,其他') bad(`roster: 全部 groups 投手, 捕手, 內野手, 外野手, then the rest (got ${heads(hAll)})`);
  if (!(at(hAll, 'sp高') < at(hAll, 'sp低') && at(hAll, 'sp低') < at(hAll, 'rp高'))) bad('roster: in 全部 the pitchers are SP first (by overall), then RP');
  if (!(at(hAll, '>1b<') < at(hAll, '>ss<') && at(hAll, '>lf<') < at(hAll, '>cf<'))) bad('roster: inside a group, overall high to low');
  const only = f => render('teams', d, '', 'x', f);
  const pl = only('p'), nm = h => [...h.matchAll(/<b class="nm">([^<]+)/g)].map(m => m[1].trim()).join();   /* a 稱號 badge (#1297) may follow the name inside the same <b> */
  if (nm(pl) !== 'rp高,sp高,sp低' || /class="grp"/.test(pl)) bad(`roster: a filter shows only its group, overall high to low (got ${nm(pl)})`);
  if (nm(only('c')) !== 'cc' || nm(only('if')) !== '1b,ss' || nm(only('of')) !== 'lf,cf') bad('roster: 捕手, 內野手 and 外野手 filters show only their positions');
  if (nm(only('nope')) !== nm(hAll)) bad('roster: an unknown filter reads as 全部');
  /* #1455 part 3: layer one = rank, name, bar, 綜合; the jersey number, hand and age are layer two (the open row) */
  const c1 = hAll.match(/data-id="ss"[\s\S]*?<\/li>/)[0], opSS = render('teams', d, '', 'x', 'all', 'ss'), c2 = opSS.match(/data-id="ss"[\s\S]*?<\/li>/)[0];
  if (!/<span class="v num">80<\/span>/.test(c1) || /#5|class="more"/.test(c1) || !/<span class="bar nl"[^>]*><u><\/u>/.test(c1)) bad('roster: layer one is rank, name, bar and the 綜合 number; nothing else');
  if (!/<b class="no num">#5<\/b>/.test(c2) || !/class="ov num">80</.test(c2) || !c2.includes('SS') || !c2.includes('右打') || !c2.includes('25 歲') || /<img/.test(hAll)) bad('roster: the open row shows the jersey number, 綜合, position, bats/throws and age, and no photo');
  if (!/右投/.test(render('teams', d, '', 'x', 'all', 'sp高').match(/data-id="sp高"[\s\S]*?<\/li>/)[0])) bad('roster: a pitcher row says 投, a batter row 打');
  if (/class="more"/.test(hAll) || !hAll.includes('href="#teams/x/all/ss"')) bad('roster: nothing is open by default; a card is a link that opens it');
  const op = render('teams', d, '', 'x', 'all', 'ss');
  if ((op.match(/class="ab2"/g) || []).length !== 1 || !/data-id="ss"[\s\S]*?class="ab2"[\s\S]*?打擊[\s\S]*?長打/.test(op) || /球威/.test(op.slice(op.indexOf('data-id="ss"'), op.indexOf('data-id="1b"') > op.indexOf('data-id="ss"') ? op.indexOf('data-id="1b"') : undefined).split('class="ab2"')[1] || '')) bad('roster: the open card shows its own ability keys (batter keys for a batter)');
  /* #379: the open card (only it) shows the temperament: the stored one, else the id default from league/temper.js */
  { const tm = h => [...h.matchAll(/<p class="tmp">脾氣 <b>([^<]+)<\/b><\/p>/g)].map(m => m[1]);
    if (tm(hAll).length || tm(op).length !== 1 || tm(op)[0] !== temperOf({ id: 'ss' })) bad(`roster: only the open card shows 脾氣, the id default (got ${tm(op)})`);
    const dT = { ...d, players: { ...d.players, ss: { ...d.players.ss, temper: '火爆' } } }, dB = { ...d, players: { ...d.players, ss: { ...d.players.ss, temper: 'angry' } } };
    if (tm(render('teams', dT, '', 'x', 'all', 'ss'))[0] !== '火爆' || tm(render('teams', dB, '', 'x', 'all', 'ss'))[0] !== temperOf({ id: 'ss' })) bad('roster: a stored temperament is shown, an invalid one falls back to the id default'); }
  if (!op.includes('href="#teams/x/all"') || op.includes('href="#teams/x/all/ss"')) bad('roster: the open card links back to the list (tap again closes)');
  if (!/球威[\s\S]*?控球/.test(render('teams', d, '', 'x', 'p', 'sp高')) || (render('teams', d, '', 'x', 'p', 'cc').match(/class="ab2"/g) || []).length) bad('roster: a pitcher opens pitcher keys; a card hidden by the filter stays closed');
  const dCatch = build(all.filter(n => n !== 'cc'));
  if (heads(render('teams', dCatch, '', 'x')).includes('捕手') || nm(render('teams', dCatch, '', 'x', 'c')) !== '') bad('roster: a roster with no catcher shows no 捕手 heading');
  if (!/class="empty"/.test(render('teams', dCatch, '', 'x', 'c'))) bad('roster: an empty filter says so');
  const fa = render('fa', combine({ teams: [], players: Object.fromEntries(list.slice(0, 5).map(([n, p]) => [n, { ...p, tier: 3, team: null }])) }), '', 'p');
  if (!fa.includes('class="flt"') || !fa.includes('href="#fa/p"') || nm(fa) !== 'rp高,sp高,sp低' || !/data-id="sp高"[\s\S]*href="#fa\/p\/sp%E9%AB%98"/.test(fa) || /<table/.test(fa)) bad('自由市場 uses the same cards, filter and hash (#fa/<filter>/<id>)');
  const mi = render('minors', combine({ teams: [{ id: 'x', name: '甲隊', roster: [] }], players: Object.fromEntries(list.map(([n, p]) => [n, { ...p, tier: 2 }])) }), '', 'if');
  if (!mi.includes('href="#minors/p@x"') || nm(mi) !== '1b,ss' || /<table/.test(mi)) bad('二軍 rows: filter and team in the hash (#minors/<filter>@<team>/<id>), no table');
  for (const h of [hAll, op, fa, mi]) if (/\sstyle="--tc:(?!#[0-9a-f]{6}")/i.test(h)) bad('roster: the tile colour is a plain hex colour, never data text');
}
const css = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (!/ui\/site\/teams\.css/.test(css)) bad('index.html must load ui/site/teams.css');
if (safeUrl('data:text/html,x') || safeUrl('JavaScript:x') || !safeUrl('https://a.b/c') || !safeUrl('replay/1.json')) bad('safeUrl');

/* the real files, when the league window has published them */
/* 首頁 (#358, #1025): hero = newest finished game, 進球場 button, highlight button only when the data has one, standings share a rank on equal wins, blocks without data are left out */
{
  const h = render('home', full), tie = combine({ teams: { teams: [{ id: 'a', name: 'A隊', record: { w: 2, l: 0 } }, { id: 'b', name: 'B隊', record: { w: 1, l: 1 } }, { id: 'c', name: 'C隊', record: { w: 1, l: 1 } }, { id: 'd', name: 'D隊', record: { w: 0, l: 2 } }] } });
  const ranks = x => [...render('home', x).matchAll(/class="num rk">(\d+)</g)].map(m => m[1]).join();
  if (!h.includes('class="hero"') || !/class="eyebrow">2026-11-22</.test(h) || !render('home', combine({ teams: { teams: teamList }, games: [games[0]] })).includes('href="play.html">進球場<') || !h.includes('href="play.html">進球場<') || h.includes('看重點影片') || !h.includes('href="agent.html">建立我的球員<')) bad('home: hero shows the newest game, 進球場 (the game page when the replay link is unsafe) and 建立我的球員; no highlight link without a highlight');
  /* #1025: one primary button on the front page, 進球場, first in the page; every other link comes after it */
  for (const [x, nm] of [[h, 'full'], [render('home', none), 'no data'], [render('home', noTier), 'no games']]) {
    const prim = [...x.matchAll(/<a class="btn( go)?"[^>]*>([^<]*)</g)];
    if (prim.length !== 1 || !prim[0][1] || prim[0][2] !== '進球場') bad(`home (${nm}): exactly one primary button, 進球場 (got ${prim.map(m => m[2]).join() || 'none'})`);
    else if (x.indexOf('<a ') !== x.indexOf('<a class="btn go"')) bad(`home (${nm}): 進球場 must be the first link on the page`);
  }
  if (!render('home', combine({ teams: { teams: teamList }, games: [{ ...games[0], highlight: 'https://x.y/h.mp4' }] })).includes('>看重點影片<')) bad('home: 看重點影片 appears when the game has a highlight');
  if (ranks(tie) !== '1,2,2,4') bad(`home: standings by wins, equal wins share a rank (got ${ranks(tie)})`);
  if ((h.match(/class="hc"/g) || []).length !== 2 || !h.includes('href="#teams/pheasants"') || !/class="vid"|class="vid" /.test(h) || !h.includes('href="#games"')) bad('home: team cards link to the team page, videos link to 比賽影片');
  const noGames = render('home', noTier), noTeams = render('home', combine({ games })), nothing = render('home', none);
  if (/class="hero"|class="vids"/.test(noGames) || !/aria-label="戰績"/.test(noGames)) bad('home: no games hides the hero and the videos');
  if (/aria-label="戰績"|class="hcards"/.test(noTeams) || !/class="hero"/.test(noTeams)) bad('home: no teams hides 戰績 and the team cards');
  if (!/class="empty"/.test(nothing) || !nothing.includes('href="agent.html">建立我的球員<')) bad('home: no data at all says so and still offers 建立我的球員');
  /* #1450 part 2: first screen = one headline, 進球場 + one outline button; with a remembered player his ball card, 我的球員 instead of 建立我的球員, and his strip */
  const pid = Object.keys(full.players || {})[0];
  if ((h.match(/<h1 /g) || []).length !== 1 || /class="mine"/.test(h) || !/class="bcard make"/.test(h)) bad('home without a player: one headline, the 建立我的球員 card, no 我的球員 strip');
  if (pid) {
    const hm = render('home', full, pid), p = full.players[pid];
    if (!hm.includes('<a class="btn alt" href="#me">我的球員<') || hm.includes('建立我的球員') || !hm.includes(`<div class="bcard" role="img" aria-label="${p.name.replace(/</g, '&lt;').replace(/>/g, '&gt;')}">`) || !/<section class="mine"[^]*class="do-now" href="guild.html#friendly"/.test(hm)) bad('home with a player: his ball card (name escaped), 我的球員 button, his strip with 打友誼賽');
    if (hm.includes('<b>王大明</b>')) bad('home with a player: the name must be escaped');
    if (!hm.includes(`<span class="num">${p.overall}</span>`)) bad('home with a player: the ball card shows his 綜合');
  }
  if (render('home', combine({ teams: { teams: teamList }, games: [{ ...games[0], replay: 'javascript:alert(1)' }] })).includes('javascript:')) bad('home: unsafe replay link is dropped');
}
const real = {}; let any = false;
for (const [k, f] of Object.entries(DATA_FILES)) if (existsSync(path.join(ROOT, f))) { real[k] = JSON.parse(readFileSync(path.join(ROOT, f), 'utf8')); any = true; }
if (any) { const d = combine(real); for (const [tab] of TABS) { const h = render(tab, d, Object.keys(d.players)[0]); if (/undefined|NaN|\[object/.test(h)) bad(`real data/${tab}: bad output`); } }

/* #379 part 15: rivalries from season.json `rivals`, only of a finished season (no spoiler of nights not revealed yet) */
{ const g = { home: 'pheasants', away: 'owls', score: [1, 2] };
  const trial = { trial: true, start: '2026-11-01', seasons: [{ n: 1, rivals: { nemesis: { pheasants: 'owls', owls: 'gone' }, top: { a1: [{ id: 'a3', points: 1.5 }, { id: 'ghost', points: 1 }] } } }, { n: 2, rivals: { nemesis: { owls: 'pheasants' }, top: { a1: [{ id: 'a2', points: 9 }] } } }],
    nights: [{ season: 1, day: 0, phase: 'season', games: [g] }, { season: 2, day: 1, phase: 'season', games: [g] }] };
  const at = today => ({ ...full, trial, today }), riv = h => [...h.matchAll(/<p class="riv">([\s\S]*?)<\/p>/g)].map(m => m[1]), nem = h => [...h.matchAll(/<p class="nem">([^<]*)<\/p>/g)].map(m => m[1]);
  const open = d => render('teams', d, '', 'pheasants', 'all', 'a1');
  const on = open(at('2026-11-02'));
  if (riv(on).length !== 1 || !riv(on)[0].includes('第 1 季') || !riv(on)[0].includes('陳自由') || !riv(on)[0].includes('1.5') || riv(on)[0].includes('ghost') || riv(on)[0].includes('李二軍')) bad(`rivals: the open card shows last season's top grudges, site players only (got ${riv(on)})`);
  if (nem(on).join() !== '宿敵：新竹爆肝貓頭鷹') bad(`rivals: the 宿敵 line is the team card's, opponent on the site only (got ${nem(on)})`);
  if (riv(render('teams', at('2026-11-02'), '', 'pheasants')).length) bad('rivals: a closed card shows no grudge line');
  const first = open(at('2026-11-01'));
  if (riv(first).length || nem(first).length) bad('rivals: the first season (not finished) shows nothing');
  const over = open(at('2026-11-05'));
  if (!riv(over)[0] || !riv(over)[0].includes('第 2 季') || !riv(over)[0].includes('李二軍') || nem(over).join() !== '宿敵：台北房貸帝雉') bad(`rivals: after the run the last season is shown (got ${riv(over)} / ${nem(over)})`);
  if (riv(open(full)).length || nem(open(full)).length || riv(open({ ...full, trial: { ...trial, seasons: [{ n: 1 }, { n: 2 }] }, today: '2026-11-02' })).length) bad('rivals: no file, no date or no rivals key -> no line');
  for (const tab of ['minors', 'fa']) { const id = tab === 'minors' ? 'a2' : 'a3', d = { ...at('2026-11-02'), trial: { ...trial, seasons: [{ n: 1, rivals: { nemesis: {}, top: { [id]: [{ id: 'a1', points: 2 }] } } }, { n: 2 }] } };
    if (!(riv(render(tab, d, '', 'all', id))[0] || '').includes('&lt;b&gt;王大明')) bad(`rivals: the ${tab} open card shows its grudge line, names escaped`); }
}
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8'), page = readFileSync(path.join(ROOT, 'ui/site-page.js'), 'utf8');
if (!/ui\/site-page\.js/.test(html)) bad('index.html must load ui/site-page.js');
if (!/href="play\.html"/.test(html) || !existsSync(path.join(ROOT, 'play.html'))) bad('the data site must link to the game (play.html)');
if (replayLink('https://x.y/v.mp4') !== 'https://x.y/v.mp4' || replayLink('a/b.json?x=1') !== 'play.html') bad('replayLink');
if (/https?:\/\/(?!fonts\.|github\.com\/sunososobro)/.test(html + page)) bad('the data site makes no network call besides its own data files');
/* #1072: 汗水 +N / 10 under 綜合 for a created player that carries a lift; none (a 系統 / 一軍 player) = no row; never a potential */
{ const base = { name: '汗', age: 22, role: 'B', pos: 'SS', overall: 60, abilities: {}, team: null, tier: 3 };
  const sw = lift => render('me', { teams: {}, teamList: [], players: { w1: lift === undefined ? base : { ...base, lift } }, games: [] }, 'w1');
  if (!/<dt>汗水<\/dt><dd>\+6 \/ 10<\/dd>/.test(sw(6))) bad('me: 汗水 +6 / 10 missing for lift 6');
  if (!/<dt>汗水<\/dt><dd>\+0 \/ 10<\/dd>/.test(sw(0))) bad('me: 汗水 +0 / 10 missing for lift 0');
  if (/汗水/.test(sw(undefined))) bad('me: a player without a lift shows 汗水');
  if (/pot/i.test(sw(6))) bad('me: the page mentions the potential'); }
/* #1093 part 1: 下一次覺醒抽 N / 14 from the effort days; hidden at age >= 30 and without effort; never the potential */
{ const base = { name: '汗', age: 22, role: 'B', pos: 'SS', overall: 60, abilities: {}, team: null, tier: 3, lift: 2 };
  const rr = p => render('me', { teams: {}, teamList: [], players: { w1: { ...base, ...p } }, games: [] }, 'w1');
  if (!/<dt>覺醒<\/dt><dd><span class="bar"[^>]*><i style="width:64%"><\/i><\/span> 9 \/ 14<\/dd>/.test(rr({ effort: 9 }))) bad('me: 覺醒 bar + 9 / 14 missing at 9 effort days');
  if (!/ 3 \/ 14<\/dd>/.test(rr({ effort: 17 }))) bad('me: progress must wrap after 14 effort days (17 -> 3 / 14)');
  if (!/ 0 \/ 14<\/dd>/.test(rr({ effort: 0 }))) bad('me: 0 effort days must show 0 / 14');
  if (/覺醒/.test(rr({}))) bad('me: a player without effort shows the roll line');
  if (/覺醒/.test(rr({ effort: 9, age: 30 }))) bad('me: the roll line must be hidden from age 30');
  if (/pot/i.test(rr({ effort: 9 }))) bad('me: the page mentions the potential'); }
/* #1093 part 3: 最多還剩 N 抽 = 30 - age, shown honestly as 0 from 30, only with effort; never the potential */
{ const base = { name: '汗', age: 22, role: 'B', pos: 'SS', overall: 60, abilities: {}, team: null, tier: 3, lift: 2 };
  const rl = p => render('me', { teams: {}, teamList: [], players: { w1: { ...base, ...p } }, games: [] }, 'w1');
  if (!/<dt>剩餘<\/dt><dd>剩 8 抽<\/dd>/.test(rl({ effort: 9 }))) bad('me: 最多還剩 8 抽 missing at age 22');
  if (!/剩 0 抽/.test(rl({ effort: 9, age: 30 }))) bad('me: age 30 must show 最多還剩 0 抽');
  if (!/剩 0 抽/.test(rl({ effort: 9, age: 34 }))) bad('me: age 34 must show 最多還剩 0 抽, never a negative');
  if (/剩 \d+ 抽/.test(rl({}))) bad('me: a player without effort shows rolls left');
  if (/pot/i.test(rl({ effort: 9 }))) bad('me: the page mentions the potential'); }
console.log(problems.length ? problems.map(p => 'FAIL ' + p).join('\n') : `OK site data (${any ? 'real files + ' : ''}fixtures, empty lists, ${TABS.length} tabs)`);
process.exit(problems.length ? 1 : 0);
