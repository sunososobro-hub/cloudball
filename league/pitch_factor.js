/* #1100 part 9: a pitch's own rating -> the engine's per-pitch stuff factor. Pure, no RNG, no clock, no import of the engine (rule 10).
 *
 * pitchFactors(pitches, stuffDisplay) -> { name: factor } for the pitches whose display rating differs from the pitcher's own stuff.
 *   factor = raw(rating) / raw(stuff) on the stuff scale, rounded to 3 places, so a pitch rated like his stuff (an untrained one) is left out
 *   and the engine reads 1 (byte-identical to before, engine/sim/game.js pitchF). The engine clamps the factor to PITCH_F_MIN..PITCH_F_MAX. */
import { ratingsOf } from './ratings.js';

const r3 = x => Math.round(x * 1000) / 1000;

export function pitchFactors(pitches, stuffDisplay) {
  const out = {};
  if (!pitches) return out;
  const base = ratingsOf.raw(true, 'stuff', stuffDisplay);
  if (!(base > 0)) return out;
  for (const [name, rating] of Object.entries(pitches)) {
    if (rating === stuffDisplay) continue;
    const f = r3(ratingsOf.raw(true, 'stuff', rating) / base);
    if (f !== 1) out[name] = f;
  }
  return out;
}
