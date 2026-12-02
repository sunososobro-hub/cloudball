/* ui/pick_end.js (#1207 part 4): the end-of-game line of a 預測. Fails when: a pick does not survive the play.html link (pickParam -> parsePick,
 * including ids with a dot like runs-over-8.5); a bad id / p is accepted; a team pick is judged wrong (win, lose, runs over / under, exact line is not over
 * and not under); a player pick is judged at all (the nightly recompute reads those); the line lacks 今晚結算入帳; no pick gives a line. */
import { pickParam, parsePick, judge, endLine } from '../ui/pick_end.js';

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

if (bad) process.exit(1);
console.log('pick_end.check OK');
