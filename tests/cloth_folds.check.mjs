/* #1421 part 25: assets/cloth_folds.b64.txt (the Blender cloth sim's fold heights, assets/tools/build_players.py + cloth_pass.py)
 * must decode for the shipped pack's vertex count, carry real folds only on the kit (jersey / pants vertices, never skin or shoes),
 * stay small (a bump, not a shape change), and follow the pack's UV seam copies. Runs render/cloth_folds.js on the shipped files. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {decodeClothFolds,growClothFolds,foldGainFrom,CLOTH_FOLD_GAIN,CLOTH_FOLD_GAIN_DEFAULT} from '../render/cloth_folds.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64'),hl=raw.readUInt32LE(4);
const H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n;
const txt=readFileSync(path.join(ROOT,'assets/cloth_folds.b64.txt'),'utf8'),h=decodeClothFolds(txt,n);
if(!h)bad.push(`cloth_folds.b64.txt does not decode for the pack's ${n} vertices (rebuild with assets/tools/build_players.py)`);
if(decodeClothFolds(txt,n+1)!==null)bad.push('a file for another vertex count must decode to null (stale file = zeros, not garbage)');
if(decodeClothFolds('',n)!==null||decodeClothFolds('not base64 !!',n)!==null)bad.push('empty / bad text must decode to null');
if(h){
  let o=8+hl+n*3*2+(H.kinds.length-1)*n*3*2+n*4+n*4;const IX=new Uint16Array(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+H.ni*2));
  const nz=[];let maxA=0;for(let i=0;i<n;i++){if(h[i]!==0)nz.push(i);maxA=Math.max(maxA,Math.abs(h[i]))}
  if(nz.length<200)bad.push(`only ${nz.length} vertices carry a sim fold (expected hundreds on jersey and pants)`);
  if(maxA>.0127+1e-6)bad.push(`fold height ${(maxA*1000).toFixed(1)} mm is above the file's int8 range`);
  if(maxA<.002)bad.push(`largest sim fold ${(maxA*1000).toFixed(2)} mm: the file reads as empty`);
  const sorted=nz.map(i=>Math.abs(h[i])).sort((a,b)=>a-b),p95=sorted[Math.floor(sorted.length*.95)];
  if(p95>.004)bad.push(`p95 sim fold ${(p95*1000).toFixed(1)} mm: a bump this deep is a shape change, not a crease`);
  /* H.groups = [[index start, index count, material name]] in index order; a crease must touch a jersey or pants triangle */
  if(!Array.isArray(H.groups)||!H.groups.some(g=>g[2]==='jersey'))bad.push('pack header has no jersey group: the kit check cannot run');
  else{
    const kit=new Uint8Array(n);for(const [st,c,nm] of H.groups)if(nm==='jersey'||nm==='pants')for(let k=st;k<st+c;k++)kit[IX[k]]=1;
    const off=nz.filter(i=>!kit[i]);
    if(off.length)bad.push(`${off.length} sim folds sit off the kit (first vertex ${off[0]})`);
  }
  /* Seam copies (players.js joinSkinUV) take their source vertex's height */
  const seam=new Uint32Array([nz[0],nz[1],5]),g=growClothFolds(h,seam,n);
  if(g.length!==n+3||g[n]!==h[nz[0]]||g[n+1]!==h[nz[1]]||g[n+2]!==h[5])bad.push('growClothFolds does not copy the seam source heights');
  if(growClothFolds(h,null,n)!==h)bad.push('growClothFolds without seams must return the heights unchanged');
  console.log(`cloth folds: ${nz.length} of ${n} vertices, max ${(maxA*1000).toFixed(1)} mm, p95 ${(p95*1000).toFixed(2)} mm`);
}
/* Part 26: ?foldgain= overrides the gain for look tuning; junk, negatives and > 8 fall back to the default; no location (node) = default */
for(const [q,want] of [['?foldgain=3',3],['?foldgain=0',0],['?a=1&foldgain=1.5',1.5],['',CLOTH_FOLD_GAIN_DEFAULT],['?foldgain=',CLOTH_FOLD_GAIN_DEFAULT],
  ['?foldgain=abc',CLOTH_FOLD_GAIN_DEFAULT],['?foldgain=-1',CLOTH_FOLD_GAIN_DEFAULT],['?foldgain=9',CLOTH_FOLD_GAIN_DEFAULT],[undefined,CLOTH_FOLD_GAIN_DEFAULT]])
  if(foldGainFrom(q)!==want)bad.push(`foldGainFrom(${JSON.stringify(q)}) = ${foldGainFrom(q)}, want ${want}`);
if(CLOTH_FOLD_GAIN!==CLOTH_FOLD_GAIN_DEFAULT)bad.push(`CLOTH_FOLD_GAIN without a page is ${CLOTH_FOLD_GAIN}, want the default ${CLOTH_FOLD_GAIN_DEFAULT}`);
if(!(CLOTH_FOLD_GAIN_DEFAULT>=1&&CLOTH_FOLD_GAIN_DEFAULT<=4))bad.push(`default gain ${CLOTH_FOLD_GAIN_DEFAULT} is outside the part-26 sweep (1..4)`);
if(bad.length){console.error('FAIL cloth_folds:\n- '+bad.join('\n- '));process.exit(1)}
console.log('ok cloth_folds');
