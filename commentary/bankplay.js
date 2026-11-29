/* Bank voice: a v2 line is played from the shared clip bank (#605 part 1). Pure module: no DOM, no network.
 * Manifest: { <clip id>: { dur: <seconds> } } (file `<id>.mp3` in the bank folder). A line plays its `clips` back to back
 * (BANK_CLIP_GAP between them) only when EVERY clip is in the manifest; otherwise the whole line is silent: never half a
 * line, never the browser voice. A line that has its own recorded `audio` (a recorded script) is left alone: the script
 * wins over the bank. The result goes through planRecorded (player.js), which times it by the summed durations. */
export const BANK_CLIP_GAP = 0.06;   /* seconds between two clips of one line */
export const BANK_LOOKAHEAD = 4;     /* clips of at most this many upcoming lines are fetched ahead; never the whole bank */
const has = (manifest, id) => !!(manifest && manifest[id] && manifest[id].dur > 0);
export const bankFile = id => `${id}.mp3`;

/* lines (drafted, with `clips`) -> same lines with `audio` (first file), `clipFiles`, `dur`, `bank: true` when sayable, else without audio */
export function bankVoice(lines, manifest) {
  return lines.map(l => {
    if (l.audio) return l;
    const ids = l.clips;
    if (!ids || !ids.length || !ids.every(id => has(manifest, id))) return l;
    const dur = ids.reduce((s, id) => s + manifest[id].dur, 0) + BANK_CLIP_GAP * (ids.length - 1);
    return { ...l, audio: bankFile(ids[0]), clipFiles: ids.map(bankFile), dur, bank: true };
  });
}
/* clip files to fetch now: those of the next BANK_LOOKAHEAD playable lines not yet played (time >= T), without repeats */
export function prefetchFiles(lines, T) {
  const out = new Set();
  let n = 0;
  for (const l of lines) { if (!l.bank || l.time < T) continue; if (n++ >= BANK_LOOKAHEAD) break; for (const f of l.clipFiles) out.add(f); }
  return [...out];
}
