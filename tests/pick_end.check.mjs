import { readFileSync, existsSync } from 'node:fs';
/* ui/pick_end.js (#1207 part 4): the end-of-game line of a 預測. Fails when: a pick does not survive the play.html link (pickParam -> parsePick,
 * including ids with a dot like runs-over-8.5); a bad id / p is accepted; a team pick is judged wrong (win, lose, runs over / under, exact line is not over
 * and not under); a player pick is judged at all (the nightly recompute reads those); the line lacks 今晚結算入帳; no pick gives a line. */
import { pickParam, parsePick, judge, endLine, sideOf, finalOf, lastRecord, lastText, pickEntry, resultShown, stampBase, backEntry, GUILD_PAGE } from '../ui/pick_end.js';
import { view } from '../ui/site/me.js';
import * as ENGINE from '../engine/index.js';
import { friendlyOpening } from '../league/friendly.js';

let bad = 0;
const fail = m => { bad++; console.error('pick_end.check FAIL: ' + m); };

for (const c of [{ id: 'win', p: 0.55 }, { id: 'hit', p: 0.31 }, { id: 'runs-over-8.5', p: 0.5 }, { id: 'k-over-4.5', p: 0.2 }, { id: 'ra-max-2', p: 0.8 }]) {
  const t = pickParam(c), back = parsePick(t);
  if (!t || !back || back.id !== c.id || back.p !== c.p) fail(`round trip ${JSON.stringify(c)} -> ${t} -> ${JSON.stringify(back)}`);
}
for (const c of [null, {}, { id: 'win' }, { id: 'win', p: 0 }, { id: 'win', p: 1 }, { id: 'win', p: NaN }, { id: 'Win', p: 0.5 }, { id: 'a b', p: 0.5 }, { id: '<x>', p: 0.5 }]) if (pickParam(c) !== '') fail('bad choice gave a param: ' + JSON.stringify(c));
for (const t of [null, '', 'win', 'win.', 'win.2', 'win.0', '<b>.0.5', 'win.0.5; x']) if (parsePick(t) !== null) fail('bad text parsed: ' + t);

const S = (mine, theirs) => ({ mine, theirs });
const cases = [['win', S(3, 2), true], ['win', S(2, 3), false], ['win', S(2, 2), false], ['lose', S(2, 3), true], ['lose', S(3, 2), false], ['lose', S(2, 2), false],
  ['runs-over-8.5', S(5, 4), true], ['runs-over-8.5', S(4, 4), false], ['runs-under-8.5', S(4, 4), true], ['runs-under-8.5', S(5, 4), false],
  ['runs-over-8', S(4, 4), false], ['runs-under-8', S(4, 4), false], ['runs-over-8', S(5, 4), true]];
for (const [id, s, want] of cases) if (judge(id, s) !== want) fail(`judge ${id} ${s.mine}-${s.theirs} gave ${judge(id, s)}, want ${want}`);
for (const id of ['hit', 'no-hit', 'tb2', 'hr', 'k-over-4.5', 'ra-max-2']) if (judge(id, S(3, 2)) !== null) fail('player pick judged here: ' + id);
for (const s of [null, {}, S(NaN, 1), S(1, undefined)]) if (judge('win', s) !== null) fail('no score judged: ' + JSON.stringify(s));

if (endLine(null, S(1, 0)) !== '') fail('no pick gave a line');
const hit = endLine({ id: 'win', p: 0.5 }, S(3, 2)), miss = endLine({ id: 'win', p: 0.5 }, S(1, 2)), pl = endLine({ id: 'hit', p: 0.3 }, S(1, 2)), tot = endLine({ id: 'runs-over-8.5', p: 0.5 }, S(6, 4));
if (!/猜中了/.test(hit) || /沒猜中/.test(hit)) fail('hit line: ' + hit);
if (!/沒猜中/.test(miss)) fail('miss line: ' + miss);
if (/猜中/.test(pl) || !/你的球員/.test(pl)) fail('player pick line says hit / miss: ' + pl);
if (!/總分/.test(tot) || !/猜中了/.test(tot)) fail('total line: ' + tot);
for (const l of [hit, miss, pl, tot]) { if (!l.endsWith('今晚結算入帳。')) fail('no 結算 ending: ' + l); if (/下注/.test(l)) fail('says 下注: ' + l); }

/* part 5: play.html reads the guild's side from `m=` and the final score from the engine's END frame of the game it plays.
 * Fails when: a bad m gives a side; the score is not the END frame's for that side (sc = [away, home]); side 0 and 1 are not mirror images;
 * a stream without END, or no side, gives a score; the line for a real game disagrees with who won. */
for (const [m, want] of [['1~a~b', 1], ['0~x', 0], ['2~a', null], ['', null], [null, null], ['1', null], ['x~1~a', null]]) if (sideOf(m) !== want) fail(`sideOf ${m} gave ${sideOf(m)}, want ${want}`);
let games = 0;
for (const seed of [7, 1207, 99]) {
  const r = friendlyOpening(`0-1-0-0-${seed}`, ENGINE);
  if (!r.opening) { fail(`friendly game ${seed} did not play: ${r.reason}`); continue; }
  games++;
  const ev = r.opening.game.ev, end = ev[ev.length - 1], sc = end.s1.sc, home = finalOf(ev, 1), away = finalOf(ev, 0);
  if (end.k !== 'END') fail(`game ${seed}: last frame is ${end.k}`);
  if (!home || home.mine !== sc[1] || home.theirs !== sc[0]) fail(`game ${seed}: home score ${JSON.stringify(home)} vs sc ${sc}`);
  if (!away || away.mine !== home.theirs || away.theirs !== home.mine) fail(`game ${seed}: away is not the mirror of home`);
  const won = sc[1] > sc[0], line = endLine({ id: 'win', p: 0.5 }, home);
  if (sc[0] !== sc[1] && /沒猜中/.test(line) === won) fail(`game ${seed}: home won=${won} but line says ${line}`);
  if (finalOf(ev.filter(e => e.k !== 'END'), 1) !== null) fail(`game ${seed}: no END frame still gave a score`);
  if (finalOf(ev, null) !== null || finalOf(ev, 2) !== null || finalOf(null, 1) !== null) fail('no side / no stream gave a score');
}

/* #1449 part 2 (F3): the kept last result and its line on 我的 */
{
  const h = lastRecord({ id: 'win', p: 0.5 }, S(3, 2)), m = lastRecord({ id: 'win', p: 0.5 }, S(1, 2)), p = lastRecord({ id: 'hit', p: 0.3 }, S(1, 2));
  if (!h || h.hit !== true || !m || m.hit !== false || !p || p.hit !== null) fail('lastRecord judged wrong: ' + JSON.stringify([h, m, p]));
  if (lastRecord(null, S(1, 0)) !== null || lastRecord({ id: 'win', p: 0.5 }, null) !== null) fail('no pick / score kept a record');
  if (!/猜中了/.test(lastText(h)) || /沒猜中/.test(lastText(h)) || !/沒猜中/.test(lastText(m)) || /猜中/.test(lastText(p)) || !/3 : 2/.test(lastText(h))) fail('lastText: ' + [lastText(h), lastText(m), lastText(p)]);
  if (lastText(null) !== '' || lastText({ id: 5 }) !== '') fail('bad record gave a line');
  const P = { b1: { name: 'A', role: 'B', age: 20, overall: 50, tier: 3, team: null, place: 'second', pos: 'SS' } };
  const withIt = view({ players: P, lastPick: h }, 'b1'), without = view({ players: P }, 'b1');
  if (!withIt.includes('last-pick') || !withIt.includes('猜中了') || withIt.indexOf('last-pick') > withIt.indexOf('<dl>')) fail('我的 does not show the last result above the numbers');
  if (without.includes('last-pick')) fail('我的 shows a result line with no record');
  if (view({ players: P, lastPick: { id: '<b>', mine: 1, theirs: 0, hit: true } }, 'b1').includes('<b>')) fail('record id not escaped');
}

/* #1449 part 9 (F3 growth): his numbers stamped at the first 我的 visit after the game, then what went up since.
 * Fails when: a record is stamped twice or without a player / id; a gain is not named with its ability and amount; a drop or no change reads as growth;
 * another player's stamp counts; the line still says 今晚結算 once a gain shows, or drops it before. */
{
  const L = { pow: '力量', eye: '選球', con: '打擊' };
  const r = lastRecord({ id: 'win', p: 0.5 }, S(3, 2)), p0 = { overall: 50, abilities: { con: 40, pow: 55, eye: 48, pot: 70 } };
  const st = stampBase(r, p0, 'b1');
  if (!st || st.base.ovr !== 50 || st.base.ab.pow !== 55 || 'pot' in st.base.ab || st.base.id !== 'b1') fail('stampBase: ' + JSON.stringify(st));
  if (stampBase(st, p0, 'b1') !== null || stampBase(r, null, 'b1') !== null || stampBase(r, p0, '') !== null || stampBase(null, p0, 'b1') !== null) fail('stamped twice / without player or id');
  const p1 = { overall: 51, abilities: { con: 39, pow: 57, eye: 49, pot: 72 } };
  const t = lastText(st, p1, L, 'b1');
  if (!/力量 \+2/.test(t) || !/選球 \+1/.test(t) || !/綜合 \+1/.test(t) || /打擊/.test(t) || /潛力|pot/.test(t) || /今晚結算/.test(t) || !/猜中了/.test(t)) fail('growth line: ' + t);
  if (!/今晚結算/.test(lastText(st, p0, L, 'b1')) || !/今晚結算/.test(lastText(st, { overall: 49, abilities: { con: 30 } }, L, 'b1'))) fail('no gain / a drop reads as growth');
  if (!/今晚結算/.test(lastText(st, p1, L, 'b2')) || !/今晚結算/.test(lastText(r, p1, L, 'b1'))) fail('another player or an unstamped record shows growth');
  const P = { b1: { name: 'A', role: 'B', age: 20, overall: 51, tier: 3, team: null, place: 'second', pos: 'SS', abilities: { pow: 57 } } };
  const html = view({ players: P, lastPick: st }, 'b1');
  if (!/長打 \+2/.test(html) || !/綜合 \+1/.test(html)) fail('我的 does not show the growth since the game');
}

/* #1449 part 4 (F4): a pick game opens on the highlights with the result at their end; other links keep the usual buttons. */
{
  const pe = pickEntry('?x=2-3-abc&pk=win.0.55&m=1~a.b');
  if (!pe || !/精華/.test(pe.hl) || !/結果/.test(pe.hl) || !/完整/.test(pe.full)) fail('pick game entry: ' + JSON.stringify(pe));
  for (const s of ['?x=2-3-abc&m=1~a', '?x=2-3-abc&pk=win.0.55', '?pk=win.0.55&m=0~a', '?x=2-3&pk=win.7&m=0~a', '?x=2-3&pk=win.0.5&m=0~a&hl=own', '', null])
    if (pickEntry(s) !== null) fail('not a pick game but got pick entry: ' + s);
  if (!resultShown('終', false) || !resultShown('7', true) || resultShown('7', false) || resultShown('終 ', false)) fail('resultShown');
  /* the highlights end card's buttons and the 「看他的精華」 link once shared id hlEnd, so game.js toggled the wrong one: ids in play.html stay unique */
  const ids = [...readFileSync(new URL('../play.html', import.meta.url), 'utf8').matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) fail('play.html repeats ids: ' + [...new Set(dup)]);
  /* #1637 part 2: the 精華 reel of a guild 友誼賽 (with or without a 預測) has a way back to the guild page, and that page exists; other links get no button */
  for (const s of ['?x=2-3-abc&m=1~a.b', '?x=2-3-abc&pk=win.0.55&m=0~a&me=2&c=xy', '?x=2-3-abc&m=1~a&hl=1']) {
    const be = backEntry(s);
    if (!be || be.href !== GUILD_PAGE || !/球團/.test(be.text)) fail('guild game has no way back: ' + s + ' ' + JSON.stringify(be));
  }
  for (const s of ['?x=2-3-abc', '?x=2-3-abc&o=b3.xyz&m=1~a', '?m=1~a', '?x=2-3&m=2~a', '?t=5-0&hl=1', '?g=1-12', '', null])
    if (backEntry(s) !== null) fail('not a guild game but got a back button: ' + s);
  if (!existsSync(new URL('../' + GUILD_PAGE, import.meta.url))) fail('the back button points at a page that is not there: ' + GUILD_PAGE);
  if (!ids.includes('hlBack')) fail('play.html lost the #hlBack button');
}

if (bad) process.exit(1);
console.log(`pick_end.check OK (${games} real games judged)`);
