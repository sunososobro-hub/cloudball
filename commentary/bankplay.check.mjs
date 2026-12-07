/* Bank voice checks (#605 part 1), plain Node: node commentary/bankplay.check.mjs
 *   - a fixture manifest holds some clips of the real draft (short, silent); over SEEDS seeds a line is playable only when
 *     every one of its clips is in the manifest, never half a line; its duration = summed clip durations + gaps
 *   - a recorded script's own audio wins; the stream is untouched; same seed = same plan twice
 *   - planning a prefix of the stream never reads past it, and agrees with the full plan up to the first line whose next call is still unknown
 *   - the look-ahead fetches at most BANK_LOOKAHEAD lines' clips and never the whole bank (rules 10, 11, 15) */
import { simGame, TEAMS } from '../engine/index.js';
import { draftFromBank, planRecorded, createBooth } from './player.js';
import { createVoice, PREFETCH_KEEP } from './voice.js';
import { bankVoice, prefetchFiles, playClipSeq, BANK_CLIP_GAP, BANK_LOOKAHEAD } from './bankplay.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url)), SEEDS = Number(process.env.SEEDS || 50), EPS = 1e-9;
const bank = JSON.parse(readFileSync(path.join(DIR, 'lines.json'), 'utf8'));
const problems = [], bad = m => { if (problems.length < 30) problems.push(m); };
const h = s => { let x = 0; for (const c of s) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
/* fixture manifest: about 85 % of the clip ids that turn up get a 0.3-1.1 s silent clip; the rest are missing */
const manifest = {};
const dur = id => 0.3 + (h(id) % 9) / 10;
const inManifest = id => h(id + 'm') % 100 < 85;
let lines = 0, playable = 0, silent = 0, prefixChecked = 0;
for (let seed = 1; seed <= SEEDS; seed++) {
  const g = simGame(seed, {}), before = JSON.stringify(g.stream), teams = g.teams.map(i => TEAMS[i]), describe = x => g.ev[x.f].desc;
  const draft = () => draftFromBank(g.stream, bank, { seed, teams, describe }), d = draft();
  for (const l of d) for (const id of l.clips || []) if (inManifest(id)) manifest[id] = { dur: dur(id) };
  const v = bankVoice(d, manifest);
  for (const l of v) {
    lines++;
    const all = (l.clips || []).every(id => manifest[id]);
    if (l.bank !== undefined && l.bank !== true) bad('bank flag');
    if (!!l.audio !== all) bad(`seed ${seed}: line "${l.text}" has audio=${!!l.audio} but all clips present=${all} (half line?)`);
    if (l.audio) { playable++; const want = l.clips.reduce((s, id) => s + manifest[id].dur, 0) + BANK_CLIP_GAP * (l.clips.length - 1); if (Math.abs(l.dur - want) > EPS) bad(`seed ${seed}: dur ${l.dur} != ${want}`); if (l.clipFiles.length !== l.clips.length) bad('clipFiles'); } else silent++;
  }
  const own = bankVoice([{ ...d[0], audio: 'own.mp3', dur: 2 }], {});
  if (own[0].audio !== 'own.mp3' || own[0].bank) bad(`seed ${seed}: the script's own audio did not win`);
  const plan = () => planRecorded(v.map(l => ({ ...l, time: g.stream[l.at].t })), g.stream);
  const p1 = plan(), p2 = plan();
  if (JSON.stringify(p1) !== JSON.stringify(p2)) bad(`seed ${seed}: plan differs between two runs`);
  if (p1.some(l => !l.audio && l.drop !== 'no audio')) bad(`seed ${seed}: a silent line was not dropped as 'no audio'`);
  if (JSON.stringify(g.stream) !== before) bad(`seed ${seed}: the stream changed`);
  /* prefix stability */
  for (const cut of [Math.floor(g.stream.length / 3), Math.floor(g.stream.length * 0.7)]) {
    const part = g.stream.slice(0, cut + 1), pl = planRecorded(v.filter(l => l.at <= cut).map(l => ({ ...l, time: 0 })), part);
    for (let i = 0; i < pl.length; i++) {
      if (pl[i].nextCall === Infinity) break;     /* its next call is not known yet: later events may still drop it */
      prefixChecked++;
      const f = p1[i];
      if (pl[i].drop !== f.drop || pl[i].time !== f.time || pl[i].end !== f.end) bad(`seed ${seed} cut ${cut} line ${i}: prefix plan ${pl[i].drop}/${pl[i].time} != full ${f.drop}/${f.time}`);
    }
  }
  /* look-ahead */
  const kept = p1.filter(l => !l.drop).map(l => ({ ...l }));
  for (const T of [0, kept.length ? kept[Math.floor(kept.length / 2)].time : 0]) {
    const files = prefetchFiles(kept, T), upcoming = kept.filter(l => l.time >= T).slice(0, BANK_LOOKAHEAD);
    const max = upcoming.reduce((s, l) => s + l.clipFiles.length, 0);
    if (files.length > max) bad(`seed ${seed}: prefetch ${files.length} files > the next ${BANK_LOOKAHEAD} lines' ${max}`);
    if (kept.length > BANK_LOOKAHEAD + 2 && files.length >= Object.keys(manifest).length) bad('prefetch fetched the whole bank');
  }
}
/* clips back to back (#605 part 2): fake player and timer, no real audio */
function seqRun(files, { failAt = -1, stopAfter = -1 } = {}) {
  const log = []; let pending = null, handle = null, ended = 0;
  const start = (f, cb) => { log.push('play ' + f); pending = () => cb(files.indexOf(f) !== failAt); return { stop: () => log.push('stop ' + f) }; };
  const delay = (fn, s) => { log.push('gap ' + s); let live = true; handle = () => live && fn(); return () => { live = false; log.push('cancel gap'); }; };
  const c = playClipSeq(files, { start, delay, done: () => ended++ });
  for (let i = 0; i < 20 && pending; i++) { if (stopAfter === i) { c.stop(); break; } const p = pending; pending = null; p(); if (handle) { const h = handle; handle = null; h(); } }
  return { log, ended };
}
{
  const f = ['a.mp3', 'b.mp3', 'c.mp3'], ok = seqRun(f);
  if (ok.log.join(',') !== `play a.mp3,gap ${BANK_CLIP_GAP},play b.mp3,gap ${BANK_CLIP_GAP},play c.mp3` || ok.ended !== 1) bad('clips are not played back to back with one gap each: ' + ok.log.join(','));
  const fail = seqRun(f, { failAt: 1 });
  if (fail.log.some(x => x === 'play c.mp3') || fail.ended !== 1) bad('a failed clip must end the line, not play on: ' + fail.log.join(','));
  const stopped = seqRun(f, { stopAfter: 1 });
  if (stopped.ended !== 0 || stopped.log.includes('play c.mp3')) bad('stop must end the line without done: ' + stopped.log.join(','));
  if (seqRun(['x.mp3']).log.some(x => x.startsWith('gap'))) bad('one clip needs no gap');
}
/* the booth: a manifest voices a game with no script; none = silent as before; the stream stays untouched */
{
  const g = simGame(2, {}), teams = g.teams.map(i => TEAMS[i]), describe = x => g.ev[x.f].desc, before = JSON.stringify(g.stream);
  const d = draftFromBank(g.stream, bank, { seed: 2, teams, describe }), man = {};
  for (const l of d) for (const id of l.clips || []) man[id] = { dur: 0.5 };
  const mk = manifest => createBooth({ stream: g.stream, seed: 2, bank, script: null, teams, describe, manifest });
  const whole = d.find(l => l.clips && l.clips.length === 1), multi = d.find(l => l.clips && l.clips.length > 1 && !l.clips.every(id => whole.clips.includes(id)));
  const one = { [whole.clips[0]]: { dur: 0.5 }, [multi.clips[0]]: { dur: 0.5 } }, on = mk(man), off = mk(null), partial = mk(one);
  if (!on.recorded || !on.lines.length || on.lines.some(l => !l.clipFiles || !l.bank)) bad('booth with a full manifest must hold only bank lines');
  if (off.recorded) bad('booth without a manifest must not claim recorded voice');
  if (off.lines.some(l => l.clipFiles || l.audio)) bad('booth without a manifest gave a line audio');
  if (!partial.recorded || !partial.lines.length) bad('one playable line must make a bank game');
  if (partial.lines.some(l => !(l.clips || []).every(id => id in one) || !l.clipFiles)) bad('booth played a half line');
  if (JSON.stringify(g.stream) !== before) bad('the booth changed the stream');
}
/* #605 part 4: the voice loads the look-ahead clips before their line is due, keeps a bounded set, and plays a loaded clip from it */
{
  const made = [], prevAudio = globalThis.Audio;
  globalThis.Audio = class { constructor(src) { this.src = src; this.preload = 'none'; made.push(this); } play() { setTimeout(() => this.onended && this.onended(), 0); return Promise.resolve(); } pause() {} };
  try {
    const v = createVoice({ audioBase: 'commentary/' });
    const g = simGame(2, {}), teams = g.teams.map(i => TEAMS[i]), describe = x => g.ev[x.f].desc;
    const b = createBooth({ stream: g.stream, seed: 2, bank, script: null, teams, describe, manifest });
    const first = prefetchFiles(b.lines, 0);
    v.prefetch(first);
    if (!first.length || made.length !== first.length) bad(`prefetch loaded ${made.length} clips for ${first.length} look-ahead files`);
    if (made.some(a => a.preload !== 'auto' || !a.src.startsWith('commentary/audio/bank/'))) bad('prefetch must preload from commentary/audio/bank/');
    v.prefetch(first);
    if (made.length !== first.length) bad('prefetching the same files twice loaded them again');
    const all = [...new Set(b.lines.flatMap(l => l.clipFiles || []))];
    for (let i = 0; i < all.length; i += 4) v.prefetch(all.slice(i, i + 4));
    if (v.prefetched.length > PREFETCH_KEEP) bad(`voice holds ${v.prefetched.length} prefetched clips (cap ${PREFETCH_KEEP}): it would load the whole bank`);
    if (all.length < 30) bad(`seed 2 has only ${all.length} bank files; the cap is not exercised`);
    const l = b.lines.find(x => x.clipFiles && x.clipFiles.every(f => v.prefetched.includes(f)));
    if (!l) bad('no line whose clips are all prefetched');
    else {
      const n = made.length; v.setRecorded(true); v.say(l.speaker, l.text, { audio: l.audio, clipFiles: l.clipFiles });
      await new Promise(r => setTimeout(r, 50));
      if (made.length !== n) bad(`playing a prefetched line made ${made.length - n} new Audio objects (wanted 0)`);
      if (l.clipFiles.some(f => v.prefetched.includes(f))) bad('a played clip stays in the prefetch set');
    }
  } finally { globalThis.Audio = prevAudio; }
}
if (!playable || !silent) bad(`fixture did not exercise both cases (playable ${playable}, silent ${silent})`);
if (!prefixChecked) bad('no prefix line was compared');
console.log(`bankplay: ${SEEDS} seeds, ${lines} lines, ${playable} playable, ${silent} silent (a clip missing), ${prefixChecked} prefix lines compared, ${Object.keys(manifest).length} fixture clips`);
if (problems.length) { console.error(`\nFAILED: ${problems.length} problem(s)`); for (const p of problems) console.error('  ' + p); process.exit(1); }
console.log('OK: a line plays only with all its clips, durations are summed, the script wins, plans are deterministic and prefix-stable, look-ahead is bounded.');
