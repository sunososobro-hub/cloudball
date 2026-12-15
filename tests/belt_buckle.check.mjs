/* #1678 part 9: render/belt_buckle.js on the shipped pack (assets/players.b64.txt). The belt band is cut out of the 'dark' group the way
   players.js cutKitGroups does it (triangle vertex above BELT_MIN_Y), for every build (normal + slim / power / heavy).
   Fails when a build does not get exactly 2 boxes (plate, centre bar); the plate is off the front centre line (> 5 mm) or off belt height;
   it does not cover the band top to bottom; any belt vertex in the front window pokes through its inner face; the bar does not stand
   proud of the plate; two calls differ (not deterministic); or no belt does not give no buckle. Usage: node tests/belt_buckle.check.mjs */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {beltBuckle,BUCKLE} from '../render/belt_buckle.js';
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
let shown='';
for(const kind of H.kinds){
  const P=new Float32Array(n*3);for(let i=0;i<n*3;i++)P[i]=H.lo[i%3]+Pq[i]*H.ps[i%3]+(Dl[kind]?Dl[kind][i]*H.ds:0);
  const pts=[];for(let k=ds;k<ds+dc;k+=3){const t=[IX[k],IX[k+1],IX[k+2]];if(!t.some(v=>P[v*3+1]>=BELT_MIN_Y))continue;for(const v of t)pts.push(P[v*3],P[v*3+1],P[v*3+2])}
  const m=pts.length/3,tag=kind+':',B=beltBuckle(pts);
  if(JSON.stringify(B)!==JSON.stringify(beltBuckle(pts)))bad.push(`${tag} not deterministic`);
  if(B.length!==2){bad.push(`${tag} ${B.length} boxes, want 2`);continue}
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;
  for(let i=0;i<m;i++){x0=Math.min(x0,pts[i*3]);x1=Math.max(x1,pts[i*3]);y0=Math.min(y0,pts[i*3+1]);y1=Math.max(y1,pts[i*3+1]);z0=Math.min(z0,pts[i*3+2]);z1=Math.max(z1,pts[i*3+2])}
  const [pl,bar]=B,cx=(x0+x1)/2,cz=(z0+z1)/2;
  if(Math.abs(pl.x-cx)>.005)bad.push(`${tag} plate ${((pl.x-cx)*1000).toFixed(1)} mm off the front centre line`);
  if(!(pl.z>cz))bad.push(`${tag} plate not on the front (+z)`);
  if(pl.y-pl.h/2>y0+1e-6||pl.y+pl.h/2<y1-1e-6)bad.push(`${tag} plate does not cover the belt band ${y0.toFixed(3)}..${y1.toFixed(3)}`);
  let worst=-1e9;for(let i=0;i<m;i++)if(Math.abs(pts[i*3]-cx)<=BUCKLE.win&&pts[i*3+2]>cz)worst=Math.max(worst,pts[i*3+2]-(pl.z-pl.d/2));
  if(!(worst<0))bad.push(`${tag} a belt vertex pokes ${(worst*1000).toFixed(2)} mm through the plate's inner face`);
  else if(-worst>.004)bad.push(`${tag} plate floats ${(-worst*1000).toFixed(1)} mm off the belt`);
  if(!(bar.z-bar.d/2>=pl.z+pl.d/2-1e-9&&bar.z>pl.z))bad.push(`${tag} centre bar does not stand proud of the plate`);
  if(!(bar.h<pl.h&&bar.w<pl.w))bad.push(`${tag} centre bar not smaller than the plate`);
  if(kind==='normal')shown=`plate ${(pl.w*1000).toFixed(0)}x${(pl.h*1000).toFixed(0)} mm, ${(-worst*1000).toFixed(1)} mm off the belt`;
}
if(beltBuckle([]).length||beltBuckle(new Float32Array(30)).length)bad.push('no belt should give no buckle');
if(bad.length){console.error(bad.map(p=>'  - '+p).join('\n'));console.error(`belt_buckle.check: FAIL (${bad.length})`);process.exit(1)}
console.log(`belt_buckle.check: ok (${H.kinds.length} builds; normal ${shown})`);
