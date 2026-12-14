/* #1633 part 1: the 今晚 / 上一場 / 成長 summary of 「我的」 (ui/site/me_summary.js). Runs `summaryOf` on fixtures and on the published guild night
 * files, and the real `view` for where the tiles sit. Part 2: the browser copy of the 球團 and the same tiles on the 首頁. Usage: node tests/me_summary.check.mjs */
import { readFileSync, readdirSync } from 'node:fs';
import { summaryOf, summaryHtml, KICKOFF_TEXT, SUM_LABEL, OVR_LO, OVR_HI, GUILD_COPY_KEY, packGuild, readGuild, TIER_SEEN_KEY, packTier, tierMove, guildLineSource } from '../ui/site/me_summary.js';
import { view as homeView, MY_PLAYER } from '../ui/site/home.js';
import { PLAYER_ID_KEY, guildOfAnswer, copyStep } from '../ui/guild_copy.js';
import { MY_PLAYER_KEY } from '../ui/site/shared.js';
import { view, MORE_LABEL } from '../ui/site/me.js';
import { FRIENDLY_HREF } from '../ui/friendly_cta.js';
import { LIFT_MAX } from '../league/training.js';
import { weakestAt } from '../league/callup.js';
import { memberKey, shardUrl, nightLineText } from '../league/guild_lines.js';
import { LINE_COLS, PIT_COLS } from '../league/guild_night.js';

const problems = [], bad = m => problems.push(m);
const same = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const TODAY = '2026-12-13';
/* 一軍 SS of two teams (the 一軍 line of SS = the weaker one, 68), and the visitor's created SS in 二軍 */
const players = () => ({
  s1: { name: '甲', role: 'B', pos: 'SS', age: 27, overall: 68, tier: 1, team: 'pheasants' },
  s2: { name: '乙', role: 'B', pos: 'SS', age: 28, overall: 74, tier: 1, team: 'owls' },
  me: { name: '測試員', role: 'B', pos: 'SS', age: 20, overall: 65, tier: 2, team: null, place: 'second', lift: 3, abilities: { con: 60 } },
});
const G = { id: 'sys-pheasants', name: '台北房貸帝雉', lead: false };
const lock = { date: TODAY, guilds: [{ id: 'sys-pheasants', name: '台北房貸帝雉', base: 'pheasants' }, { id: 'abc123abc123', name: '紅雀團', base: 'owls' }], round: 1, pairs: [{ home: 'abc123abc123', away: 'sys-pheasants' }] };
const night = (date, score) => ({ date, games: [{ home: 'abc123abc123', away: 'sys-pheasants', score }] });

/* state 1: no game yet. A new player with a 球團 seat: tonight at the named kickoff, opponent not guessed; no last game; 汗水 and the line as numbers */
{ const d = { players: players(), myGuild: G, today: TODAY, nights: [] }, s = summaryOf(d, 'me');
  same(s.tonight, { kind: 'guild', state: 'wait', time: KICKOFF_TEXT, guild: G.name }, 'no game yet: tonight');
  same(s.last, null, 'no game yet: last');
  same(s.growth, { sweat: { n: 3, max: LIFT_MAX }, up: false, line: { pos: 'SS', line: 68, ovr: 65, gap: 3 }, move: null }, 'no game yet: growth');
  if (s.growth.line.line !== weakestAt(d.players, 'SS')) bad('the line is the call-up rule\'s own number');
  const h = summaryHtml(d, s);
  for (const t of [SUM_LABEL.tonight, SUM_LABEL.last, SUM_LABEL.growth, KICKOFF_TEXT, G.name, SUM_LABEL.noGame, SUM_LABEL.wait, '+3', '−3']) if (!h.includes(t)) bad(`no game yet: the tiles show ${t}`);
  if (!h.includes(`style="left:${Math.round(100 * (68 - OVR_LO) / (OVR_HI - OVR_LO))}%"`)) bad('the 一軍 line is a mark on the 綜合 scale'); }
if (KICKOFF_TEXT !== '20:00') bad(`kickoff reads 20:00 Taipei, got ${KICKOFF_TEXT}`);

/* state 2: played last night (a loss), paired again tonight on the road */
{ const d = { players: players(), myGuild: G, today: TODAY, lock, nights: [night('2026-12-12', [2, 5])] }, s = summaryOf(d, 'me');
  same(s.tonight, { kind: 'guild', state: 'set', time: KICKOFF_TEXT, guild: G.name, opp: '紅雀團', home: false }, 'played last night: tonight');
  same(s.last, { kind: 'guild', mine: 2, theirs: 5, win: false, date: '12/12', opp: '紅雀團' }, 'played last night: last');
  const h = summaryHtml(d, s);
  if (!h.includes('2 : 5') || !h.includes(`>${SUM_LABEL.loss}<`) || !h.includes(`${G.name} <i>@</i> 紅雀團`)) bad('played last night: score, 敗 and the road pairing are drawn');
  /* tonight's game is over: the night file of today */
  const done = summaryOf({ ...d, nights: [night(TODAY, [4, 3]), ...d.nights] }, 'me');
  same(done.tonight, { kind: 'guild', state: 'done', time: KICKOFF_TEXT, guild: G.name, opp: '紅雀團', home: false, mine: 4, theirs: 3 }, 'tonight over');
  same(done.last, { kind: 'guild', mine: 4, theirs: 3, win: true, date: '12/13', opp: '紅雀團' }, 'tonight over: it is the last game');
  /* the lock pairs others only: his 球團 rests */
  same(summaryOf({ ...d, lock: { ...lock, pairs: [{ home: 'x', away: 'y' }] } }, 'me').tonight.state, 'rest', 'rest night');
  /* yesterday's lock says nothing about tonight; a night dated after today is never "last" */
  same(summaryOf({ ...d, lock: { ...lock, date: '2026-12-12' } }, 'me').tonight.state, 'wait', 'an old lock is not tonight');
  same(summaryOf({ ...d, nights: [night('2026-12-14', [9, 0])] }, 'me').last, null, 'a later night is not last'); }

/* state 3: promoted (一軍): no line to chase; sent down again: the line is back */
{ const P = players(); P.me = { ...P.me, tier: 1, overall: 70 };
  const g = summaryOf({ players: P, myGuild: G, today: TODAY }, 'me').growth;
  same({ up: g.up, line: g.line }, { up: true, line: null }, 'promoted');
  if (!summaryHtml({ players: P }, summaryOf({ players: P, myGuild: G, today: TODAY }, 'me')).includes(`>${SUM_LABEL.up}<`)) bad('promoted: the tile says 一軍');
  P.me = { ...P.me, tier: 2, overall: 68 };
  same(summaryOf({ players: P, myGuild: G, today: TODAY }, 'me').growth.line, { pos: 'SS', line: 68, ovr: 68, gap: 0 }, 'at the line: gap 0'); }

/* no 球團 seat (自由市場, last game off a team): nothing tonight, said with a lock; the last 友誼賽 of this browser is the last game */
{ const P = players(); P.me = { ...P.me, tier: 3, place: 'free', offTeam: true };
  const s = summaryOf({ players: P, today: TODAY, lastPick: { id: 'win', hit: true, mine: 6, theirs: 1 } }, 'me');
  same(s.tonight, { kind: 'none', why: 'free' }, 'no seat: tonight');
  same(s.last, { kind: 'friendly', mine: 6, theirs: 1, win: true }, 'no seat: last = the 友誼賽');
  const h = summaryHtml({ players: P }, s);
  if (!h.includes(SUM_LABEL.free) || !h.includes(SUM_LABEL.friendly) || !h.includes(`>${SUM_LABEL.win}<`)) bad('no seat: 沒有球團, 友誼賽 and 勝 are drawn'); }

/* a league-roster 一軍 player: his team's pairing tonight and his own newest line with that night's score ([away, home]) */
{ const trial = { trial: true, seed: 1, start: '2026-12-11', engine: 'x', seasons: 1, nights: [
    { season: 1, day: 0, phase: 'season', games: [{ home: 'pheasants', away: 'owls', starters: [], score: [1, 3] }] },
    { season: 1, day: 1, phase: 'season', games: [{ home: 'owls', away: 'pheasants', starters: [], score: [7, 2] }] },
    { season: 1, day: 2, phase: 'season', games: [{ home: 'pheasants', away: 'owls', starters: [], score: [0, 0] }] }] };
  const stats = { trial: true, players: { s1: [[1, 0, 4, 4, 1, 0, 0, 0, 0, 0, 0], [1, 1, 5, 4, 2, 0, 0, 1, 1, 0, 0]] }, pitchers: {} };
  const d = { players: players(), teams: [{ id: 'pheasants', name: '帝雉' }, { id: 'owls', name: '貓頭鷹' }], trial, stats, today: TODAY }, s = summaryOf(d, 's1');
  same(s.tonight, { kind: 'team', home: 'pheasants', away: 'owls', date: '12-13' }, 'league player: tonight');
  same(s.last, { kind: 'team', mine: 7, theirs: 2, win: true, date: '12/12', opp: '貓頭鷹', line: '4 打數 2 安打　全壘打 1　保送 1' }, 'league player: last');
  if (!summaryHtml(d, s).includes('貓頭鷹 <i>@</i> 帝雉')) bad('league player: the pairing is drawn away @ home'); }

/* the published files: every guild of the newest night gets its game and a whole-number score, and the tile draws */
{ const dir = new URL('../league/site/guilds/', import.meta.url), files = readdirSync(dir).filter(f => /^night-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();
  if (files.length) { const nights = files.map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))), n0 = nights[0];
    let lk = null; try { lk = JSON.parse(readFileSync(new URL(`lock-${n0.date}.json`, dir), 'utf8')); } catch (e) { lk = null; }
    for (const g of n0.games.filter(x => !String(x.home).startsWith('cpu:')).slice(0, 4)) { const mine = { id: g.home, name: '' };
      const s = summaryOf({ players: players(), myGuild: mine, today: n0.date, nights, lock: lk }, 'me');
      if (!s.last || s.last.kind !== 'guild' || s.last.mine !== g.score[1] || s.last.theirs !== g.score[0]) bad(`${n0.date} ${g.home}: last = the home side of the night file`);
      if (lk && Array.isArray(lk.pairs) && s.tonight.state !== 'done') bad(`${n0.date} ${g.home}: with the lock the night reads done`);
      if (!summaryHtml({ players: players(), myGuild: mine }, s).includes(`${g.score[1]} : ${g.score[0]}`)) bad(`${n0.date} ${g.home}: the score is drawn`); } } }

/* the page: the tiles are layer one (after 打友誼賽, before 細節), once; unknown id or no id draws none */
{ const d = { players: players(), myGuild: G, today: TODAY }, h = view(d, 'me'), at = h.indexOf('class="me-sum"');
  if (h.split('class="me-sum"').length !== 2) bad('view: exactly one summary');
  if (!(at > h.indexOf(`href="${FRIENDLY_HREF}"`) && at < h.indexOf(`<summary>${MORE_LABEL}</summary>`))) bad('view: the summary sits between 打友誼賽 and 細節');
  if (view(d, 'nobody').includes('me-sum') || view(d, '').includes('me-sum')) bad('view: no player, no summary');
  if (summaryOf(d, 'nobody') !== null || summaryHtml(d, null) !== '') bad('no player: null and an empty string'); }
/* #1633 part 2: the browser copy of the 球團 (kept by 我的, read by the 首頁): a round trip for the same player only; nothing kept without a 球團 or a player */
{ const text = packGuild({ ...G, lead: true, members: [{ me: true }] }, 'me');
  same(readGuild(text, 'me'), { id: G.id, name: G.name, lead: true }, 'guild copy: round trip keeps id, name and lead only');
  same(JSON.parse(text).pid, 'me', 'guild copy: kept for his player id');
  same([readGuild(text, 'other'), readGuild(text, ''), readGuild(text, null)], [null, null, null], 'guild copy: another player or no player reads nothing');
  same([packGuild(G, ''), packGuild(G, null), packGuild(null, 'me'), packGuild({ id: '', name: 'x' }, 'me'), packGuild({ id: 'g1' }, 'me')], ['', '', '', '', ''], 'guild copy: nothing to keep packs to an empty text');
  same(['', null, '{', '[]', '7', '{"id":"g1","pid":"me"}', '{"id":7,"name":"x","pid":"me"}'].map(t => readGuild(t, 'me')), [null, null, null, null, null, null, null], 'guild copy: broken text reads nothing');
  same(readGuild(packGuild(G, 36), '36'), { id: G.id, name: G.name, lead: false }, 'guild copy: a numeric id matches its text');
  if (!/^cloudball\./.test(GUILD_COPY_KEY)) bad('guild copy: the key is in the site namespace'); }
/* part 4: guild.html settles the same copy from its GET / create / join answers (ui/guild.js keepGuildCopy -> copyStep) */
{ const srv = { id: G.id, name: G.name, members: [{ me: true, leader: true }, { me: false, leader: false }] };
  same(PLAYER_ID_KEY, MY_PLAYER_KEY, 'guild copy: guild.html reads the player id under the data site\'s key');
  same(guildOfAnswer(srv), { id: G.id, name: G.name, lead: true }, 'guild answer: his 領隊 seat is read');
  same(guildOfAnswer({ ...srv, members: [{ me: false, leader: true }] }).lead, false, 'guild answer: another member leading is not his');
  same(readGuild(copyStep({ ok: true, guild: srv }, '36').save, '36'), { id: G.id, name: G.name, lead: true }, 'guild page: a 球團 answer saves the copy 我的 would');
  same(copyStep({ ok: true, guild: srv }, '36').save, packGuild(guildOfAnswer(srv), '36'), 'guild page: the same text 我的 writes');
  same([copyStep({ ok: true }, '36'), copyStep({ ok: true, guild: null, invite: { id: 'g9' } }, '36')], [{ drop: true }, { drop: true }], 'guild page: an answer with no 球團 drops the copy');
  same([copyStep(null, '36'), copyStep({ ok: false, why: 'closed' }, '36'), copyStep({ ok: true, guild: srv }, ''), copyStep({ ok: true, guild: { id: 'g1' } }, '36')], [null, null, null, null], 'guild page: no answer, no player id or a nameless guild leaves the copy alone'); }
/* the 首頁: a visitor with a player gets the same tiles, once, inside the 我的球員 strip; with the copy read back the pairing names his 球團; no player = none */
{ const base = { players: players(), teams: [], games: [], today: TODAY, lock, nights: [night('2026-12-12', [2, 5])] };
  const d = { ...base, myGuild: readGuild(packGuild(G, 'me'), 'me') }, h = homeView(d, 'me'), from = h.indexOf(`aria-label="${MY_PLAYER}"`), at = h.indexOf('class="me-sum"');
  if (h.split('class="me-sum"').length !== 2) bad('home: exactly one summary');
  if (!(from >= 0 && at > from && at < h.indexOf('</section>', at) && h.indexOf('</section>', from) > at)) bad('home: the summary sits inside the 我的球員 strip');
  if (!h.includes(summaryHtml(d, summaryOf(d, 'me')))) bad('home: the tiles are the ones 我的 draws');
  if (!h.includes(`${G.name} <i>@</i> 紅雀團`) || !h.includes('2 : 5')) bad('home: tonight\'s pairing and the last score are drawn from the copy');
  /* no copy yet (我的 never opened): the seat still reads 20:00 and never guesses the opponent */
  const cold = homeView(base, 'me');
  if (!cold.includes(KICKOFF_TEXT) || !cold.includes(SUM_LABEL.wait) || cold.includes('紅雀團')) bad('home without a copy: kickoff time, no guessed opponent');
  if (homeView(d, '').includes('me-sum') || homeView(d, 'nobody').includes('me-sum')) bad('home: no player, no summary'); }
/* #1633 part 3: promoted / sent down is an event, against the tier this browser last showed (kept per player id) */
{ const P = players(), d0 = { players: P, myGuild: G, today: TODAY }, seen2 = packTier(P.me, 'me');
  same(JSON.parse(seen2), { pid: 'me', tier: 2 }, 'tier copy: player id and tier');
  same(summaryOf({ ...d0, tierSeen: seen2 }, 'me').growth.move, null, 'same tier: no event');
  same(summaryOf(d0, 'me').growth.move, null, 'nothing kept yet: no event (the first visit is not a promotion)');
  const up = { ...P, me: { ...P.me, tier: 1, overall: 70 } }, su = summaryOf({ ...d0, players: up, tierSeen: seen2 }, 'me');
  same(su.growth.move, { dir: 'up', from: 2, to: 1 }, 'promoted: up 2 -> 1');
  const hu = summaryHtml({ players: up }, su);
  if (!hu.includes('class="ms-move up"') || !hu.includes(`↑ ${SUM_LABEL.moveUp}一軍`)) bad('promoted: the 成長 tile says ↑ 升上一軍');
  if (hu.indexOf('ms-move') < hu.indexOf(`<h3>${SUM_LABEL.growth}</h3>`)) bad('promoted: the event sits in the 成長 tile');
  const sd = summaryOf({ ...d0, tierSeen: packTier(up.me, 'me') }, 'me');
  same(sd.growth.move, { dir: 'down', from: 1, to: 2 }, 'sent down: 1 -> 2');
  if (!summaryHtml(d0, sd).includes(`↓ ${SUM_LABEL.moveDown}二軍`)) bad('sent down: the tile says ↓ 降到二軍');
  same(summaryOf({ ...d0, tierSeen: packTier(up.me, 'other') }, 'me').growth.move, null, 'a copy of another player: no event');
  same(['', null, '{', '[]', '{"pid":"me"}', '{"pid":"me","tier":0}'].map(t => tierMove(t, P.me, 'me')), [null, null, null, null, null, null], 'broken copy: no event');
  same([packTier(P.me, ''), packTier({ tier: null }, 'me'), packTier(null, 'me')], ['', '', ''], 'tier copy: nothing to keep packs to an empty text');
  if (summaryHtml(d0, summaryOf(d0, 'me')).includes('ms-move')) bad('no event: no mark');
  if (!/^cloudball\./.test(TIER_SEEN_KEY)) bad('tier copy: the key is in the site namespace'); }
/* #1633 part 5: 上一場 of a 球團 game carries his own line of that night, read from the season's line shard */
{ const key = memberKey(G.id, '測試員'), nightN = { ...night('2026-12-12', [2, 5]), season: 3, night: 7 };
  const d = { players: players(), myGuild: G, today: TODAY, lock, nights: [nightN] };
  same(guildLineSource(d, 'me'), { url: shardUrl(3, key), key }, 'part 5: the shard to fetch is the season of the newest night');
  same(guildLineSource({ ...d, myGuild: undefined }, 'me'), null, 'part 5: no 球團, nothing to fetch');
  same(guildLineSource({ ...d, nights: [night('2026-12-12', [2, 5])] }, 'me'), null, 'part 5: a night file without season / night number, nothing to fetch');
  same(guildLineSource({ ...d, nights: [] }, 'me'), null, 'part 5: no night, nothing to fetch');
  const bat = [7, 5, 4, 2, 1, 0, 1, 1, 0, 0], pit = [7, 24, 18, 7, 1, 2];   /* [night, ...LINE_COLS], [night, ...PIT_COLS] */
  if (bat.length !== LINE_COLS.length + 1 || pit.length !== PIT_COLS.length + 1) bad('part 5: the fixture rows follow the shard columns');
  same(nightLineText({ [key]: [[6, 3, 3, 0, 0, 0, 0, 0, 0, 0], bat] }, key, 7), '4 打數 2 安打　全壘打 1　保送 1', 'part 5: a batter\'s line of that night only');
  same(nightLineText({ [key]: [pit] }, key, 7), '6 局　面對 24 人　失 2 分　K 7　BB 1', 'part 5: a pitcher\'s line');
  same(nightLineText({ [key]: [pit, bat] }, key, 7), '6 局　面對 24 人　失 2 分　K 7　BB 1　4 打數 2 安打　全壘打 1　保送 1', 'part 5: pitching first, then batting');
  same(nightLineText({ [key]: [bat] }, key, 8), '', 'part 5: no row that night');
  same(nightLineText(null, key, 7), '', 'part 5: no shard');
  same(nightLineText({ [key]: [[7, 'x', 1, 1, 1, 1, 1, 1, 1, 1]] }, key, 7), '', 'part 5: a broken row is skipped');
  const s = summaryOf({ ...d, guildShard: { [key]: [bat] } }, 'me');
  same(s.last, { kind: 'guild', mine: 2, theirs: 5, win: false, date: '12/12', opp: '紅雀團', line: '4 打數 2 安打　全壘打 1　保送 1' }, 'part 5: 上一場 carries his line');
  if (!summaryHtml(d, s).includes('<small>4 打數 2 安打')) bad('part 5: the tile draws his line');
  same(summaryOf({ ...d, guildShard: {} }, 'me').last.line, undefined, 'part 5: the shard has no row of his: no line, the score still shows');
  same(summaryOf({ ...d, guildShard: { [memberKey(G.id, '別人')]: [bat] } }, 'me').last.line, undefined, 'part 5: another member\'s row is never his'); }
/* part 6: tonight says whether the lock lists his player (name match on the lock guild's members) */
{ const mk = members => ({ ...lock, guilds: lock.guilds.map(g => g.id === G.id ? { ...g, members } : g) });
  const base = { players: players(), myGuild: G, today: TODAY, nights: [] };
  const mem = n => ({ leader: false, coach: false, player: { name: n, kind: 'B', ovr: 65, pos: 'SS' } });
  const inD = { ...base, lock: mk([mem('別人'), mem('測試員')]) }, outD = { ...base, lock: mk([mem('別人')]) };
  same(summaryOf(inD, 'me').tonight.in, true, 'part 6: his name is in the lock');
  same(summaryOf(outD, 'me').tonight.in, false, 'part 6: his name is not in the lock');
  same(summaryOf({ ...base, lock }, 'me').tonight.in, undefined, 'part 6: a lock without a member list says nothing');
  if (!summaryHtml(inD, summaryOf(inD, 'me')).includes(SUM_LABEL.inLock)) bad('part 6: the tile says he is on the list');
  if (!summaryHtml(outD, summaryOf(outD, 'me')).includes(SUM_LABEL.outLock)) bad('part 6: the tile says he is off the list');
  const h = summaryHtml({ ...base, lock }, summaryOf({ ...base, lock }, 'me'));
  if (h.includes(SUM_LABEL.inLock) || h.includes(SUM_LABEL.outLock)) bad('part 6: no member list, no claim'); }
/* names are escaped */
{ const d = { players: players(), myGuild: { id: 'g1', name: '<b>x</b>' }, today: TODAY };
  if (summaryHtml(d, summaryOf(d, 'me')).includes('<b>x</b>')) bad('a guild name is escaped'); }

if (problems.length) { for (const p of problems) console.error('FAIL', p); process.exit(1); }
console.log('me_summary: ok');
