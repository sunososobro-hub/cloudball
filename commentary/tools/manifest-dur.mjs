/* Clip lengths in a synth manifest (#605 part 3). The booth (bankplay.js) plays a bank line only when every clip is in
 * the manifest with `dur` > 0, so synth.mjs writes the real length of each clip it keeps. Plain Node, no ffprobe. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { mp3Duration } from './mp3-duration.mjs';

export const DUR_DECIMALS = 3;
/* Set `dur` (seconds) on every manifest entry whose `<id>.mp3` is in `dir` and has no valid `dur` yet (or `all`).
 * An entry without a file is left alone (never a made-up length). Returns the ids it changed. */
export function fillDur(manifest, dir, { all = false } = {}) {
  const changed = [];
  for (const id of Object.keys(manifest)) {
    const file = join(dir, `${id}.mp3`), e = manifest[id];
    if (!existsSync(file) || (!all && e.dur > 0)) continue;
    const dur = Number(mp3Duration(file).toFixed(DUR_DECIMALS));
    if (!(dur > 0)) continue;
    e.dur = dur; changed.push(id);
  }
  return changed;
}
