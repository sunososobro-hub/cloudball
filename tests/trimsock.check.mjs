/* #1465 D1(b): trim and socks draw as one group. joinSlots puts the sock range right behind the trim range in the index buffer without losing,
   duplicating or reordering any other slot; kitSlotOf marks the sock vertices; trim and sock share no vertex (so the per-vertex colour pick
   is exact) on the shipped pack (assets/players.b64.txt). Same stub loader as cleat.check. */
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
const dir=mkdtempSync(path.join(tmpdir(),'trimsock-')),file=path.join(dir,'players_stub.mjs');
let M; try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {cutKitGroups,joinSlots,kitSlotOf}=M;
const triSet=(IX,[s,c])=>{const m=new Map();for(let k=s;k<s+c;k+=3){const t=IX[k]+','+IX[k+1]+','+IX[k+2];m.set(t,(m.get(t)||0)+1)}return m};
const same=(a,b)=>a.size===b.size&&[...a].every(([k,n])=>b.get(k)===n);
function audit(label,before,IX0,joinedIX,joined,nv){
  const by=Object.fromEntries(before.map(g=>[g[2],g])),jb=Object.fromEntries(joined.map(g=>[g[2],g]));
  if(joined.length!==before.length)bad.push(label+': slot count changed');
  for(const n in by)if(!jb[n]||!same(triSet(IX0,by[n]),triSet(joinedIX,jb[n])))bad.push(label+': slot '+n+' lost or changed triangles');
  if(!jb.trim||!jb.sock||jb.trim[0]+jb.trim[1]!==jb.sock[0])bad.push(label+': sock range does not follow the trim range');
  const end=g=>g[0]+g[1],lo=Math.min(...before.map(g=>g[0])),hi=Math.max(...before.map(end));
  if(Math.min(...joined.map(g=>g[0]))!==lo||Math.max(...joined.map(end))!==hi)bad.push(label+': groups moved outside their old span');
  const ks=kitSlotOf(joined,joinedIX,nv),tv=new Set();for(let k=jb.trim[0];k<end(jb.trim);k++)tv.add(joinedIX[k]);
  for(let k=jb.sock[0];k<end(jb.sock);k++){const v=joinedIX[k];if(ks[v]!==1)bad.push(label+': sock vertex '+v+' not marked');if(tv.has(v)){bad.push(label+': vertex '+v+' is both trim and sock');break}}
  for(const v of tv)if(ks[v]!==0){bad.push(label+': trim vertex '+v+' marked as sock');break}
  return {trim:jb.trim[1]/3,sock:jb.sock[1]/3};
}
/* Synthetic: groups in pack order with something between trim and sock */
{const IX=new Uint16Array([0,1,2, 3,4,5, 6,7,8, 9,10,11, 12,13,14]),before=[[0,3,'jersey'],[3,3,'trim'],[6,3,'pants'],[9,3,'skin'],[12,3,'sock']];
 const J=IX.slice(),g=joinSlots(before,J,'trim','sock');audit('synthetic',before,IX,J,g,15);
 if(g.map(x=>x[2]).join()!=='jersey,trim,sock,pants,skin')bad.push('synthetic: order '+g.map(x=>x[2]).join());}
/* Shipped pack */
const b64=readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),u8=Buffer.from(b64,'base64'),buf=u8.buffer.slice(u8.byteOffset,u8.byteOffset+u8.length);
const hl=new DataView(buf).getUint32(4,true),PH=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,8,hl)));
let o=8+hl;const n=PH.n,take=(T,len)=>{const a=new T(buf,o,len);o+=len*T.BYTES_PER_ELEMENT;return a};
const Pq=take(Uint16Array,n*3);for(const k of PH.kinds.slice(1))take(Int16Array,n*3);take(Uint8Array,n*4);take(Uint8Array,n*4);const PIX=new Uint16Array(take(Uint16Array,PH.ni));
const PP=new Float32Array(n*3);for(let i=0;i<n*3;i++)PP[i]=PH.lo[i%3]+Pq[i]*PH.ps[i%3];
const IX=new Uint16Array(PIX),cut=cutKitGroups(PH,PP,IX),IX0=IX.slice(),J=IX.slice(),joined=joinSlots(cut,J,'trim','sock');
const r=audit('pack',cut,IX0,J,joined,n);
if(!r.trim||!r.sock)bad.push('pack: empty trim or sock');
if(bad.length){console.error('FAIL trimsock:\n - '+bad.slice(0,8).join('\n - '));process.exit(1)}
console.log(`trimsock ok (pack: ${r.trim} trim + ${r.sock} sock triangles in one group, ${cut.length} slots)`);
