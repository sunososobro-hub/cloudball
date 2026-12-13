/* #236 part 14: face paint only on skin-group vertices (skinVertices), and every body material carries vertexColors (bodyVertexColors), so the plain
   kit and the plain skin share one skinned fragment program. Same stub loader as face_roll.check.mjs. */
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
const dir=mkdtempSync(path.join(tmpdir(),'bodyvc-')),file=path.join(dir,'players_stub.mjs');
let M; try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {skinVertices,bodyVertexColors}=M;
/* 8 vertices: jersey triangles 0-2 and 3-5, skin 5-7 (vertex 5 shared), a trim part with no name entry for the skin */
const IX=new Uint16Array([0,1,2, 3,4,5, 5,6,7, 2,3,4]),groups=[[0,6,'jersey'],[6,3,'skin'],[9,3,'trim']];
const m=skinVertices(groups,IX,9);
if([...m].join('')!=='000001110')bad.push('skinVertices marks '+[...m].join('')+', want 000001110 (only vertices drawn by skin triangles)');
if(skinVertices([[0,12,'jersey']],IX,8).some(x=>x))bad.push('no skin group must mark nothing');
const a={vertexColors:false,needsUpdate:false},b={vertexColors:true,needsUpdate:false},out=bodyVertexColors([a,b,null]);
if(!a.vertexColors||!a.needsUpdate)bad.push('a plain body material must get vertexColors and a rebuild');
if(b.needsUpdate)bad.push('a material already on vertexColors must not be rebuilt');
if(out.length!==3)bad.push('bodyVertexColors returns the array');
if(bad.length){console.error('FAIL body_vc:\n - '+bad.join('\n - '));process.exit(1)}
console.log('body_vc ok');
