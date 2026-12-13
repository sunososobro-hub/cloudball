/* #1465 D1(b) step 2: shoe upper + belt and eye white + iris each draw as one group per body, like trim + sock (trimsock.check).
   On the shipped pack (assets/players.b64.txt): every pair in SLOT_PAIRS shares no vertex (so the per-vertex colour pick is exact),
   b sits right behind a after the joins, no slot loses or gains a triangle, slotMarks channel k marks exactly pair k's b slot, and bodyGroups
   draws every triangle once: 6 groups with the pairs and the sole join (#1465 D1(b) step 4) on, 7 without the sole join, 7 without jersey + pants (#1465 D1(b) step 3), 10 with only trim + sock, 11 with none. Same stub loader as trimsock.check. */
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
const dir=mkdtempSync(path.join(tmpdir(),'slotpair-')),file=path.join(dir,'players_stub.mjs');
let M; try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {cutKitGroups,joinSlots,slotMarks,bodyGroups,SLOT_PAIRS,SLOT_CH,SOLE_JOIN}=M;
const b64=readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),u8=Buffer.from(b64,'base64'),buf=u8.buffer.slice(u8.byteOffset,u8.byteOffset+u8.length);
const hl=new DataView(buf).getUint32(4,true),PH=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,8,hl)));
let o=8+hl;const n=PH.n,take=(T,len)=>{const a=new T(buf,o,len);o+=len*T.BYTES_PER_ELEMENT;return a};
const Pq=take(Uint16Array,n*3);for(const k of PH.kinds.slice(1))take(Int16Array,n*3);take(Uint8Array,n*4);take(Uint8Array,n*4);const PIX=new Uint16Array(take(Uint16Array,PH.ni));
const PP=new Float32Array(n*3);for(let i=0;i<n*3;i++)PP[i]=PH.lo[i%3]+Pq[i]*PH.ps[i%3];
const IX=new Uint16Array(PIX),cut=cutKitGroups(PH,PP,IX),IX0=IX.slice(),J=IX.slice();
const joined=joinSlots(SLOT_PAIRS.reduce((g,[a,b])=>joinSlots(g,J,a,b),cut),J,...SOLE_JOIN);
const tris=(I,[s,c])=>{const m=new Map();for(let k=s;k<s+c;k+=3){const t=I[k]+','+I[k+1]+','+I[k+2];m.set(t,(m.get(t)||0)+1)}return m};
const same=(a,b)=>a.size===b.size&&[...a].every(([k,v])=>b.get(k)===v);
const verts=(I,[s,c])=>{const v=new Set();for(let k=s;k<s+c;k++)v.add(I[k]);return v};
const by=Object.fromEntries(cut.map(g=>[g[2],g])),jb=Object.fromEntries(joined.map(g=>[g[2],g]));
if(SLOT_PAIRS.length!==4||SLOT_CH!==4)bad.push('SLOT_PAIRS: '+SLOT_PAIRS.length+' pairs, '+SLOT_CH+' channels');
for(const nm in by)if(!jb[nm]||!same(tris(IX0,by[nm]),tris(J,jb[nm])))bad.push('slot '+nm+' lost or changed triangles');
const SM=slotMarks(joined,J,n),rows=[];
SLOT_PAIRS.forEach(([a,b],ch)=>{const ks={};for(const s of [a,b])for(const v of verts(J,jb[s]||[0,0]))ks[v]=SM[v*SLOT_CH+ch];
  if(!jb[a]||!jb[b]){bad.push(a+'/'+b+': slot missing');return}
  if(jb[a][0]+jb[a][1]!==jb[b][0])bad.push(b+' range does not follow '+a);
  const va=verts(J,jb[a]),vb=verts(J,jb[b]);let sh=0;for(const v of vb)if(va.has(v))sh++;if(sh)bad.push(a+'/'+b+': '+sh+' shared vertices');
  for(const v of va)if(ks[v]!==0){bad.push(a+' vertex '+v+' marked');break}
  for(const v of vb)if(ks[v]!==1){bad.push(b+' vertex '+v+' not marked');break}
  rows.push(a+'+'+b+' '+jb[a][1]/3+'+'+jb[b][1]/3);
  let mk=0;for(let v=0;v<n;v++)mk+=SM[v*SLOT_CH+ch];if(mk!==verts(J,jb[b]).size)bad.push('channel '+ch+' marks '+mk+' vertices, '+b+' has '+verts(J,jb[b]).size);
});
function cover(label,on,want){
  const G=bodyGroups(joined,on),all=tris(J,[Math.min(...joined.map(g=>g[0])),joined.reduce((s,g)=>s+g[1],0)]),got=new Map();
  for(const g of G)for(const [t,c] of tris(J,g))got.set(t,(got.get(t)||0)+c);
  if(G.length!==want)bad.push(label+': '+G.length+' groups, want '+want);
  if(!same(all,got))bad.push(label+': groups do not draw every triangle exactly once');
}
cover('all pairs',()=>true,6);cover('no sole join',a=>a!=='sole',7);cover('no jersey+pants',a=>a!=='jersey',7);cover('sole without slot pairs',a=>a==='sole'||a==='trim'||a==='jersey',9);cover('trim+sock only',a=>a==='trim',10);cover('no pairs',()=>false,11);
if(!jb.sole||jb.belt[0]+jb.belt[1]!==jb.sole[0])bad.push('sole range does not follow belt');
/* the joined material picks the sole per pixel by bind-pose height (CLEAT.soleY): no triangle may sit wholly on the wrong side of that line;
   triangles crossing it (the triangle cut went by centre) get the line instead of their own edge */
const side=(nm,below)=>{const [s,c]=jb[nm];let wrong=0,cross=0;for(let k=s;k<s+c;k+=3){const b=[0,1,2].map(d=>PP[J[k+d]*3+1]<M.CLEAT.soleY);
  if(b.every(x=>x!==below))wrong++;else if(b.some(x=>x!==below))cross++}return [wrong,cross,c/3]};
const sl=[['sole',true],['dark',false],['belt',false]].map(([nm,below])=>{const [w,x,t]=side(nm,below);if(w)bad.push(nm+': '+w+' triangles wholly on the wrong side of the sole line');return nm+' '+x+'/'+t});
rows.push('crossing the sole line: '+sl.join(', '));
if(bad.length){console.error('FAIL slotpair:\n - '+bad.slice(0,8).join('\n - '));process.exit(1)}
console.log(`slotpair ok (pack: ${rows.join(', ')} triangles; 11 slots -> 6 draws per body)`);
