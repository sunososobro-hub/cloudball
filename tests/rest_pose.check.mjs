/* #1421 part 2: render/rest.js standing poses. Runs restPose on a stand-in rig (plain objects with rotation.set / scale.y) and checks:
 * 'stand' puts the weight on one straight leg (sole on the ground), bends the other knee with its heel only a little up, drops the free hip
 * and tilts the trunk back the other way; the side follows opts.side / opts.key (both legs used over a row of keys); k 0 = the plain rest pose;
 * 'ready' is symmetric, knees bent, both soles on the ground, trunk forward, arms forward. Plain Node. */
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/rest.js')).href);
const {restPose,restValues,soleLift,LEG_LEN,HEEL_MAX}=M;
const P=readFileSync(path.join(ROOT,'render/players.js'),'utf8').match(/LEG_LEN:\s*([\d.]+)/);
if(!P||+P[1]!==LEG_LEN)bad.push(`rest.js LEG_LEN ${LEG_LEN} differs from players.js DIMS.LEG_LEN ${P&&P[1]}`);
const J=()=>({rot:[0,0,0],rotation:{set(x,y,z){this.o.rot=[x,y,z]}},scale:{y:1}});
const rig=()=>{const r={};for(const n of['up','hips','hg','l0','l1','a0','a1']){const j=J();j.rotation.o=j;r[n]=j}return r};
const near=(a,b,e=1e-9)=>Math.abs(a-b)<=e;
for(const side of[0,1]){
  const r=rig(),drop=restPose(r,'stand',{side}),w=side?r.l1:r.l0,fr=side?r.l0:r.l1,sf=side?-1:1,lift=soleLift('stand',{side});
  if(w.scale.y!==1)bad.push(`stand side ${side}: weight leg is not straight (scale ${w.scale.y})`);
  if(!(fr.scale.y<1&&fr.scale.y>.9))bad.push(`stand side ${side}: free knee not bent a little (scale ${fr.scale.y})`);
  if(!near(lift[side],0))bad.push(`stand side ${side}: weight sole ${lift[side]} m off the ground`);
  if(!(lift[1-side]>0&&lift[1-side]<=HEEL_MAX))bad.push(`stand side ${side}: free sole lift ${lift[1-side]} m outside 0..${HEEL_MAX}`);
  if(!(drop>0&&drop<.01))bad.push(`stand side ${side}: drop ${drop} m`);
  if(!(Math.sign(r.hips.rot[2])===-sf))bad.push(`stand side ${side}: hip does not drop on the free side`);
  if(!(Math.sign(r.up.rot[2])===sf))bad.push(`stand side ${side}: trunk does not counter-tilt`);
  if(!(Math.sign(fr.rot[2])===sf))bad.push(`stand side ${side}: free leg not angled out`);
  if(!(Math.sign(w.rot[2])===sf))bad.push(`stand side ${side}: weight leg not angled in under the body`);
  if(!(fr.rot[0]<0))bad.push(`stand side ${side}: free foot not ahead`);
}
const sides=new Set();for(let i=0;i<40;i++)sides.add(restValues('stand',{key:'team-p'+i}).side);
if(sides.size!==2)bad.push('40 player keys all stand on the same leg');
if(JSON.stringify(restValues('stand',{key:'a'}))!==JSON.stringify(restValues('stand',{key:'a'})))bad.push('restValues not pure');
const z=restValues('stand',{side:1,k:0});
if(!(z.drop===0&&z.hips===0&&z.legs.every(L=>L.fw===0&&L.s===1&&L.sp===0)))bad.push('k 0 is not the plain rest pose');
{const r=rig(),drop=restPose(r,'ready'),lift=soleLift('ready');
  if(!(r.l0.scale.y===r.l1.scale.y&&r.l0.scale.y<.95))bad.push('ready: knees not bent alike');
  if(!near(r.l0.rot[2],-r.l1.rot[2])||!(r.l1.rot[2]>0))bad.push('ready: feet not wide and symmetric');
  if(!lift.every(v=>near(v,0)))bad.push(`ready: soles off the ground ${lift}`);
  if(!(r.up.rot[0]>.2))bad.push('ready: trunk not leaned forward');
  if(!(r.a0.rot[0]<0&&r.a1.rot[0]<0))bad.push('ready: arms not forward');
  if(!(drop>.05&&drop<.2))bad.push(`ready: drop ${drop} m`)}
const v=readFileSync(path.join(ROOT,'render/players_test.html'),'utf8');
if(!/import \{ restPose \} from '\.\/rest\.js'/.test(v)||!/restPose\(f\.rig, mode/.test(v))bad.push('players_test.html does not use restPose');
if(bad.length){console.error('rest_pose.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`rest_pose.check ok (free heel ${(soleLift('stand',{side:1})[0]*100).toFixed(1)} cm, ready drop ${(restValues('ready').drop*100).toFixed(1)} cm)`);
