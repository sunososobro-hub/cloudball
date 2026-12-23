/* #1678 part 11: the baked uniform. assets/kit_uv.b64.txt (assets/tools/kit_bake.py) must join to the shipped pack through render/players.js joinUV:
 * every jersey / pants corner gets a UV, every other corner stays at (0, 0) (the flat, open texel), copies sit on their source vertex, no triangle is
 * flipped or badly stretched and no two overlap, and the skin UVs (max tier) still join on top without moving a kit corner. Plus the texture's size and budget. */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],SIZE=1024,BUDGET=110e3;   /* texture side (KB_SIZE), bytes allowed for it */
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();console.warn=()=>{};   /* players.js imports its optional modules from the temp folder: not found, not needed */
const src=readFileSync(path.join(ROOT,'render/players.js'),'utf8').replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;').replace(/from '\.\.\/league\/players\.js'/,`from '${pathToFileURL(path.join(ROOT,'league/players.js')).href}'`);
const dir=mkdtempSync(path.join(tmpdir(),'kitbake-')),file=path.join(dir,'players_stub.mjs');let M;
try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const read=f=>readFileSync(path.join(ROOT,'assets',f),'utf8'),raw=Buffer.from(read('players.b64.txt').trim(),'base64'),hl=raw.readUInt32LE(4),buf=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length);
function pack(){
  const H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n;let o=8+hl;const take=(T,k)=>{const a=new T(buf.slice(o,o+k*T.BYTES_PER_ELEMENT));o+=k*T.BYTES_PER_ELEMENT;return a};
  const Pq=take(Uint16Array,n*3),D={};for(const k of H.kinds.slice(1))D[k]=take(Int16Array,n*3);const JI=take(Uint8Array,n*4),WQ=take(Uint8Array,n*4),IX=take(Uint16Array,H.ni);
  return {H,A:{P0:Float32Array.from(Pq,(q,i)=>H.lo[i%3]+q*H.ps[i%3]),SI:new Uint16Array(JI),SW:Float32Array.from(WQ,w=>w/255),WQ,D,IX}};
}
const kitTxt=read('kit_uv.b64.txt'),{H,A}=pack(),n0=H.n,IX0=A.IX.slice(),J=M.joinUV(kitTxt,H,A);
if(!J)bad.push('kit_uv.b64.txt does not join to players.b64.txt (rerun assets/tools/kit_bake.py assets)');
else{
  const {IX}=A,kit=new Uint8Array(H.ni);for(const [s,c,nm] of H.groups)if(nm==='jersey'||nm==='pants')kit.fill(1,s,s+c);
  let zero=0,off=0,moved=0,flip=0;const ratio=[],grid=new Uint8Array(SIZE*SIZE);let over=0,filled=0;
  for(let k=0;k<H.ni;k++){const u=J.uv[IX[k]*2],v=J.uv[IX[k]*2+1];if(kit[k]){if(!(u>0&&u<1&&v>0&&v<1))zero++}else if(u||v||IX[k]!==IX0[k])off++;
    for(let d=0;d<3;d++)if(J.P0[IX[k]*3+d]!==A.P0[IX0[k]*3+d])moved++}
  if(zero)bad.push(`${zero} jersey / pants corners have no UV`);if(off)bad.push(`${off} corners off the kit carry a kit UV or point at a copy`);if(moved)bad.push(`${moved} corner coordinates moved: a copy is not on its source vertex`);
  for(let k=0;k<H.ni;k+=3)if(kit[k]){const [a,b,c]=[0,1,2].map(d=>IX[k+d]),U=i=>[J.uv[i*2],J.uv[i*2+1]],P=i=>[0,1,2].map(d=>J.P0[i*3+d]),[ua,ub,uc]=[a,b,c].map(U),[pa,pb,pc]=[a,b,c].map(P);
    const s2=(ub[0]-ua[0])*(uc[1]-ua[1])-(ub[1]-ua[1])*(uc[0]-ua[0]),e=pb.map((x,d)=>x-pa[d]),f=pc.map((x,d)=>x-pa[d]),a3=Math.hypot(e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]);
    if(s2<=0)flip++;ratio.push(Math.sqrt(Math.abs(s2)/a3));
    const px=[ua,ub,uc].map(q=>[q[0]*SIZE,q[1]*SIZE]);   /* texel centres well inside the triangle: a second hit = overlapping charts */
    for(let y=Math.floor(Math.min(...px.map(q=>q[1])));y<=Math.max(...px.map(q=>q[1]));y++)for(let x=Math.floor(Math.min(...px.map(q=>q[0])));x<=Math.max(...px.map(q=>q[0]));x++){
      const w=[0,1,2].map(i=>{const [p,q]=[px[i],px[(i+1)%3]];return ((q[0]-p[0])*(y+.5-p[1])-(q[1]-p[1])*(x+.5-p[0]))/(s2*SIZE*SIZE)});if(Math.min(...w)>.02){if(grid[y*SIZE+x]++)over++;else filled++}}}
  ratio.sort((x,y)=>x-y);const q=p=>ratio[Math.floor(p*(ratio.length-1))];
  if(flip>ratio.length*.005)bad.push(`${flip} of ${ratio.length} kit triangles are flipped in UV space`);
  if(over>filled*.005)bad.push(`${over} texels lie in two triangles: charts overlap`);
  if(q(.95)/q(.05)>2.5)bad.push(`texel density varies ${(q(.95)/q(.05)).toFixed(2)}x between the 5th and 95th percentile (max 2.5)`);
  if(1e3/(q(.5)*SIZE)>2.5)bad.push(`${(1e3/(q(.5)*SIZE)).toFixed(2)} mm per texel: too coarse for the folds`);
  console.log(`kit uv: ${H.n-n0} copies, ${flip} flipped, ${over} overlapping texels, ${(1e3/(q(.5)*SIZE)).toFixed(2)} mm per texel, density p95/p5 ${(q(.95)/q(.05)).toFixed(2)}, atlas ${(filled/SIZE/SIZE*100).toFixed(0)} % used`);
  /* the max tier: skin UVs on top of the kit's give what each file gives alone */
  const S=pack(),only=M.joinUV(read('skin_uv.b64.txt'),S.H,S.A),IB=IX.slice(),H2={...H},B=M.joinUV(read('skin_uv.b64.txt'),H2,{...J,IX:IB});let d=0;
  if(!only||!B)bad.push('skin_uv.b64.txt no longer joins on top of the kit UVs');
  else{for(let k=0;k<H.ni;k++)for(let c=0;c<2;c++){const want=kit[k]?J.uv[IX[k]*2+c]:only.uv[S.A.IX[k]*2+c];if(B.uv[IB[k]*2+c]!==want)d++}
    if(d)bad.push(`${d} UV values change when the skin UVs join on top of the kit UVs`);
    if(B.seam.length!==H2.n-n0||B.n0!==n0)bad.push('seam list does not cover both sets of copies');
    d=0;B.seam.forEach((v,e)=>{for(let c=0;c<3;c++)if(B.P0[v*3+c]!==B.P0[(n0+e)*3+c])d++});if(d)bad.push('a seam entry names the wrong source vertex')}
}
{const {H,A}=pack();H.n++;if(M.joinUV(kitTxt,H,A)!==null)bad.push('a file for another pack must not join (null = the old folds)')}
const im=readFileSync(path.join(ROOT,'assets/tex/kit_folds.webp'));
if(im.toString('latin1',0,4)!=='RIFF'||im.toString('latin1',12,16)!=='VP8 ')bad.push('kit_folds.webp is not a lossy WebP');
else if((im.readUInt16LE(26)&0x3fff)!==SIZE||(im.readUInt16LE(28)&0x3fff)!==SIZE)bad.push('kit_folds.webp is not '+SIZE+' px');
if(im.length>BUDGET)bad.push(`kit_folds.webp is ${im.length} bytes, budget ${BUDGET}`);
if(bad.length){console.error('FAIL kit_bake:\n- '+bad.join('\n- '));process.exit(1)}
console.log('ok kit_bake');
