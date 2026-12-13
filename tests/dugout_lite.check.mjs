/* #313: the cheap dugout of the non-max tiers. Plain Node: render/dugout_lite.js is pure data, game.js builds one 'old:dugout' mesh per part.
 * Checks: 18 parts per dugout (room: floor, back, end wall, 4 posts, roof, front wall with an opening and steps, bench, rack, cooler), same footprint as the polished props/dugout.js (DUG read from its source), both sides, roof on top, no part outside the footprint. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {liteDugout,LITE} from '../render/dugout_lite.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const src=readFileSync(path.join(ROOT,'render/props/dugout.js'),'utf8'),game=readFileSync(path.join(ROOT,'render/game.js'),'utf8');
const num=k=>{const m=src.match(new RegExp('export const DUG=\\{[^}]*\\b'+k+':([0-9.]+)'));return m?+m[1]:NaN};
for(const k of ['L','D','H'])if(num(k)!==LITE[k])bad.push(`LITE.${k}=${LITE[k]} but props/dugout.js DUG.${k}=${num(k)}`);
for(const x of [-26,26]){const d=liteDugout(x,-6),n=d.parts.length;
  if(n!==18)bad.push(`x=${x}: ${n} parts, want 18`);
  for(const k of ['floor','back','front','rail','step1','step2','bench','rack','cooler','post0','post3'])if(!d.parts.some(p=>p.name===k))bad.push(`x=${x}: no ${k}`);
  const fr=d.parts.find(p=>p.name==='front');const st=d.parts.find(p=>p.name==='step1');if(fr&&st&&Math.abs(fr.x-st.x)<(fr.w+st.w)/2-1e-9)bad.push(`x=${x}: front wall closes the opening (steps)`);
  if(st&&Math.sign(st.x)!==-Math.sign(x))bad.push(`x=${x}: opening is not at the home-plate end`);
  const bn=d.parts.find(p=>p.name==='bench');if(bn&&(bn.z+bn.d/2>LITE.D||bn.y<=0))bad.push(`x=${x}: bench outside the room`);
  if(d.rotY!==Math.sign(x)*Math.PI/4)bad.push(`x=${x}: rotY ${d.rotY}`);
  const roof=d.parts.find(p=>p.name==='roof');if(!roof||Math.abs(roof.y-(LITE.H+LITE.ROOF_T/2))>1e-9)bad.push(`x=${x}: roof not on top of the walls`);
  for(const p of d.parts){if(!(p.w>0&&p.h>0&&p.d>0))bad.push(`x=${x} ${p.name}: empty box`);
    if(p.name!=='roof'&&(Math.abs(p.x)+p.w/2>LITE.L/2+1e-9||p.z-p.d/2<-1e-9||p.z+p.d/2>LITE.D+1e-9))bad.push(`x=${x} ${p.name}: outside the dugout footprint`)}}
if(!/old:dugout/.test(game)||!/liteDugout/.test(game))bad.push('game.js does not build the lite dugouts');
if(!/old:\s*c=>c\.old\('dugout'\)/.test(readFileSync(path.join(ROOT,'render/props/dugout.js'),'utf8')))bad.push('props/dugout.js does not hide old:dugout on max');
if(bad.length){console.error('dugout_lite.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log('dugout_lite.check ok (2 dugouts x 18 parts)');
