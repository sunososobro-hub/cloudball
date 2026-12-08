/* #1465 D1(b) step 5: hair joins the plain skin draw. On the shipped pack (assets/players.b64.txt), after the slot joins and the skin + hair join:
   splitShared leaves skin and hair with no shared vertex, every slot keeps its triangles (copies mapped back to their vertex), hair sits right
   behind skin, growCopies copies each vertex's values, splitNormals gives a vertex and its copy the normal the unsplit vertex had (three's
   computeVertexNormals sum), hairMarks sets channel HAIR_CH on exactly the hair vertices (no skin vertex, iris marks kept), and bodyGroups draws
   every triangle once: 5 groups with skin + hair on, 6 with ?off=skinhair. Same stub loader as slotpair.check. */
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
const dir=mkdtempSync(path.join(tmpdir(),'skinhair-')),file=path.join(dir,'players_stub.mjs');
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
const {splitShared,growCopies,splitTris,splitNormals,hairMarks,SKIN_HAIR,HAIR_CH}=M;
const J2=J.slice(),G=joinSlots(joined,J2,...SKIN_HAIR),IXs=J2.slice(),sp=splitShared(G,IXs,n),org=sp.orig,gb=Object.fromEntries(G.map(g=>[g[2],g]));
if(!org.length)bad.push('no shared skin/hair vertex: nothing to split (pack changed?)');
if(sp.n!==n+org.length)bad.push('vertex count '+sp.n);
const back=v=>v>=n?org[v-n]:v,unsplit=I=>Uint16Array.from(I,back);
for(const nm in gb)if(!same(tris(J2,gb[nm]),tris(unsplit(IXs),gb[nm])))bad.push('slot '+nm+' changed triangles');
for(const nm in by)if(!same(tris(IX0,by[nm]),tris(unsplit(IXs),gb[nm])))bad.push('slot '+nm+' differs from the cut');
const vs=verts(IXs,gb.skin),vh=verts(IXs,gb.hair);let sh=0;for(const v of vh)if(vs.has(v))sh++;if(sh)bad.push(sh+' skin/hair vertices still shared');
if(gb.skin[0]+gb.skin[1]!==gb.hair[0])bad.push('hair range does not follow skin');
for(let e=0;e<org.length;e++)if(!vs.has(org[e]))bad.push('copy '+e+' of a non-skin vertex');
const P2=growCopies(PP,3,org,n);let gbad=0;for(let e=0;e<org.length;e++)for(let d=0;d<3;d++)if(P2[(n+e)*3+d]!==PP[org[e]*3+d])gbad++;
for(let i=0;i<n*3;i++)if(P2[i]!==PP[i])gbad++;if(gbad||P2.length!==sp.n*3)bad.push('growCopies: '+gbad+' wrong values');
/* three's computeVertexNormals: per triangle (C - B) x (A - B) added to its three vertices, then normalized */
const normals=(P,I,nv)=>{const N=new Float64Array(nv*3);for(let t=0;t<I.length;t+=3){const a=I[t]*3,b=I[t+1]*3,c=I[t+2]*3;
  const cx=P[c]-P[b],cy=P[c+1]-P[b+1],cz=P[c+2]-P[b+2],ax=P[a]-P[b],ay=P[a+1]-P[b+1],az=P[a+2]-P[b+2],x=cy*az-cz*ay,y=cz*ax-cx*az,z=cx*ay-cy*ax;
  for(const v of [a,b,c]){N[v]+=x;N[v+1]+=y;N[v+2]+=z}}
  for(let v=0;v<nv;v++){const l=Math.hypot(N[v*3],N[v*3+1],N[v*3+2])||1;N[v*3]/=l;N[v*3+1]/=l;N[v*3+2]/=l}return N};
const N0=normals(PP,J,n),N1=normals(P2,IXs,sp.n);splitNormals(N1,P2,IXs,{orig:org,n0:n,tris:splitTris(IXs,org,n)});
let worst=0;for(let v=0;v<sp.n;v++){const w=back(v);for(let d=0;d<3;d++)worst=Math.max(worst,Math.abs(N1[v*3+d]-N0[w*3+d]))}
if(worst>1e-6)bad.push('normals differ from the unsplit mesh by '+worst.toExponential(2));
const SM=hairMarks(slotMarks(G,IXs,sp.n),G,IXs),SM0=slotMarks(joined,J,n);
for(const v of vh)if(SM[v*SLOT_CH+HAIR_CH]!==1){bad.push('hair vertex '+v+' not marked');break}
for(const v of vs)if(SM[v*SLOT_CH+HAIR_CH]!==0){bad.push('skin vertex '+v+' marked');break}
for(const v of verts(J,jb.iris))if(SM[v*SLOT_CH+HAIR_CH]!==SM0[v*SLOT_CH+HAIR_CH]){bad.push('iris mark changed');break}
for(const v of verts(J,jb.eyeWhite))if(SM[v*SLOT_CH+HAIR_CH]!==0){bad.push('eye white marked');break}
function cover(label,on,want){
  const Gs=bodyGroups(G,on),all=tris(IXs,[Math.min(...G.map(g=>g[0])),G.reduce((s,g)=>s+g[1],0)]),got=new Map();
  for(const g of Gs)for(const [t,c] of tris(IXs,g))got.set(t,(got.get(t)||0)+c);
  if(Gs.length!==want)bad.push(label+': '+Gs.length+' groups, want '+want);
  if(!same(all,got))bad.push(label+': groups do not draw every triangle exactly once');
}
cover('skin+hair',()=>true,5);cover('off=skinhair',a=>a!=='skin',6);
if(bodyGroups(joined,()=>true).length!==6)bad.push('unsplit pack (hair not behind skin) must keep 6 groups');
if(bad.length){console.error('FAIL skinhair:\n - '+bad.slice(0,8).join('\n - '));process.exit(1)}
console.log(`skinhair ok (pack: ${org.length} hairline vertices copied, ${gb.hair[1]/3} hair triangles join skin; normals within ${worst.toExponential(1)}; 6 -> 5 draws per body)`);
