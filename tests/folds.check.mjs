/* #1421 part 15: render/folds.js fold height field, run on the shipped pack (assets/players.b64.txt) jersey and pants vertices.
   Folds are where cloth bunches (knee, pant break, over the belt, armpit, sleeve), zero elsewhere (mid thigh, chest centre),
   never deeper than FOLD_MAX, continuous (1 mm step moves the height little) and deterministic. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {foldHeight,FOLD,FOLD_MAX} from '../render/folds.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64');
if(raw.toString('latin1',0,4)!=='YDPL')bad.push('players.b64.txt: bad magic');
const hl=raw.readUInt32LE(4),H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n,J=H.joints;
let o=8+hl;const Pq=new Uint16Array(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+n*6));o+=n*6*H.kinds.length+n*8;
const IX=new Uint16Array(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+H.ni*2));
const P=i=>[0,1,2].map(d=>H.lo[d]+Pq[i*3+d]*H.ps[d]);
const verts=name=>{const g=H.groups.find(x=>x[2]===name),s=new Set();for(let k=g[0];k<g[0]+g[1];k++)s.add(IX[k]);return [...s].map(P)};
const rms=a=>a.length?Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length):0;
const pants=verts('pants'),jersey=verts('jersey');
if(pants.length<200||jersey.length<200)bad.push(`too few cloth vertices (pants ${pants.length}, jersey ${jersey.length})`);
const h=(p,k)=>foldHeight(p[0],p[1],p[2],k,J);
/* Where the folds are */
const kneeY=(J.knL[1]+J.knR[1])/2+FOLD.knee.up;
const band=(vs,k,f)=>vs.filter(f).map(p=>h(p,k));
const kneeR=rms(band(pants,'pants',p=>Math.abs(p[1]-kneeY)<FOLD.knee.half*.5));
if(!(kneeR>FOLD.knee.amp*.25))bad.push(`knee folds too faint: rms ${kneeR.toFixed(5)} m`);
const waistY0=J.pelvis[1]+FOLD.waist.from,waistR=rms(band(jersey,'jersey',p=>p[1]>waistY0&&p[1]<waistY0+.05&&Math.abs(p[0])<.2));
if(!(waistR>FOLD.waist.amp*.25))bad.push(`waist folds too faint: rms ${waistR.toFixed(5)} m`);
const sleeveR=rms(band(jersey,'jersey',p=>Math.abs(p[0])>Math.abs(J.shL[0])+.05));
if(!(sleeveR>FOLD.sleeve.amp*.15))bad.push(`sleeve folds too faint: rms ${sleeveR.toFixed(5)} m`);
/* Where they are not */
const thighMax=Math.max(0,...band(pants,'pants',p=>p[1]>kneeY+FOLD.knee.half+.01&&p[1]<J.thL[1]-.1).map(Math.abs));
if(thighMax!==0)bad.push(`folds on the mid thigh: ${thighMax}`);
const chestMax=Math.max(0,...band(jersey,'jersey',p=>Math.abs(p[0])<.06&&p[1]>J.pelvis[1]+FOLD.waist.to+.01&&p[1]<1.4).map(Math.abs));
if(chestMax!==0)bad.push(`folds on the chest centre: ${chestMax}`);
if(foldHeight(0,1.7,.1,'skin',J)!==0)bad.push('a non-cloth kind got a fold');
/* #1421 part 21: the pant rings are not regular: the two legs fold out of step, and depth and phase change around the leg */
const kneeBand=pants.filter(p=>Math.abs(p[1]-kneeY)<FOLD.knee.half*.5);
const lrR=rms(kneeBand.map(p=>h(p,'pants')-h([-p[0]+J.knL[0]+J.knR[0],p[1],p[2]],'pants')));
if(!(lrR>FOLD.knee.amp*.2))bad.push(`left and right knee rings fold in step: mirror rms ${lrR.toFixed(5)} m`);
const ringAt=(a,y)=>{const k=J.knR,r=.06;return h([k[0]+r*Math.cos(a),y,k[2]+r*Math.sin(a)],'pants')};
let fr=0,bk=0;for(let i=0;i<64;i++){const y=J.knR[1]+FOLD.knee.up-FOLD.knee.half*.5+i*FOLD.knee.half/64;fr=Math.max(fr,Math.abs(ringAt(Math.PI/2,y)));bk=Math.max(bk,Math.abs(ringAt(-Math.PI/2,y)))}
if(!(bk<fr*.8))bad.push(`knee ring as deep at the back as at the front (${(bk*1000).toFixed(2)} vs ${(fr*1000).toFixed(2)} mm)`);
const zero=a=>{for(let i=0;i<200;i++){const y=J.knR[1]+FOLD.knee.up+i*.0002;if(ringAt(a,y)*ringAt(a,y+.0002)<=0)return y}return NaN};
const zs=[0,1,2,3,4,5].map(k=>zero(k*Math.PI/3)),zspan=Math.max(...zs)-Math.min(...zs);
if(!(zspan>.004))bad.push(`knee ring lies flat around the leg: crest height spread ${(zspan*1000).toFixed(2)} mm`);
/* Bounded, continuous, deterministic */
for(const [vs,k] of [[pants,'pants'],[jersey,'jersey']]){
  let mx=0,jump=0;
  for(const p of vs){const a=h(p,k),b=h([p[0]+.001,p[1]+.001,p[2]+.001],k);mx=Math.max(mx,Math.abs(a));jump=Math.max(jump,Math.abs(a-b));if(a!==h(p,k)){bad.push(k+': not deterministic');break}}
  if(mx>FOLD_MAX[k]+1e-12)bad.push(`${k}: fold ${mx} deeper than FOLD_MAX ${FOLD_MAX[k]}`);
  if(jump>FOLD_MAX[k]*.6)bad.push(`${k}: height jumps ${jump.toFixed(5)} m over a 1 mm step`);
  if(!vs.every(p=>Number.isFinite(h(p,k))))bad.push(k+': non-finite height');
}
if(bad.length){console.error('FAIL folds:\n - '+bad.join('\n - '));process.exit(1)}
console.log(`folds ok: knee rms ${(kneeR*1000).toFixed(2)} mm (L/R mirror diff ${(lrR*1000).toFixed(2)}, front/back ${(fr*1000).toFixed(2)}/${(bk*1000).toFixed(2)}, ring wander ${(zspan*1000).toFixed(1)} mm), waist ${(waistR*1000).toFixed(2)} mm, sleeve ${(sleeveR*1000).toFixed(2)} mm; none on thigh or chest`);
