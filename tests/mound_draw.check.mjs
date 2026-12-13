/* #1670 part 3: the drawn game mound (render/props/mound.js `moundY`, the surface everyone stands on via stand.js) is the regulation one:
 * crown 10 in over the rubber and the table round it, a fall of 1 in per ft from 6 in in front of the rubber, 0 outside the 18 ft circle,
 * centred 18 in in front of the rubber; the old 7.5 cm crown and the foot channel (FOOT) are gone. mound.js is loaded with three.js stubbed
 * (as tests/chalk_flat.check.mjs does); only the height function is read. Display only (rules 10, 12). */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],b=m=>bad.push(m);
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();
const raw=readFileSync(path.join(ROOT,'render/props/mound.js'),'utf8');
const src=raw.replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;')
  .replace(/^import \* as TSL from 'three\/tsl';.*$/m,'const TSL=globalThis.__THREE_STUB;')
  .replace(/^import \{mat\} from '\.\.\/pbr\.js';.*$/m,'const mat=globalThis.__THREE_STUB;')
  .replace(/^import \{FIELD\} from '\.\/field\.js';.*$/m,'const FIELD=globalThis.__THREE_STUB;')
  .replace(/from '(\.\.?\/[^']+)'/g,(_,r)=>`from '${pathToFileURL(path.join(ROOT,'render/props',r)).href}'`);
if(/from 'three/.test(src))b('mound.js has a three.js import this check does not stub');
const dir=mkdtempSync(path.join(tmpdir(),'mdraw-')),file=path.join(dir,'mound_stub.mjs');
let M;try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {moundY,MOUND}=M,{MOUND_REG:G,regMoundY}=await import('../render/mound_shape.js');
const IN=.0254,FT=.3048,TOL=.02;/* lumps, cleat digs and the 6 mm lift at the edge: under 2 cm */
if('FOOT' in MOUND||'FOOT_DARK' in MOUND||'RUBBER_DIP' in MOUND)b('the old foot channel / rubber dip constants are still there');
if(MOUND.H!==G.H||MOUND.R!==G.R||MOUND.C!==G.C)b('MOUND H / R / C are not the regulation numbers (a second number)');
/* crown: over and round the rubber the surface is the 10 in crown (within the lumps) */
const [rx0,rx1,rz0,rz1]=G.RUBBER,rz=(rz0+rz1)/2;
for(const [x,z] of [[0,rz],[rx0,rz],[rx1,rz],[0,rz0-.3],[0,rz1+.1],[.4,rz]]){const y=moundY(x,z);if(Math.abs(y-G.H)>TOL)b(`crown at (${x}, ${z.toFixed(2)}) is ${(y*1000).toFixed(0)} mm, want ${(G.H*1000).toFixed(0)}`)}
/* front slope: 1 in per ft toward home on the centre line past the push-off trench and pit's reach is not asserted; the plain plane is */
const z0=rz1+6*IN;
for(const k of [3,5,7]){const z=z0+k*FT,y=moundY(.9,z),want=regMoundY(.9,z);if(Math.abs(y-want)>TOL)b(`${k} ft down the slope: ${(y*1000).toFixed(0)} mm, want ${(want*1000).toFixed(0)} (1 in per ft)`)}
{const a=moundY(1,z0+2*FT),c=moundY(1,z0+8*FT),fall=(a-c)/(6*FT);if(Math.abs(fall-1/12)>.02)b(`measured fall ${fall.toFixed(3)} per m, want ${(1/12).toFixed(3)}`)}
/* outside the circle: nothing; at the old centre's far edge the mound has not grown past the rule */
for(const [x,z] of [[0,G.C[1]+G.R+.2],[G.R+.2,G.C[1]],[-G.R-.2,G.C[1]],[0,G.C[1]-G.R-.2]])if(moundY(x,z)!==0)b(`surface ${moundY(x,z)} outside the circle at (${x}, ${z.toFixed(2)})`);
/* never higher than the crown plus the edge lift and lumps */
for(let x=-G.R;x<=G.R;x+=.1)for(let z=G.C[1]-G.R;z<=G.C[1]+G.R;z+=.1){const y=moundY(x,z);if(y>G.H+TOL||y<0){b(`(${x.toFixed(1)}, ${z.toFixed(2)}) at ${y}: outside 0..crown`);x=99;break}}
if(bad.length){console.error('mound_draw FAIL\n'+bad.join('\n'));process.exit(1)}
console.log('mound_draw ok');
