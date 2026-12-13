/* ui/friendly_log.js (#1634 part 3): the 友誼賽 this browser started and the result card the guild page draws on return.
 * Fails when
 *   - the stored list is not newest first, keeps more than LOG_KEEP, keeps one link twice, keeps a link that is not a play.html link, or bad stored text throws,
 *   - the card of a game kept at 開始 (stored, read back, never watched) is not the card of the same game played to the end: score, verdict, his line,
 *     the pick's verdict, the growth number (a hit's oddsOf(pay(p)), a miss +0.0, no pick NO_PICK_GAIN), or two reads give other bytes,
 *   - a game that did not count shows a growth number, the turns line is drawn for another day or is not the caller's number,
 *   - a playerless 領隊 is shown growth, or the card / rows do not link the game,
 *   - (#1634 part 5) the last-friendly record of a game with no pick, or one never watched, does not give 我的's 上一場 tile the card's score,
 *     opponent and his line, does not survive storage, keeps bad text, or loses to an older 球團 night / to the older finished pick.
 * Usage: node tests/friendly_log.check.mjs */
import * as engine from '../engine/index.js';
import { LOG_KEY, LOG_KEEP, LAST_KEY, readLog, keepGame, batText, pitText, cardOf, rowText, resultCard, logList, lastFriendly, readLast } from '../ui/friendly_log.js';
import { summaryOf, summaryHtml, SUM_LABEL } from '../ui/site/me_summary.js';
import { friendlyResultAt } from '../league/friendly_result.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { guildPlay, myMemberIndex } from '../league/practice_guild.js';
import { parseFriendly, friendlyOpening } from '../league/friendly.js';
import { pay, oddsOf } from '../league/predict.js';
import { NO_PICK_GAIN } from '../ui/friendly_start.js';
import { pickParam } from '../ui/pick_end.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_log.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), DAY = '2026-12-13', load = async () => engine, OF = 3;
const q = link => new URLSearchParams(link.replace(/^[^?]*\?/, ''));

function started(kind, pos, i, pk) {
  const PID = `fa-${kind}${i}`, pl = { name: kind === 'bat' ? `Bea Bat${i}` : `Pip Arm${i}`, kind, ovr: 70, pos };
  const pool = teamIds.map((t, k) => ({ kind: 'team', id: k }));
  const opp = opponentForGame({ day: DAY, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
  const view = freeView(PID, pl), me = myMemberIndex({ ...view, members: view.members.map(x => ({ ...x, me: true })) });
  const link = friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], seed: 2000 + i, commit: '', teamIds }).link.replace(/&e=$/, '');
  return { link: `${link}${pk ? `&pk=${pickParam(pk)}` : ''}&me=${me}`, opp: TEAMS[Number(opp.id)].short, name: pl.name };
}
/* the game play.html plays for the link, to the end */
function finished(link) {
  const p = q(link), x = p.get('x'), a = parseFriendly(x), gp = guildPlay(x, p.get('m'), ROSTERS, p.get('n'));
  const side = Number(/^([01])~/.exec(p.get('m'))[1]), game = friendlyOpening(x, engine, gp.rosters).opening.game;
  return { side, game, sc: game.final.sc };
}
const read = async link => { const r = await friendlyResultAt(link, { load, base: ROSTERS }); if (r.status !== 'ok') throw new Error(`${link}: ${r.status} ${r.reason}`); return r.result; };

/* 1. the stored list */
{
  const e = n => ({ link: `play.html?x=0-1-0-0-${n}&m=1~b.SS.70.A`, opp: '熊', label: '有安打', day: DAY, n: 1, of: OF, lead: false });
  let log = [];
  for (let n = 1; n <= LOG_KEEP + 3; n++) log = keepGame(log, e(n));
  if (log.length !== LOG_KEEP) fail(`keeps ${log.length} games, not ${LOG_KEEP}`);
  if (log[0].link !== e(LOG_KEEP + 3).link || log[LOG_KEEP - 1].link !== e(4).link) fail('the list is not newest first');
  log = keepGame(log, { ...e(LOG_KEEP + 1), label: '勝' });
  if (log.length !== LOG_KEEP || log[0].label !== '勝' || log.filter(x => x.link === log[0].link).length !== 1) fail('the same link is kept twice or not moved to the front');
  if (JSON.stringify(readLog(JSON.stringify(log))) !== JSON.stringify(log)) fail('the list does not survive JSON');
  for (const link of ['javascript:alert(1)', 'https://example.com/play.html?x=1', 'play.html?x=<script>', '', null])
    if (keepGame([], { ...e(1), link }).length || readLog(JSON.stringify([{ ...e(1), link }])).length) fail(`a link that is not a play.html link was kept: ${link}`);
  for (const t of [null, '', '{', '{"a":1}', '[1,null,"x"]']) if (readLog(t).length) fail(`bad stored text gave entries: ${t}`);
  const odd = readLog(JSON.stringify([{ ...e(1), n: 7, of: OF, day: 'today', opp: 'x'.repeat(99), lead: 'yes' }]))[0];
  if (odd.n !== 0 || odd.day !== '' || odd.opp.length > 24 || odd.lead !== false) fail(`odd fields were not cleaned: ${JSON.stringify(odd)}`);
  if (!LOG_KEY.startsWith('cloudball.')) fail('LOG_KEY is not under cloudball.');
}

/* 2. the card of a game kept at 開始 = the game played to the end */
let hits = 0, misses = 0, none = 0;
for (let i = 0; i < 10; i++) {
  for (const pk of [null, { id: 'hit', p: 0.62, label: '有安打' }, { id: 'win', p: 0.5, label: '勝' }]) {
    const s = started('bat', 'SS', i, pk);
    const [entry] = readLog(JSON.stringify(keepGame([], { link: s.link, opp: s.opp, label: pk ? pk.label : '', day: DAY, n: 1, of: OF, lead: false })));
    if (!entry) { fail(`game ${i} was not kept`); continue; }
    const r = await read(entry.link), F = finished(entry.link), card = cardOf(entry, r, { today: DAY, left: 2 });
    if (card.score !== `${F.sc[F.side]} : ${F.sc[1 - F.side]}`) fail(`${s.link}: card score ${card.score}, the game ended ${F.sc} (side ${F.side})`);
    if (card.verdict !== (F.sc[F.side] > F.sc[1 - F.side] ? '勝' : F.sc[F.side] < F.sc[1 - F.side] ? '敗' : '平手')) fail(`${s.link}: verdict ${card.verdict}`);
    if (!card.title.includes(s.opp)) fail(`${s.link}: the card does not name the opponent`);
    const rows = F.game.batters[F.side].map((n, k) => (n === s.name ? F.game.stats[F.side][k] : null)).filter(Boolean), sum = k => rows.reduce((t, x) => t + x[k], 0);
    if (!rows.length || card.line !== `${s.name}　${batText({ ab: sum('ab'), h: sum('h'), hr: sum('hr'), rbi: sum('rbi'), bb: sum('bb'), k: sum('k') })}`) fail(`${s.link}: his line 「${card.line}」 is not the game's`);
    if (!card.line.includes(`${sum('ab')} 打數 ${sum('h')} 安打`)) fail(`${s.link}: his line has no at-bats and hits`);
    if (!pk) {
      none++;
      if (card.pick !== '沒選預測' || !card.gain.includes(`成長 ${NO_PICK_GAIN}`)) fail(`${s.link}: no pick must show ${NO_PICK_GAIN}: ${card.pick} / ${card.gain}`);
    } else {
      const hit = r.pick.hit, want = hit ? `+${oddsOf(pay(pk.p)).toFixed(1)}` : '+0.0';
      if (pk.id === 'win' && hit !== (F.sc[F.side] > F.sc[1 - F.side])) fail(`${s.link}: the win pick is not the score`);
      if (!card.pick.includes(`「${pk.label}」`) || !card.pick.includes(hit ? '猜中了' : '沒猜中')) fail(`${s.link}: pick line ${card.pick} (hit ${hit})`);
      if (!card.gain.includes(want) || !card.gain.includes('今晚結算')) fail(`${s.link}: gain line ${card.gain}, want ${want}`);
      if (hit) hits++; else misses++;
    }
    if (card.turns !== '今天還有 2 場算數') fail(`turns line ${card.turns}`);
    /* abandoned and finished are the same entry: a second read later gives the same bytes */
    const again = cardOf(readLog(JSON.stringify([entry]))[0], await read(entry.link), { today: DAY, left: 2 });
    if (JSON.stringify(again) !== JSON.stringify(card)) fail(`${s.link}: a second read gave another card`);
    const row = rowText(entry, r);
    if (!row.includes(card.score) || !row.includes(s.opp) || (pk && !row.includes(pk.label))) fail(`${s.link}: row ${row}`);
  }
}
if (!hits || !misses || none !== 10) fail(`too few judged cards: ${hits} hit, ${misses} missed, ${none} without a pick`);

/* 3. counting, turns, 領隊, a starter */
{
  const s = started('bat', 'SS', 1, { id: 'win', p: 0.5 }), r = await read(s.link), e = (o = {}) => keepGame([], { link: s.link, opp: s.opp, label: '勝', day: DAY, n: 1, of: OF, lead: false, ...o })[0];
  const off = cardOf(e({ n: 0 }), r, { today: DAY, left: 0 });
  if (/\+\d/.test(off.gain) || !off.gain.includes('不算數') || !off.gain.includes(`${OF} 場`)) fail(`a game that did not count shows growth: ${off.gain}`);
  if (/\+\d/.test(rowText(e({ n: 0 }), r))) fail('a row of a game that did not count shows growth');
  if (off.turns !== '今天算數的場次打完了，再打是好玩的') fail(`no turns left: ${off.turns}`);
  if (cardOf(e(), r, { today: '2026-12-14', left: 3 }).turns !== '') fail('the turns line is drawn for another day');
  if (cardOf(e({ n: 2 }), r, { today: DAY }).turns !== '今天還有 1 場算數') fail('without the server count the card must use the entry (3 - 2)');
  if (cardOf(e({ n: 0 }), r, { today: DAY }).turns !== '') fail('an uncounted game with no server count must not guess the turns');
  const boss = cardOf(e({ lead: true }), r, { today: DAY, left: 1 });
  if (/成長/.test(boss.gain) || /成長/.test(rowText(e({ lead: true }), r))) fail(`a playerless 領隊 is shown growth: ${boss.gain}`);
  if (!cardOf(e({ lead: true, label: '' }), { ...r, pick: null }, { today: DAY }).pick.includes('不算數')) fail('a 領隊 game with no pick must say it does not count');

  const p = started('pit', 'SP', 0, null), pr = await read(p.link), pc = cardOf(keepGame([], { link: p.link, opp: p.opp, day: DAY, n: 1, of: OF })[0], pr, { today: DAY });
  if (!pr.pit || pc.line !== `${p.name}　${pitText(pr.pit)}` || !pc.line.includes(`三振 ${pr.pit.k}`)) fail(`starter line: ${pc.line}`);
  if (pitText({ outs: 19, h: 5, r: 2, k: 7, bb: 0 }) !== '投 6.1 局・被安打 5・失 2 分・三振 7') fail(`pitText: ${pitText({ outs: 19, h: 5, r: 2, k: 7, bb: 0 })}`);
  if (batText({ ab: 4, h: 2, hr: 1, rbi: 3, bb: 0, k: 1 }) !== '4 打數 2 安打・1 全壘打・3 打點・1 三振') fail(`batText: ${batText({ ab: 4, h: 2, hr: 1, rbi: 3, bb: 0, k: 1 })}`);

  /* 4. the DOM: every text of the card is on it, the card and each row link the game */
  const node = tag => { const n = { tag, className: '', textContent: '', kids: [], attrs: {}, setAttribute(k, v) { n.attrs[k] = String(v); }, append(...xs) { n.kids.push(...xs); } }; return n; };
  const doc = { createElement: node }, all = n => [n, ...n.kids.flatMap(all)], card = cardOf(e(), r, { today: DAY, left: 2 });
  const box = resultCard(doc, card, s.link), texts = all(box).map(n => n.textContent);
  for (const k of ['title', 'score', 'verdict', 'line', 'pick', 'gain', 'turns']) if (!texts.includes(card[k])) fail(`the card does not show its ${k}: ${card[k]}`);
  if (all(box).filter(n => n.tag === 'a' && n.attrs.href === s.link).length !== 1) fail('the card does not link the game once');
  if (all(resultCard(doc, { ...card, gain: '', turns: '' }, s.link)).some(n => n.tag === 'p' && n.textContent === '' && !n.kids.length)) fail('an empty line is drawn');
  const ul = logList(doc, [{ text: 'a', href: s.link }, { text: 'b', href: p.link }]);
  if (ul.kids.length !== 2 || ul.kids[1].kids[0].attrs.href !== p.link || !ul.kids[0].textContent.startsWith('a')) fail('the rows do not link their games');
}

/* 5. 我的 上一場 (#1634 part 5): any 友誼賽 read back, no pick and never watched included, is his last game */
{
  const me = { name: '測試員', role: 'B', pos: 'SS', age: 20, overall: 65, tier: 2, team: null, place: 'second', lift: 0 }, players = { me };
  for (const [i, pk] of [[3, null], [4, { id: 'win', p: 0.5, label: '勝' }]]) {
    const s = started('bat', 'SS', i, pk), entry = keepGame([], { link: s.link, opp: s.opp, label: pk ? pk.label : '', day: DAY, n: 1, of: OF })[0];
    const r = await read(entry.link), card = cardOf(entry, r, { today: DAY }), rec = readLast(JSON.stringify(lastFriendly(entry, r)));
    if (!rec) { fail(`${s.link}: no last-friendly record`); continue; }
    const last = summaryOf({ players, today: DAY, nights: [], lastFriendly: rec }, 'me').last;
    if (!last || last.kind !== 'friendly' || `${last.mine} : ${last.theirs}` !== card.score || last.opp !== s.opp || `${s.name}　${last.line}` !== card.line || last.date !== '12/13') fail(`${s.link}: 上一場 ${JSON.stringify(last)} is not the card ${card.score} / ${card.line}`);
    const h = summaryHtml({ players }, summaryOf({ players, today: DAY, lastFriendly: rec }, 'me'));
    if (h.includes(SUM_LABEL.noGame) || !h.includes(card.score) || !h.includes(SUM_LABEL.friendly) || !h.includes(s.opp)) fail(`${s.link}: the tile still says ${SUM_LABEL.noGame} or misses the score / opponent`);
    const older = { id: 'win', hit: true, mine: 99, theirs: 0 };
    if (summaryOf({ players, today: DAY, lastFriendly: rec, lastPick: older }, 'me').last.mine === 99) fail('an older finished pick beats the newest 友誼賽 read back');
    const G = { id: 'gx', name: '球團' }, nights = d => [{ date: d, games: [{ home: 'gx', away: 'gy', score: [1, 2] }] }];
    if (summaryOf({ players, myGuild: G, today: DAY, nights: nights('2026-12-12'), lastFriendly: rec }, 'me').last.kind !== 'friendly') fail('a 友誼賽 today loses to yesterday\'s 球團 night');
    if (summaryOf({ players, myGuild: G, today: DAY, nights: nights(DAY), lastFriendly: rec }, 'me').last.kind !== 'guild') fail('the same day\'s 球團 night must stay the last game');
  }
  const ok = { link: 'play.html?x=0-1-0-0-1&m=1~b.SS.70.A', mine: 3, theirs: 2, day: DAY, opp: '熊', line: '' };
  for (const t of [null, '', '{', JSON.stringify({ ...ok, link: 'javascript:alert(1)' }), JSON.stringify({ ...ok, mine: -1 }), JSON.stringify({ ...ok, theirs: 'x' })]) if (readLast(t)) fail(`bad last-friendly text was kept: ${t}`);
  const odd = readLast(JSON.stringify({ ...ok, day: 'today', opp: 'x'.repeat(99), line: 'y'.repeat(999) }));
  if (!odd || odd.day !== '' || odd.opp.length > 24 || odd.line.length > 80) fail(`odd last-friendly fields were not cleaned: ${JSON.stringify(odd)}`);
  if (!LAST_KEY.startsWith('cloudball.') || LAST_KEY.startsWith(LOG_KEY)) fail('LAST_KEY must be under cloudball. and outside the per-guild list keys');
  const esc = summaryHtml({ players }, summaryOf({ players, today: DAY, lastFriendly: readLast(JSON.stringify({ ...ok, opp: '<b>x</b>', line: '<i>y</i>' })) }, 'me'));
  if (esc.includes('<b>x</b>') || esc.includes('<i>y</i>')) fail('the opponent / line of the last 友誼賽 are not escaped');
}

if (bad) { console.error(`friendly_log.check: ${bad} failure(s)`); process.exit(1); }
console.log(`friendly_log.check OK (${hits + misses + none} cards from kept links: ${hits} hit, ${misses} missed, ${none} without a pick; list, turns, 領隊, starter, DOM)`);
