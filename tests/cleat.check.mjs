/* #1421 part 10: cleats. cutKitGroups cuts the shoe's bottom band (dark triangles below CLEAT.soleY) into its own 'sole' slot, keeps the belt cut,
   and loses or duplicates no triangle. Runs the real cut on a synthetic body and on the shipped pack (assets/players.b64.txt). Same stub loader as body_vc. */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();
const src=readFileSync(path.join(ROOT,'render/players.js'),'utf8')
  .replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;')
  .replace(/from '\.\.\/league\/players\.js'/,`from '${pathToFileURL(path.join(ROOT,'league/players.js')).href}'`);
const dir=mkdtempSync(path.join(tmpdir(),'cleat-')),file=path.join(dir,'players_stub.mjs');
let M; try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {cutKitGroups,CLEAT}=M;
const tris=(IX,P0,g)=>{const out=[];for(let k=g[0];k<g[0]+g[1];k+=3){const t=[IX[k],IX[k+1],IX[k+2]];out.push({key:t.join(','),y:(P0[t[0]*3+1]+P0[t[1]*3+1]+P0[t[2]*3+1])/3})}return out};
function audit(label,H,P0,IX){
  const before=new Map();for(const g of H.groups)for(const t of tris(IX,P0,g))before.set(t.key,(before.get(t.key)||0)+1);
  const IX2=new Uint16Array(IX),groups=cutKitGroups(H,P0,IX2),after=new Map(),by={};
  for(const g of groups){by[g[2]]=tris(IX2,P0,g);for(const t of by[g[2]])after.set(t.key,(after.get(t.key)||0)+1)}
  if(before.size!==after.size||[...before].some(([k,n])=>after.get(k)!==n))bad.push(label+': the cut must keep every triangle exactly once');
  const sole=by.sole||[],dark=by.dark||[],belt=by.belt||[];
  if(!sole.length)bad.push(label+': no sole group');
  if(sole.some(t=>t.y>=CLEAT.soleY))bad.push(label+': a sole triangle sits at or above CLEAT.soleY');
  if(dark.some(t=>t.y<CLEAT.soleY))bad.push(label+': a shoe-upper triangle sits below CLEAT.soleY');
  if(!belt.length||belt.some(t=>t.y<=.5))bad.push(label+': belt cut lost or moved');
  for(const g of groups)if(!['jersey','pants','skin','dark','sock','hair','eyeWhite','iris','trim','belt','sole'].includes(g[2]))bad.push(label+': unknown slot '+g[2]);
  return {sole:sole.length,dark:dark.length,belt:belt.length};
}
/* Synthetic: a jersey triangle away from the skin, 3 skin triangles, 3 each of a sole band (y .01), a shoe upper (y .06) and a belt (y 1.0) */
const P0=new Float32Array(16*3*3),IXs=[];let v=0;
const H={groups:[[0,3,'jersey'],[3,9,'skin'],[12,27,'dark']]};
const addTri=(y,x=0)=>{for(let j=0;j<3;j++){P0[v*3]=x+j*.01;P0[v*3+1]=y;P0[v*3+2]=-1;IXs.push(v++)}};
addTri(1.3,5);for(let i=0;i<3;i++)addTri(.5,-5);for(const y of [.01,.06,1.0,.06,.01,1.0,.01,.06,1.0])addTri(y);
const s=audit('synthetic',H,P0,new Uint16Array(IXs));
if(s.sole!==3||s.dark!==3||s.belt!==3)bad.push(`synthetic: want 3 sole / 3 upper / 3 belt, got ${s.sole}/${s.dark}/${s.belt}`);
/* Shipped pack: the sole is a band, not the whole shoe and not a sliver (share of the shoe triangles) */
const b64=readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),u8=Buffer.from(b64,'base64'),buf=u8.buffer.slice(u8.byteOffset,u8.byteOffset+u8.length);
const hl=new DataView(buf).getUint32(4,true),PH=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,8,hl)));
let o=8+hl;const n=PH.n,take=(T,len)=>{const a=new T(buf,o,len);o+=len*T.BYTES_PER_ELEMENT;return a};
const Pq=take(Uint16Array,n*3);for(const k of PH.kinds.slice(1))take(Int16Array,n*3);take(Uint8Array,n*4);take(Uint8Array,n*4);const PIX=new Uint16Array(take(Uint16Array,PH.ni));
const PP=new Float32Array(n*3);for(let i=0;i<n*3;i++)PP[i]=PH.lo[i%3]+Pq[i]*PH.ps[i%3];
const r=audit('pack',PH,PP,PIX),share=r.sole/(r.sole+r.dark);
if(share<.2||share>.8)bad.push(`pack: sole is ${(share*100).toFixed(0)}% of the shoe triangles, want 20-80%`);
if(bad.length){console.error('FAIL cleat:\n - '+bad.join('\n - '));process.exit(1)}
console.log(`cleat ok (pack: ${r.sole} sole / ${r.dark} upper / ${r.belt} belt triangles, sole ${(share*100).toFixed(0)}% of the shoe)`);
