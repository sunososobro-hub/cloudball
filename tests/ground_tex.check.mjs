/* #1616: the ground's texture set. render/game.js picks the file for a texture name with `groundTexFile(name, hi, px)`; this check takes that
 * function out of game.js (a classic script, it cannot be imported) and runs it: with the hi-res set on, the grass and dirt colour, normal
 * and ORM maps all come from the owner's tiles at the same size (one painted surface, one lit surface), every other name and ?off=hitex
 * stay on the jpgs, and every file it names exists. The derived maps are WebP at the size in their name (header read here). */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(ROOT, 'render/game.js'), 'utf8');
const m = /^const groundTexFile=(.+);$/m.exec(src);
const bad = [], b = s => bad.push(s);
if (!m) { console.error('ground tex check FAILED:\n  render/game.js has no one-line `const groundTexFile=...;`'); process.exit(1); }
const groundTexFile = new Function('return ' + m[1])();
const SIZES = [1024, 2048], KINDS = ['c', 'n', 'orm'], GROUND = ['grass', 'dirt'];
/* WebP canvas size from the header: VP8 (lossy), VP8L (lossless) or VP8X (extended) */
const webpSize = buf => {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
  const tag = buf.toString('latin1', 12, 16);
  if (tag === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (tag === 'VP8L') { const v = buf.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1]; }
  if (tag === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  return null;
};
let files = 0;
for (const px of SIZES) for (const g of GROUND) for (const k of KINDS) {
  const name = `${g}_${k}`, f = groundTexFile(name, true, px), want = `assets/tex/${g}_hi_${px}_${k}.webp`, jpg = groundTexFile(name, false, px);
  if (f !== want) b(`${name} hi ${px}: ${f}, expected ${want}`);
  if (jpg !== `assets/tex/${name}.jpg`) b(`${name} with the hi-res set off: ${jpg}, expected the jpg`);
  for (const file of [f, jpg]) if (!existsSync(path.join(ROOT, file))) b(`missing file: ${file}`);
  if (existsSync(path.join(ROOT, f))) { const s = webpSize(readFileSync(path.join(ROOT, f))); files++; if (!s || s[0] !== px || s[1] !== px) b(`${f} is ${s ? s.join('x') : 'not a WebP'}, expected ${px}x${px}`); }
}
/* names outside the ground set never move to a hi-res file */
for (const name of ['concrete_c', 'concrete_n', 'fabric_orm', 'leather_n', 'grass_x', 'dirt_c2', 'xgrass_c'])
  if (groundTexFile(name, true, 2048) !== `assets/tex/${name}.jpg`) b(`${name}: ${groundTexFile(name, true, 2048)}, expected its jpg`);
if (bad.length) { console.error('ground tex check FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`ground tex check OK: ${files} hi-res ground maps (colour, normal, ORM x grass, dirt x ${SIZES.join(', ')} px) named and sized, jpg set kept for ?off=hitex`);
