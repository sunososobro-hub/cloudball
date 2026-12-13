/* Guild-night game seeds nobody knows before kickoff (#917 part 3, comment A of #917). Pure: no clock, no network, no DOM, no engine.
 *
 * Today's seed `fnv(date|home|away)` is public data, so anyone can play a night from the public lock before it starts. Here the seed is
 *   sha256(beacon | lockHash | commit | home | away | replay)  -> first 32 bits
 * where `beacon` = the drand randomness (hex) of the round at the kickoff time. The round number is public before the game (roundAt), its
 * randomness is not known to anyone (owner included) until that time, so there is no secret and no private storage. The browser can redo the
 * same sum from the public lock + beacon and replay the game (rule 11: the beacon is an explicit input of the run).
 *
 *   sha256Hex(text)                 SHA-256 of the UTF-8 text, hex (sync, same in Node and the browser)
 *   roundAt(unixSec)                the drand quicknet round whose randomness appears at that time (the first one at or after it)
 *   timeOf(round)                   unix seconds when `round` is published
 *   lockHash(lockText)              sha256Hex of the lock file bytes (the file guildNight writes)
 *   kickoffSeed({ beacon, lockHash, commit, home, away, replay })   the game seed (32-bit unsigned)
 *   isBeacon(hex)                   64 hex digits (a drand randomness value)
 *
 * Fetching the beacon (2-3 relays, 延播 when none answers) is the caller's job, never here. */

/* drand quicknet (public, unchained, 3 s rounds): https://drand.love, chain hash below */
export const DRAND_CHAIN = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
export const DRAND_GENESIS = 1692803367;
export const DRAND_PERIOD = 3;
const SEED_HEX_DIGITS = 8;   /* 32 bits, the engine's seed width */
const BEACON_HEX_DIGITS = 64;

export const isBeacon = h => typeof h === 'string' && new RegExp(`^[0-9a-f]{${BEACON_HEX_DIGITS}}$`).test(h);

export function roundAt(unixSec) {
  if (!Number.isFinite(unixSec)) throw new Error('roundAt: unixSec must be a number');
  if (unixSec <= DRAND_GENESIS) return 1;
  return Math.ceil((unixSec - DRAND_GENESIS) / DRAND_PERIOD) + 1;
}
export const timeOf = round => DRAND_GENESIS + (round - 1) * DRAND_PERIOD;

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text)), bitLen = bytes.length * 8;
  const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
  dv.setUint32(padded.length - 4, bitLen >>> 0);
  const h = H0.slice(), w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => { h[i] = (h[i] + v) >>> 0; });
  }
  return h.map(v => v.toString(16).padStart(8, '0')).join('');
}

export const lockHash = lockText => sha256Hex(lockText);

export function kickoffSeed({ beacon, lockHash: lh, commit, home, away, replay = 0 }) {
  if (!isBeacon(beacon)) throw new Error('kickoffSeed: beacon must be 64 hex digits (a drand randomness)');
  if (!/^[0-9a-f]{64}$/.test(lh || '')) throw new Error('kickoffSeed: lockHash must be a sha256 hex');
  return parseInt(sha256Hex([beacon, lh, commit || '', home, away, replay].join('|')).slice(0, SEED_HEX_DIGITS), 16) >>> 0;
}
