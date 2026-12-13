/* #1421 part 17: render/belt_loops.js on the shipped pack (assets/players.b64.txt). The belt band is cut out of the 'dark' group the way
   players.js cutKitGroups does it (triangle centroid above BELT_MIN_Y), for every build (normal + the slim / power / heavy offsets).
   Each build gets every loop, mirrored left / right, at belt height, covering the band top to bottom, and no belt vertex in a loop's
   window pokes through the loop's inner face. Deterministic. Also a synthetic ellipse and the no-belt case. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {beltLoops,LOOP} from '../render/belt_loops.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64');
if(raw.toString('latin1',0,4)!=='YDPL')bad.push('players.b64.txt: bad magic');
const hl=raw.readUInt32LE(4),H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n;
let o=8+hl;const take=(T,len)=>{const a=new T(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+len*T.BYTES_PER_ELEMENT));o+=len*T.BYTES_PER_ELEMENT;return a};
const Pq=take(Uint16Array,n*3),Dl={};for(const k of H.kinds.slice(1))Dl[k]=take(Int16Array,n*3);
o+=n*8;const IX=take(Uint16Array,H.ni);
const BELT_MIN_Y=+(/BELT_MIN_Y = ([.\d]+)/.exec(readFileSync(path.join(ROOT,'render/players.js'),'utf8'))||[])[1];
if(!(BELT_MIN_Y>0))bad.push('could not read BELT_MIN_Y from render/players.js');
const [ds,dc]=(H.groups.find(g=>g[2]==='dark')||[0,0]);
const ang=a=>Math.atan2(Math.sin(a),Math.cos(a));
for(const kind of H.kinds){
  const P=new Float32Array(n*3);for(let i=0;i<n*3;i++)P[i]=H.lo[i%3]+Pq[i]*H.ps[i%3]+(Dl[kind]?Dl[kind][i]*H.ds:0);
  const seen=new Set(),bp=[];
  for(let k=ds;k<ds+dc;k+=3){const t=[IX[k],IX[k+1],IX[k+2]];if((P[t[0]*3+1]+P[t[1]*3+1]+P[t[2]*3+1])/3>BELT_MIN_Y)for(const v of t)if(!seen.has(v)){seen.add(v);bp.push(P[v*3],P[v*3+1],P[v*3+2])}}
  const L=beltLoops(bp),tag=`${kind}:`;
  if(L.length!==LOOP.angles.length){bad.push(`${tag} ${L.length} loops, want ${LOOP.angles.length} (${bp.length/3} belt vertices)`);continue}
  let y0=1e9,y1=-1e9,cx=0,cz=0;const m=bp.length/3;
  for(let i=0;i<m;i++){y0=Math.min(y0,bp[i*3+1]);y1=Math.max(y1,bp[i*3+1])}
  if(y0<.85||y1>1.2)bad.push(`${tag} belt band at y ${y0.toFixed(3)}..${y1.toFixed(3)} (not a waist belt)`);
  for(const l of L){
    if(l.y-l.h/2>y0-LOOP.over+1e-6||l.y+l.h/2<y1+LOOP.over-1e-6)bad.push(`${tag} loop at ${l.ry.toFixed(2)} does not cover the band`);
    /* Inner face: in the loop's frame (out = +z after yaw ry), every belt vertex within the loop's width must lie inside the inner face */
    const s=Math.sin(l.ry),c=Math.cos(l.ry),inner=-l.d/2;let worst=-1;
    for(let i=0;i<m;i++){const dx=bp[i*3]-l.x,dz=bp[i*3+2]-l.z,u=dx*c-dz*s,w=dx*s+dz*c;if(Math.abs(u)<=l.w/2)worst=Math.max(worst,w-inner)}
    if(worst>-LOOP.gap*.5)bad.push(`${tag} belt pokes through the loop at ${l.ry.toFixed(2)} by ${(worst*1000).toFixed(2)} mm`);
    const r=Math.hypot(l.x,l.z);if(r<.08||r>.3)bad.push(`${tag} loop at ${l.ry.toFixed(2)} sits ${r.toFixed(3)} m off the axis`);
  }
  for(const l of L){if(l.ry===Math.PI||l.ry<0)continue;const k=L.find(q=>Math.abs(q.ry+l.ry)<1e-9);
    if(!k||Math.abs(k.x+l.x)>.008||Math.abs(k.z-l.z)>.008)bad.push(`${tag} loop at ${l.ry.toFixed(2)} has no mirror twin within 8 mm`)}
  const back=L.find(l=>l.ry===Math.PI),front=L.filter(l=>Math.abs(l.ry)<1);
  if(!back||front.some(f=>f.z<=back.z))bad.push(`${tag} front loops are not in front of the back loop (+z = front)`);
  if(JSON.stringify(beltLoops(bp))!==JSON.stringify(L))bad.push(`${tag} not deterministic`);
}
/* Synthetic: an ellipse band rx .17, rz .12, centre (0, 1, .01): loops at the right radius, facing out */
const E=[];for(let j=0;j<3;j++)for(let i=0;i<96;i++){const a=i/96*2*Math.PI;E.push(.17*Math.sin(a),.98+j*.02,.01+.12*Math.cos(a))}
for(const l of beltLoops(E)){const ex=.17*Math.sin(l.ry),ez=.12*Math.cos(l.ry),want=Math.hypot(ex,ez)+LOOP.gap+LOOP.d/2,got=Math.hypot(l.x,l.z-.01);
  if(Math.abs(got-want)>.004)bad.push(`ellipse: loop at ${l.ry.toFixed(2)} radius ${got.toFixed(4)}, want about ${want.toFixed(4)}`);
  if(Math.abs(l.y-1)>1e-6)bad.push(`ellipse: loop y ${l.y}`)}
if(beltLoops([0,1,0,1,1,1]).length)bad.push('no belt (2 vertices) still gave loops');
if(bad.length){console.error('FAIL belt_loops:\n - '+bad.join('\n - '));process.exit(1)}
console.log(`belt_loops ok: ${LOOP.angles.length} loops on ${H.kinds.join(' / ')}, mirrored, clear of the belt`);
