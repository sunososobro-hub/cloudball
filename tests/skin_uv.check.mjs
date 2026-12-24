/* #1847: assets/skin_uv.b64.txt (assets/tools/skin_uv.py) must belong to the shipped players.b64.txt. A pack rebuild can reorder corners and keep the
 * vertex and corner counts, so counts prove nothing: the group table must be equal, every listed corner must hold the vertex its copy is made from, and
 * render/players.js joinUV must take the shipped file and refuse one whose corners are shifted. */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],SHIFT=12;   /* corners the #1678 part 10 rebuild moved the skin group by */
const f=function(){},stub=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:stub,apply:()=>stub,construct:()=>stub,set:()=>true});
globalThis.__THREE_STUB=stub;console.warn=()=>{};   /* players.js imports its optional modules from the temp folder: not found, not needed */
const src=readFileSync(path.join(ROOT,'render/players.js'),'utf8').replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;').replace(/from '\.\.\/league\/players\.js'/,`from '${pathToFileURL(path.join(ROOT,'league/players.js')).href}'`);
const dir=mkdtempSync(path.join(tmpdir(),'skinuv-')),file=path.join(dir,'players_stub.mjs');let M;
try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const bytes=n=>Buffer.from(readFileSync(path.join(ROOT,'assets',n),'utf8').trim(),'base64'),head=b=>{const l=b.readUInt32LE(4);return [JSON.parse(b.toString('utf8',8,8+l)),8+l]};
const pk=bytes('players.b64.txt'),[H,hp]=head(pk),uv=bytes('skin_uv.b64.txt'),[U,hu]=head(uv),n=H.n;
const ixAt=hp+n*6*H.kinds.length+n*8,IX=Uint16Array.from({length:H.ni},(_,i)=>pk.readUInt16LE(ixAt+i*2));
if(ixAt+H.ni*2!==pk.length)bad.push('players.b64.txt: the index buffer is not where pack_players.py puts it');
for(const [g,[s,c]] of Object.entries(U.groups)){const p=H.groups.find(q=>q[2]===g);if(!p||p[0]!==s||p[1]!==c)bad.push(`group ${g}: the UV file says ${s}+${c}, the pack says ${p?p[0]+'+'+p[1]:'nothing'}`)}
const exAt=hu+n*4;let fxAt=exAt+U.nExtra*6;fxAt+=(4-fxAt%4)%4;let wrong=0;
for(let i=0;i<U.nFix;i++){const c=uv.readUInt32LE(fxAt+i*8),e=uv.readUInt32LE(fxAt+i*8+4);if(IX[c]!==uv.readUInt16LE(exAt+e*6))wrong++}
if(wrong)bad.push(`${wrong} of ${U.nFix} listed corners hold another vertex than their copy's source`);
const arrays=()=>({P0:new Float32Array(n*3),SI:new Uint16Array(n*4),SW:new Float32Array(n*4),WQ:new Uint8Array(n*4),D:{},IX:IX.slice()});
if(!M.joinUV(uv.toString('base64'),{...H},arrays()))bad.push('joinUV refuses the shipped skin_uv.b64.txt');
const old=Buffer.from(uv);for(let i=0;i<U.nFix;i++)old.writeUInt32LE(old.readUInt32LE(fxAt+i*8)-SHIFT,fxAt+i*8);
const A=arrays();if(M.joinUV(old.toString('base64'),{...H},A)!==null)bad.push('joinUV takes a file whose corners are shifted');
if(A.IX.some((v,i)=>v!==IX[i]))bad.push('joinUV changed the indices of a pack it refused');
if(bad.length){console.error('FAIL skin_uv (rerun python3 assets/tools/skin_uv.py <makehuman clone> assets):\n- '+bad.join('\n- '));process.exit(1)}
console.log(`ok skin_uv: ${U.nFix} seam corners, ${U.nExtra} copies, groups match the pack`);
