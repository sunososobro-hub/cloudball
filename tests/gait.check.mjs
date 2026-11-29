/* #941 part 4: running stride is a pure function of player key + build + height: same in -> same out, different men differ,
 * taller men and slim men take longer strides than short / heavy men, power men pump their arms more, every value stays in LIMITS. Plain Node. */
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/gait.js')).href);
const {CREATE}=await import(pathToFileURL(path.join(ROOT,'league/freeagents.js')).href);
const {gaitFor,strideLen,LIMITS,HT_MID}=M;
const j=o=>JSON.stringify(o),builds=Object.keys(CREATE.builds),ids=[];for(let i=1;i<=60;i++)ids.push(`team-p${i}`);
const sig=new Set();
for(const [i,id] of ids.entries()){const B=CREATE.builds[builds[i%builds.length]],ht=B.ht[0]+(i%5)/4*(B.ht[1]-B.ht[0]),g=gaitFor(id,B.body,ht);
  if(j(g)!==j(gaitFor(id,B.body,ht)))bad.push(`gaitFor(${id}) is not pure`);sig.add(j(g));
  for(const f of Object.keys(LIMITS)){if(!Number.isFinite(g[f]))bad.push(`${id}.${f} not finite`);else if(g[f]<LIMITS[f][0]||g[f]>LIMITS[f][1])bad.push(`${id}.${f} ${g[f]} out of LIMITS`)}}
if(sig.size!==ids.length)bad.push(`only ${sig.size} distinct gaits for ${ids.length} ids`);
if(j(gaitFor('x-p1'))===j(gaitFor('x-p2')))bad.push('two ids give identical gait parameters');
/* build and height carry the signature on average (the personal spread is small) */
const avg=(fn)=>{let s=0;for(const id of ids)s+=fn(id);return s/ids.length};
const B=CREATE.builds,lo=CREATE.htRange[0],hi=CREATE.htRange[1];
const sTall=avg(id=>strideLen(gaitFor(id,B.normal.body,hi))),sShort=avg(id=>strideLen(gaitFor(id,B.normal.body,lo)));
if(!(sTall>sShort*1.1))bad.push(`tall stride ${sTall.toFixed(2)} m not longer than short ${sShort.toFixed(2)} m`);
const sSlim=avg(id=>strideLen(gaitFor(id,B.slim.body,HT_MID))),sHeavy=avg(id=>strideLen(gaitFor(id,B.heavy.body,HT_MID)));
if(!(sSlim>sHeavy*1.1))bad.push(`slim stride ${sSlim.toFixed(2)} m not longer than heavy ${sHeavy.toFixed(2)} m`);
const aPow=avg(id=>gaitFor(id,B.power.body,HT_MID).arm),aNorm=avg(id=>gaitFor(id,B.normal.body,HT_MID).arm);
if(!(aPow>aNorm+.05))bad.push(`power arm ${aPow.toFixed(3)} not bigger than normal ${aNorm.toFixed(3)}`);
const lHeavy=avg(id=>gaitFor(id,B.heavy.body,HT_MID).lean),lPow=avg(id=>gaitFor(id,B.power.body,HT_MID).lean);
if(!(lPow>lHeavy))bad.push(`power lean ${lPow.toFixed(3)} not more than heavy ${lHeavy.toFixed(3)}`);
/* bad inputs fall back, never NaN */
for(const [b,h] of [[null,undefined],[{slim:'x'},'tall'],[{heavy:5},-1]]){const g=gaitFor('z',b,h);for(const f of Object.keys(LIMITS))if(!Number.isFinite(g[f]))bad.push(`gaitFor(z,${j(b)},${h}).${f} not finite`)}
if(M.playerKey({id:'a'})!=='a')bad.push('playerKey not re-exported');
/* part 7: the run lean rides on the torso pose: no build-up over frames, back to the pose exactly when he stops, a re-posed torso is the new base */
{const {leanTorso,runLean,RUN_FULL_SPEED}=M,g=gaitFor('team-p1',B.power.body,HT_MID),near=(a,b)=>Math.abs(a-b)<1e-12;
  if(runLean(g,0)!==0)bad.push('runLean at rest is not 0');
  if(!near(runLean(g,RUN_FULL_SPEED*2),g.lean)||!near(runLean(g,RUN_FULL_SPEED/2),g.lean/2))bad.push('runLean does not ramp to g.lean at RUN_FULL_SPEED');
  if(!Number.isFinite(runLean(null,5))||!Number.isFinite(runLean(g,NaN)))bad.push('runLean not finite on bad input');
  let x=.2,mem;for(let i=0;i<120;i++){const r=leanTorso(x,mem,runLean(g,8));x=r.x;mem=r.mem}
  if(!near(x,.2+g.lean))bad.push(`lean builds up over frames: ${x} vs ${.2+g.lean}`);
  const r0=leanTorso(x,mem,0);if(!near(r0.x,.2))bad.push(`stopping does not give the pose back: ${r0.x}`);
  const r1=leanTorso(-.5,mem,runLean(g,8));if(!near(r1.x,-.5+g.lean))bad.push(`a re-posed torso is not the new base: ${r1.x}`);
  if(j(leanTorso(.1,undefined,.05))!==j(leanTorso(.1,undefined,.05)))bad.push('leanTorso is not pure')}
if(bad.length){console.error('gait.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`gait.check ok (${sig.size} distinct of ${ids.length}; stride tall ${sTall.toFixed(2)} / short ${sShort.toFixed(2)} m, slim ${sSlim.toFixed(2)} / heavy ${sHeavy.toFixed(2)} m)`);
