/* 看他的打席 check (#804 part 8, plain Node). Plays the shipped 一軍 試跑 record 1-0 (and the first 二軍 record) with this
 * checkout's engine and the record's own rosters (the score may differ from the record: its engine is a pinned commit), then fails when
 *   - a lineup batter's PA starts (render/pa_start.js) are not one per `pa_end` of his name and team in the stream, or not in game order,
 *   - a start frame is not a pitch to him, or its seek time is not PA_LEAD_S before that pitch,
 *   - a starting pitcher's first start is not his first pitch, or a bad / unknown id gives a jump,
 *   - #1299 part c, the highlight clip (paClipSegments): a play that is not a PA-ending pitch to / by him, segments out of order or
 *     overlapping, a segment not CLIP_LEAD_S before its first play, a clip over HL_MAX_SEC, a batter clip that drops a PA when all
 *     of them fit, a starting pitcher with no clip, or a bad id with a clip,
 *   - the game is changed by the lookup (rule 10). The 我的球員 `&p=<id>` links: tests/player_stats.check.mjs.
 * Usage: node tests/pa_start.check.mjs */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = p => import(pathToFileURL(path.join(ROOT, p)));
const E = await imp('engine/index.js');
const PS = await imp('render/pa_start.js');
const { lineupsByFrame } = await imp('render/lineup.js');
const TG = await imp('league/trial_games.js');
const problems = [], bad = s => problems.push(s);
const eq = (a, b, what) => { if (a !== b) bad(`${what}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`); };
const json = p => JSON.parse(readFileSync(path.join(ROOT, p), 'utf8'));

const recs = [TG.trialRecord(json(TG.TRIAL_GAMES_FILE), '1-0'), json('league/site/farm_games.json').find(r => r && r.opts && Array.isArray(r.opts.rosters))];
let checked = 0;
for (const rec of recs) {
  if (!rec) { bad('no shipped record to replay'); continue; }
  const T = rec.teams || [0, 1], R = T.map(t => rec.opts.rosters[t]), A = rec.opts.rosters, g = E.simGame(rec.seed, rec.decisions || {}, { ...rec.opts, teams: rec.teams || [0, 1] });
  const before = JSON.stringify(g.ev), L = lineupsByFrame(g.ev, g.stream, R);
  for (const t of [0, 1]) for (const b of (R[t] && R[t].bat) || []) {
    const s = PS.paStarts(g, A, b.id, T), ends = g.stream.filter(x => x.type === 'pa_end' && x.team === t && x.batter === b.name).length;
    eq(s.length, ends, `${rec.seed} ${b.id}: PA starts = his pa_end events`); checked++;
    s.forEach((x, k) => { const e = g.ev[x.i];
      if (!e || e.k !== 'P' || !L.batterOf(e) || L.batterOf(e).id !== b.id) bad(`${b.id}: start ${k} is not a pitch to him`);
      else eq(x.t, Math.max(0, e.t - PS.PA_LEAD_S), `${b.id}: start ${k} seek time`);
      if (k && s[k - 1].i >= x.i) bad(`${b.id}: starts out of order`); });
  }
  for (const t of [0, 1]) { if (!R[t]) continue; const first = g.ev.find(e => e.k === 'P' && e.pit && e.pit[0] === t), sp = first && R[t].pit[first.pit[1]];
    if (!sp) { bad(`${rec.seed}: no starting pitcher for team ${t}`); continue; }
    const j = PS.paJump(g, A, sp.id, T); if (!j || g.ev[j.i] !== first) bad(`${sp.id}: pitcher jump is not his first pitch`);
    else if (!j.note.includes('投球')) bad(`${sp.id}: pitcher note`); }
  const b0 = (R[0] || R[1]).bat[0], j0 = PS.paJump(g, A, b0.id, T);
  if (!j0 || !j0.note.includes(`共 ${j0.n} 個`)) bad('batter jump note');
  for (const id of ['nobody-here', 'bad id!', '', null]) if (PS.paJump(g, A, id, T)) bad(`id ${JSON.stringify(id)} gave a jump`);
  /* #1299 part c: the highlight clip */
  const clipOk = (id, mine, who) => {
    const segs = PS.paClipSegments(g, A, id, T), all = g.ev.map((e, i) => (e.k === 'P' && e.pa && mine(e) ? i : -1)).filter(i => i >= 0);
    let total = 0, prevEnd = -1;
    segs.forEach((s, k) => {
      total += s.end - s.start;
      if (s.start < prevEnd) bad(`${who}: clip segment ${k} overlaps or is out of order`);
      prevEnd = s.end;
      eq(s.start, Math.max(0, g.ev[s.first].t - PS.CLIP_LEAD_S), `${who}: clip segment ${k} start`);
      for (const i of s.plays) if (!all.includes(i)) bad(`${who}: clip play ${i} is not a PA-ending pitch of his`);
    });
    if (total > PS.HL_MAX_SEC + 1e-9) bad(`${who}: clip ${total.toFixed(1)} s > HL_MAX_SEC`);
    const full = all.reduce((a, i) => { const e = g.ev[i]; return a + Math.min(g.dur, e.t + Math.min(e.d || 0, PS.CLIP_PLAY_MAX) + PS.CLIP_TAIL_S) - Math.max(0, e.t - PS.CLIP_LEAD_S); }, 0);
    const n = segs.reduce((a, s) => a + s.plays.length, 0);
    if (full <= PS.HL_MAX_SEC && n !== all.length) bad(`${who}: clip has ${n} of ${all.length} plays though all fit`);
    if (all.length && !n) bad(`${who}: no clip`);
    return n;
  };
  for (const t of [0, 1]) for (const b of (R[t] && R[t].bat) || []) clipOk(b.id, e => { const x = L.batterOf(e); return x && x.id === b.id; }, `${rec.seed} ${b.id}`);
  for (const t of [0, 1]) { const first = g.ev.find(e => e.k === 'P' && e.pit && e.pit[0] === t), sp = first && R[t] && R[t].pit[first.pit[1]];
    if (sp && !clipOk(sp.id, e => e.pit[0] === t && R[t].pit[e.pit[1]] === sp, `${rec.seed} ${sp.id}`)) bad(`${sp.id}: pitcher clip empty`); }
  for (const id of ['nobody-here', 'bad id!', '', null]) if (PS.paClipSegments(g, A, id, T).length) bad(`id ${JSON.stringify(id)} gave a clip`);
  eq(PS.paStarts(g, null, b0.id, T).length, 0, 'no rosters gives no starts');
  eq(JSON.stringify(g.ev), before, `${rec.seed}: the lookup changed the game`);
}
if (checked < 18) bad(`only ${checked} batters checked`);
eq(PS.paLink('play.html?t=1-0', 'fa-x1'), 'play.html?t=1-0&p=fa-x1', 'link on a replay url');
eq(PS.paLink('play.html', 'a b'), 'play.html?p=a%20b', 'link encodes the id');
eq(PS.clipLink('play.html?x=1-2-0-0-5', 'fa-x1'), 'play.html?x=1-2-0-0-5&hl=fa-x1', 'clip link');
eq(PS.clipSearch('?x=1-2-0-0-5&m=0~a.b&pk=win.0.5', 'fa-x1'), '?x=1-2-0-0-5&m=0~a.b&pk=win.0.5&hl=fa-x1', 'clip search keeps the game params as written');
eq(PS.clipSearch('?hl=old&x=1-2-0-0-5&p=b1&hl', 'fa-x1'), '?x=1-2-0-0-5&hl=fa-x1', 'clip search drops earlier hl / p');
eq(PS.clipSearch('', 'a1'), '?hl=a1', 'clip search on a bare page');
for (const id of ['bad id!', '', null, 'x'.repeat(41)]) eq(PS.clipSearch('?x=1-2-0-0-5', id), '', `clip search refuses ${JSON.stringify(id)}`);

if (problems.length) { console.error(`pa_start: ${problems.length} problem(s)\n` + problems.join('\n')); process.exit(1); }
console.log(`pa_start: ok (${checked} batters, ${recs.length} games)`);
