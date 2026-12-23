/* #1421 part 20: three r186 keys a program by a material's plain values (node properties count as '{}'), so kit.pants (a clone of
 * kit.jersey) shared the jersey's program on the body mesh and never drew its knee rings. render/folds_tsl.js applyFolds must give each
 * fold kind its own program key, keep the material's own key in it, and leave a material alone on a second call.
 * Plain Node, no three.js: the 'three/webgpu' import is replaced by a stub that answers every property and call (as tests/players_load). */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();
let src=readFileSync(path.join(ROOT,'render/folds_tsl.js'),'utf8');const n0=src.length;
src=src.replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;')
  .replace(/from '\.\/folds\.js'/,`from '${pathToFileURL(path.join(ROOT,'render/folds.js')).href}'`)
  .replace(/from '\.\/cloth_folds\.js'/,`from '${pathToFileURL(path.join(ROOT,'render/cloth_folds.js')).href}'`)
  .replace(/from '\.\/kit_ao\.js'/,`from '${pathToFileURL(path.join(ROOT,'render/kit_ao.js')).href}'`);   /* #1678 */
if(src.length===n0||!src.includes('__THREE_STUB'))bad.push('could not stub the three import of render/folds_tsl.js (import line changed?)');
const dir=mkdtempSync(path.join(tmpdir(),'foldkey-')),file=path.join(dir,'folds_tsl_stub.mjs');let M=null;
try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}
catch(e){bad.push(`render/folds_tsl.js throws at load: ${e&&e.name}: ${e&&e.message}`)}
finally{rmSync(dir,{recursive:true,force:true})}
if(M){
  /* A material like three's: the program key comes from a prototype method; clone() copies own values, as kit.pants = kit.jersey.clone() */
  class Mat{constructor(){this.roughness=1;this.normalNode=null;this.needsUpdate=false}customProgramCacheKey(){return 'base-'+this.roughness}clone(){return Object.assign(new Mat(),this)}}
  const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64'),hl=raw.readUInt32LE(4);
  const J=JSON.parse(raw.toString('utf8',8,8+hl)).joints;   /* the shipped pack's joints, as players.js passes them */
  const jersey=new Mat(),pants=jersey.clone();
  if(jersey.customProgramCacheKey()!==pants.customProgramCacheKey())bad.push('test setup: the clone should start with the same key');
  if(!M.applyFolds(jersey,'jersey',J))bad.push('applyFolds(jersey) did not apply');
  if(!M.applyFolds(pants,'pants',J))bad.push('applyFolds(pants) did not apply');
  const kj=jersey.customProgramCacheKey(),kp=pants.customProgramCacheKey();
  if(kj===kp)bad.push(`jersey and pants share one program key (${kj}): the pants draw with the jersey's folds`);
  if(!kj.startsWith('base-1')||!kp.startsWith('base-1'))bad.push(`the material's own key is lost (${kj} / ${kp})`);
  if(!jersey.normalNode||!pants.normalNode||!pants.needsUpdate)bad.push('normalNode / needsUpdate not set');
  if(M.applyFolds(pants,'pants',J)||pants.customProgramCacheKey()!==kp)bad.push('a second applyFolds changed the material');
  const late=pants.clone();   /* a clone of a folded material keeps its kind's key until it is folded itself */
  if(late.customProgramCacheKey()!==kp)bad.push('a clone of the folded pants lost the pants key');
  if(typeof M.foldCacheKey!=='function'||M.foldCacheKey('a','pants')===M.foldCacheKey('a','jersey'))bad.push('foldCacheKey ignores the kind');
  /* #1678 part 1: the baked occlusion joins the key too (a material with aoNode must not share a program with one without), once, and leaves a foreign aoNode alone */
  const plain=new Mat(),ao=new Mat(),own=new Mat();own.aoNode={mine:1};
  if(!M.applyKitAO(ao)||!ao.aoNode||!ao.needsUpdate)bad.push('applyKitAO did not set aoNode / needsUpdate');
  if(ao.customProgramCacheKey()===plain.customProgramCacheKey()||!ao.customProgramCacheKey().startsWith('base-1'))bad.push(`occluded material key ${ao.customProgramCacheKey()} must extend the plain key`);
  const k1=ao.customProgramCacheKey();if(M.applyKitAO(ao)||ao.customProgramCacheKey()!==k1)bad.push('a second applyKitAO changed the material');
  if(M.applyKitAO(own)||own.aoNode.mine!==1||own.customProgramCacheKey()!==plain.customProgramCacheKey())bad.push('applyKitAO must leave a material with its own aoNode alone');
  /* #1678 part 11: the baked map takes the place of the bands and the vertex occlusion, once, with its own key; nothing stacks on it afterwards */
  const bk=new Mat(),map={};if(!M.applyKitBake(bk,map)||!bk.normalNode||!bk.aoNode||!bk.needsUpdate)bad.push('applyKitBake did not set normalNode / aoNode / needsUpdate');
  const kb=bk.customProgramCacheKey(),nb=bk.normalNode;if(kb===plain.customProgramCacheKey()||!kb.startsWith('base-1'))bad.push(`baked material key ${kb} must extend the plain key`);
  const b2=new Mat();M.applyKitBake(b2,map,'trim+sock');if(b2.customProgramCacheKey()===kb)bad.push('the baked jersey+pants and trim+sock draws share one program key: one of them picks its colour by the wrong slot channel');
  if(M.applyKitBake(bk,map)||M.applyFolds(bk,'jersey',J)||M.applyKitAO(bk)||bk.normalNode!==nb||bk.customProgramCacheKey()!==kb)bad.push('something stacked on the baked map');
  if(M.applyKitBake(jersey,map)||M.applyKitBake(new Mat(),null))bad.push('applyKitBake must leave a folded material and a missing map alone');
  const kj2=jersey.customProgramCacheKey();if(!M.applyKitAO(jersey)||jersey.customProgramCacheKey()===kj2||!jersey.customProgramCacheKey().includes('|folds:jersey'))bad.push('folds + occlusion on one material must keep both key parts');
}
if(bad.length){console.error('FAIL folds_cachekey:\n - '+bad.join('\n - '));process.exit(1)}
console.log('folds_cachekey ok: jersey and pants compile their own fold programs');
