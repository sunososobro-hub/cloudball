/* #1421 part 21: render/folds_tsl.js foldHeightNode must give the same height as render/folds.js foldHeight (the GPU bump is the
   TSL copy of the JS field; part 21 changed both). Runs the node builder on a tiny numeric stand-in for TSL (each node is its value) over the
   shipped pack's pants and jersey vertices, and fails on any difference above 1e-9 m. three is stubbed out of the import. */
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {foldHeight} from '../render/folds.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
/* Numeric TSL stand-in: V holds a scalar (length 1) or a vec3 */
class V{constructor(a){this.a=a}get x(){return new V([this.a[0]])}get y(){return new V([this.a[1]])}get z(){return new V([this.a[2]])}}
const v=t=>t instanceof V?t:new V([+t]);
const zip=(f)=>(p,q)=>{p=v(p);q=v(q);const n=Math.max(p.a.length,q.a.length);return new V(Array.from({length:n},(_,i)=>f(p.a[p.a.length>1?i:0],q.a[q.a.length>1?i:0])))};
const map=f=>p=>new V(v(p).a.map(f));
const T={add:zip((a,b)=>a+b),sub:zip((a,b)=>a-b),mul:zip((a,b)=>a*b),div:zip((a,b)=>a/b),max:zip(Math.max),
  sin:map(Math.sin),cos:map(Math.cos),abs:map(Math.abs),float:x=>v(x),vec3:(...c)=>new V(c),
  atan:(y,x)=>new V([Math.atan2(v(y).a[0],v(x).a[0])]),clamp:(p,lo,hi)=>map(t=>Math.min(hi,Math.max(lo,t)))(p),
  select:(c,a,b)=>c.a[0]?v(a):v(b)};
for(const k of ['add','sub','mul','div'])V.prototype[k]=function(q){return T[k](this,q)};
V.prototype.lessThan=function(q){return new V([this.a[0]<v(q).a[0]?1:0])};
V.prototype.greaterThan=function(q){return new V([this.a[0]>v(q).a[0]?1:0])};
V.prototype.dot=function(q){return new V([this.a.reduce((s,t,i)=>s+t*q.a[i],0)])};
V.prototype.sqrt=function(){return map(Math.sqrt)(this)};
/* Load folds_tsl.js with its three import stubbed */
const dir=mkdtempSync(path.join(tmpdir(),'foldpar-'));
let src=readFileSync(path.join(ROOT,'render/folds_tsl.js'),'utf8');const n0=src.length;
src=src.replace(/import \* as THREE from 'three\/webgpu';/,'const THREE={TSL:{}};');
if(src.length===n0)bad.push('could not stub the three import of render/folds_tsl.js');
src=src.replace("from './folds.js'","from "+JSON.stringify(pathToFileURL(path.join(ROOT,'render/folds.js')).href));
src=src.replace("from './cloth_folds.js'","from "+JSON.stringify(pathToFileURL(path.join(ROOT,'render/cloth_folds.js')).href));
src=src.replace("from './kit_ao.js'","from "+JSON.stringify(pathToFileURL(path.join(ROOT,'render/kit_ao.js')).href));   /* #1678 */
const file=path.join(dir,'folds_tsl_par.mjs');writeFileSync(file,src);
const M=await import(pathToFileURL(file).href);
/* Pack vertices (same reader as folds.check.mjs) */
const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64');
const hl=raw.readUInt32LE(4),H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n,J=H.joints;
let o=8+hl;const Pq=new Uint16Array(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+n*6));o+=n*6*H.kinds.length+n*8;
const IX=new Uint16Array(raw.buffer.slice(raw.byteOffset+o,raw.byteOffset+o+H.ni*2));
const P=i=>[0,1,2].map(d=>H.lo[d]+Pq[i*3+d]*H.ps[d]);
const verts=name=>{const g=H.groups.find(x=>x[2]===name),s=new Set();for(let k=g[0];k<g[0]+g[1];k++)s.add(IX[k]);return [...s].map(P)};
let worst=0,cnt=0;
for(const kind of ['pants','jersey']){
  for(const p of verts(kind)){
    const a=foldHeight(p[0],p[1],p[2],kind,J),b=v(M.foldHeightNode(T,new V(p),kind,J)).a[0];
    const d=Math.abs(a-b);worst=Math.max(worst,d);cnt++;
    if(!(d<=1e-9)){bad.push(`${kind} at ${p.map(t=>t.toFixed(3))}: js ${a} vs tsl ${b}`);break}
  }
}
if(!(cnt>400))bad.push('too few cloth vertices: '+cnt);
if(bad.length){console.error('FAIL folds_tsl parity:\n - '+bad.join('\n - '));process.exit(1)}
console.log(`folds_tsl parity ok: ${cnt} vertices, worst diff ${worst.toExponential(1)} m`);
