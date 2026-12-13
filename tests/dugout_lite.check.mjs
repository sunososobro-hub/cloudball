/* #313: the cheap dugout of the non-max tiers. Plain Node: render/dugout_lite.js is pure data, game.js builds one 'old:dugout' mesh per part.
 * Checks: 19 parts per dugout (room: floor, back, end wall, 4 posts, roof with a fascia, front wall with an opening and steps, bench, rack, cooler), same footprint as the polished props/dugout.js (DUG read from its source), both sides, roof on top, no part outside the footprint.
 * #1676 part 2: the parts under the roof are baked darker than the sunlit front wall (an evenly lit inside read as a flat wall), the pad parts (rail cap,
 * pad band, helmets, fascia) take the team colour passed in and nothing else does, the fascia hangs on the roof's front edge. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {liteDugout,LITE,dim} from '../render/dugout_lite.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const src=readFileSync(path.join(ROOT,'render/props/dugout.js'),'utf8'),game=readFileSync(path.join(ROOT,'render/game.js'),'utf8');
const num=k=>{const m=src.match(new RegExp('export const DUG=\\{[^}]*\\b'+k+':([0-9.]+)'));return m?+m[1]:NaN};
for(const k of ['L','D','H'])if(num(k)!==LITE[k])bad.push(`LITE.${k}=${LITE[k]} but props/dugout.js DUG.${k}=${num(k)}`);
for(const x of [-26,26]){const d=liteDugout(x,-6),n=d.parts.length;
  if(n!==19)bad.push(`x=${x}: ${n} parts, want 19`);
  for(const k of ['floor','back','front','rail','step1','step2','bench','rack','cooler','post0','post3'])if(!d.parts.some(p=>p.name===k))bad.push(`x=${x}: no ${k}`);
  const fr=d.parts.find(p=>p.name==='front');const st=d.parts.find(p=>p.name==='step1');if(fr&&st&&Math.abs(fr.x-st.x)<(fr.w+st.w)/2-1e-9)bad.push(`x=${x}: front wall closes the opening (steps)`);
  if(st&&Math.sign(st.x)!==-Math.sign(x))bad.push(`x=${x}: opening is not at the home-plate end`);
  const bn=d.parts.find(p=>p.name==='bench');if(bn&&(bn.z+bn.d/2>LITE.D||bn.y<=0))bad.push(`x=${x}: bench outside the room`);
  if(d.rotY!==Math.sign(x)*Math.PI/4)bad.push(`x=${x}: rotY ${d.rotY}`);
  const roof=d.parts.find(p=>p.name==='roof');if(!roof||Math.abs(roof.y-(LITE.H+LITE.ROOF_T/2))>1e-9)bad.push(`x=${x}: roof not on top of the walls`);
  for(const p of d.parts){if(!(p.w>0&&p.h>0&&p.d>0))bad.push(`x=${x} ${p.name}: empty box`);
    if(p.name!=='roof'&&p.name!=='fascia'&&(Math.abs(p.x)+p.w/2>LITE.L/2+1e-9||p.z-p.d/2<-1e-9||p.z+p.d/2>LITE.D+1e-9))bad.push(`x=${x} ${p.name}: outside the dugout footprint`)}}
/* #1676 part 2: shade, team colour, fascia */
const lum=c=>.2126*(c>>16&255)+.7152*(c>>8&255)+.0722*(c&255),TEAM=0xe8743b,OTHER=0x2f6fd6,PADS=['rail','padband','helmets','fascia'],IN=['floor','back','side-','bench','rack','shelf'];
if(!(LITE.SHADE>.3&&LITE.SHADE<=.6&&LITE.GEAR_SHADE>LITE.SHADE&&LITE.GEAR_SHADE<1))bad.push(`shade ${LITE.SHADE} / gear ${LITE.GEAR_SHADE}`);
if(dim(0x804020,.5)!==0x402010||dim(0xffffff,1)!==0xffffff)bad.push('dim() is not a per-channel factor');
for(const x of [-26,26]){const a=liteDugout(x,-6,{pad:TEAM}),b=liteDugout(x,-6,{pad:OTHER}),def=liteDugout(x,-6),g=(d,k)=>d.parts.find(p=>p.name===k);
  const front=g(a,'front');
  for(const k of IN){const p=g(a,k);if(!p||p.shade!==LITE.SHADE)bad.push(`x=${x} ${k}: not shaded as an inside part`)}
  for(const k of ['back','side-','floor'])if(!(lum(g(a,k).color)<=lum(front.color)*.6))bad.push(`x=${x} ${k}: ${g(a,k).color.toString(16)} is not clearly darker than the sunlit front wall ${front.color.toString(16)}`);
  for(const k of ['front','roof','post0','step1','rail','fascia'])if(g(a,k).shade!==1)bad.push(`x=${x} ${k}: a part in the open is shaded`);
  for(const p of a.parts){const q=g(b,p.name),isPad=PADS.includes(p.name);
    if(!!p.pad!==isPad)bad.push(`x=${x} ${p.name}: pad flag ${p.pad}`);
    if(isPad&&(p.color!==dim(TEAM,p.shade)||q.color!==dim(OTHER,q.shade)))bad.push(`x=${x} ${p.name}: not in the team colour`);
    if(!isPad&&p.color!==q.color)bad.push(`x=${x} ${p.name}: changes with the team colour`)}
  if(g(def,'rail').color!==LITE.PAD)bad.push(`x=${x}: no team colour given, rail is not LITE.PAD`);
  const fa=g(a,'fascia'),roof=g(a,'roof');
  if(!(Math.abs(fa.z+fa.d/2-(roof.z-roof.d/2))<1e-9&&Math.abs(fa.y+fa.h/2-(roof.y+roof.h/2))<1e-9&&fa.w===roof.w&&fa.y-fa.h/2>LITE.FRONT_H+1))bad.push(`x=${x}: fascia is not on the roof's front edge, clear of the heads at the rail`)}
if(!/tm\(t\)\.color/.test(game.slice(game.indexOf('dugout_lite.js'),game.indexOf('lite dugouts off'))))bad.push('game.js does not pass the team colour to the lite dugouts');
if(!/old:dugout/.test(game)||!/liteDugout/.test(game))bad.push('game.js does not build the lite dugouts');
if(!/old:\s*c=>c\.old\('dugout'\)/.test(readFileSync(path.join(ROOT,'render/props/dugout.js'),'utf8')))bad.push('props/dugout.js does not hide old:dugout on max');
if(bad.length){console.error('dugout_lite.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log('dugout_lite.check ok (2 dugouts x 19 parts, inside shaded, pads in the team colour)');
