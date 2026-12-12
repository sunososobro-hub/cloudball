/* #541 part 7: the throat and the V of the chest take the chin's / shirt's shade in the face paint (THROAT, throatShade in render/players.js), so the
   bare skin under the face no longer reads paler than the face on every tint. Runs faceColors on the real player pack (assets/players.b64.txt). */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();
const src=readFileSync(path.join(ROOT,'render/players.js'),'utf8')
  .replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;')
  .replace(/from '\.\.\/league\/players\.js'/,`from '${pathToFileURL(path.join(ROOT,'league/players.js')).href}'`)
  +'\nexport const __pack=()=>PACK, __face=(...a)=>faceColors(...a);';
const dir=mkdtempSync(path.join(tmpdir(),'throat-')),file=path.join(dir,'players_stub.mjs');
let M; try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
globalThis.fetch=async u=>({text:async()=>readFileSync(path.join(ROOT,'assets',path.basename(String(u))),'utf8')});
await M.loadPlayerAssets('./assets/');
const {THROAT,throatShade,skinVertices}=M,P=M.__pack(),{P0,H}=P,n=H.n,SV=skinVertices(P.groups,P.IX,n);
const at=(i,d)=>P0[i*3+d];
/* pure shape */
if(throatShade(0,1.7,.1)!==1)bad.push('the face itself (above the chin) must not take the throat shade');
if(throatShade(0,1.4,.1)!==1)bad.push('skin below the collar band must keep its bare tone');
if(throatShade(.2,1.55,.1)!==1)bad.push('skin wider than xOut (shoulders, arms) must keep its bare tone');
if(throatShade(0,1.55,-.02)!==1)bad.push('the back of the neck must keep its bare tone');
if(!(throatShade(0,THROAT.topY,.1)<throatShade(0,THROAT.botY,.1)))bad.push('the shade must be deepest right under the chin');
let t0=null;
for(const look of [0,7]){   /* look 0 = bare face; look 7 = a face with facial hair, which multiplies on top (so it may only be darker) */
  const C=M.__face(P0,look,0,0,0);let fr=[0,0],face=[0,0],off=0,back=0;
  for(let i=0;i<n;i++){const x=at(i,0),y=at(i,1),z=at(i,2),c=C[i*4]/255;
    if(!SV[i]){if(C[i*4]!==255||C[i*4+1]!==255||C[i*4+2]!==255)off++;continue}
    if(z<-.02&&y<1.62&&y>1.5&&c<1)back++;
    if(Math.abs(x)<.06&&z>.05&&y>THROAT.botY&&y<THROAT.topY){fr[0]+=c;fr[1]++}
    if(Math.abs(x)<.06&&y>1.66&&y<1.73&&z>.09){face[0]+=c;face[1]++}}
  const t=fr[0]/Math.max(fr[1],1),f=face[0]/Math.max(face[1],1);
  if(fr[1]<20)bad.push(`look ${look}: only ${fr[1]} front throat / V skin vertices found`);
  if(!(t<f))bad.push(`look ${look}: throat / V mean ${t.toFixed(3)} still lighter than the mid face ${f.toFixed(3)}`);
  if(look===0&&!(t>1-THROAT.k-.01))bad.push(`look ${look}: throat / V mean ${t.toFixed(3)} darker than 1 - THROAT.k`);
  if(off)bad.push(`look ${look}: ${off} non-skin vertices got paint`);
  if(look===0&&back)bad.push(`look ${look}: ${back} back-of-neck vertices got the throat shade`);
  if(look&&!(t<=t0+1e-9))bad.push(`look ${look}: facial hair made the throat lighter (${t.toFixed(3)} > ${t0.toFixed(3)})`);
  if(look===0){t0=t;console.log(`throat: front throat / V ${t.toFixed(3)} (${fr[1]} verts), mid face ${f.toFixed(3)}`)}
}
if(bad.length){console.error('FAIL throat:\n - '+[...new Set(bad)].join('\n - '));process.exit(1)}
console.log('throat ok');
process.exit(0);
