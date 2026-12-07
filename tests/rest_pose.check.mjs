/* #1421 part 2: render/rest.js standing poses. Runs restPose on a stand-in rig (plain objects with rotation.set / scale.y) and checks:
 * 'stand' puts the weight on one straight leg (sole on the ground), bends the other knee with its heel only a little up, drops the free hip
 * and tilts the trunk back the other way; the side follows opts.side / opts.key (both legs used over a row of keys); k 0 = the plain rest pose;
 * 'ready' is symmetric, knees bent, both soles on the ground, trunk forward, arms forward. Plain Node. */
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/rest.js')).href);
const {restPose,restValues,soleLift,LEG_LEN,HEEL_MAX,readyWeight,mixValues,mixPose,FIELD_READY,legReach}=M;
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
/* #1421 part 3: fielders in the game. readyWeight timing with the engine's pitch times, mixValues / mixPose blend */
{const E=await import(pathToFileURL(path.join(ROOT,'engine/constants.js')).href),o={release:E.RELEASE,arrive:E.ARRIVE,react:E.FIELD_REACT};
  const W=(u,b)=>readyWeight(u,{...o,breakAt:b});
  if(W(0,null)!==0||W(o.release-FIELD_READY.lead-.01,null)!==0)bad.push('ready: weight before the delivery');
  if(!near(W(o.release-FIELD_READY.lead+FIELD_READY.inDur,null),1))bad.push('ready: not full after the release');
  if(!near(W(o.arrive,null),1)||!near(W(o.arrive+FIELD_READY.hold,null),1))bad.push('ready: not held while the ball arrives');
  if(W(o.arrive+FIELD_READY.hold+FIELD_READY.outDur,null)!==0)bad.push('ready: does not ease back to stand after a take');
  if(!near(W(o.arrive-.01,o.arrive),1))bad.push('ready: contact frame not ready at the pitch');
  if(W(o.arrive+o.react,o.arrive)!==0)bad.push('ready: still on when the fielders break (contact)');
  if(W(o.release+o.react,o.release)!==0)bad.push('ready: still on when a steal cover breaks');
  let prev=0,jump=0;for(let u=0;u<6;u+=1/120){const w=W(u,null);jump=Math.max(jump,Math.abs(w-prev));prev=w}
  if(jump>.05)bad.push(`ready: weight jumps ${jump.toFixed(3)} in one 120 Hz frame`);
  const a=mixValues(1,0,{side:1}),b=restValues('stand',{side:1});
  if(JSON.stringify(a.legs)!==JSON.stringify(b.legs)||!near(a.drop,b.drop)||a.hips!==b.hips)bad.push('mix 0 is not the stand pose');
  const c=mixValues(1,1,{side:0}),d=restValues('ready');
  if(!c.legs.every((L,i)=>near(L.fw,d.legs[i].fw)&&near(L.sp,d.legs[i].sp)&&near(L.s,d.legs[i].s))||!near(c.drop,d.drop)||!near(c.up[0],d.up[0]))bad.push('mix 1 is not the ready pose');
  for(const r of[.25,.5,.75]){const m=mixValues(1,r,{key:'x7'}),lift=m.legs.map(L=>LEG_LEN-legReach(L.fw,L.sp,L.s)-m.drop);
    if(!(near(Math.min(...lift),0)&&lift.every(v=>v>=-1e-9)))bad.push(`mix ${r}: no sole on the ground / one below it ${lift}`)}
  const r=rig();r.a1.rotation.set(.5,.1,.2);mixPose(r,1,.5,{side:1,keepA1:true});if(r.a1.rot.join()!=='0.5,0.1,0.2')bad.push('mixPose keepA1 moved the throwing arm');
  mixPose(r,1,.5,{side:1});if(r.a1.rot.join()==='0.5,0.1,0.2')bad.push('mixPose did not pose the throwing arm')}
/* part 5: staff and rail stand (blendStand / stillWeight / easeToward) on a rig with readable x / y / z */
{const {blendStand,stillWeight,easeToward,STAFF_REST}=M;
  const E=()=>{const o={x:0,y:0,z:0,set(x,y,z){o.x=x;o.y=y;o.z=z}};return{rotation:o,scale:{y:1}}};
  const er=()=>{const r={};for(const n of['up','hips','hg','l0','l1','a0','a1'])r[n]=E();return r};
  const vals=r=>[r.l0,r.l1].map(l=>[l.rotation.x,l.rotation.z,l.scale.y]).concat([[r.hips.rotation.z,r.up.rotation.z,r.hg.rotation.z]]);
  const a=er(),da=blendStand(a,1,{side:1}),b=rig(),db=restPose(b,'stand',{side:1});
  if(!near(da,db)||!near(a.l1.rotation.z,b.l1.rot[2])||!near(a.l0.rotation.x,b.l0.rot[0])||!near(a.l0.scale.y,b.l0.scale.y)||!near(a.hips.rotation.z,b.hips.rot[2])||!near(a.a0.rotation.z,b.a0.rot[2]))bad.push('blendStand 1 on a plain rig is not the stand pose');
  const z0=er(),d0=blendStand(z0,0,{side:1});if(d0!==0||JSON.stringify(vals(z0))!==JSON.stringify(vals(er())))bad.push('blendStand 0 changed the rig');
  const h=er();h.a1.rotation.set(-1.2,.3,.4);h.up.rotation.set(.15,0,0);blendStand(h,1,{side:0,keepArms:true});
  if(h.a1.rotation.x!==-1.2||h.a1.rotation.z!==.4)bad.push('blendStand keepArms moved a held arm');
  if(h.up.rotation.x!==.15)bad.push('blendStand changed the trunk lean (gait)');
  const m=er();m.l0.rotation.set(.6,0,0);m.l1.rotation.set(-.6,0,0);const dm=blendStand(m,.5,{side:1});
  if(!(near(m.l0.rotation.x,(.6+b.l0.rot[0])/2)&&near(dm,db/2)))bad.push('blendStand .5 is not halfway from the walking legs');
  if(stillWeight(0)!==1||stillWeight(STAFF_REST.full)!==1||stillWeight(STAFF_REST.still)!==0||stillWeight(4)!==0)bad.push('stillWeight ends');
  for(let s=0;s<1;s+=.01)if(stillWeight(s+.01)>stillWeight(s)+1e-12)bad.push('stillWeight rises with speed');
  let w=1,maxStep=0;for(let i=0;i<120;i++){const n=easeToward(w,0,1/120);maxStep=Math.max(maxStep,w-n);if(n<0||n>w)bad.push('easeToward overshoots');w=n}
  if(maxStep>.05)bad.push(`staff stand weight jumps ${maxStep.toFixed(3)} in one 120 Hz frame`);
  if(!(w<.05))bad.push(`staff stand weight still ${w.toFixed(3)} 1 s after a walk starts`)}
const G=readFileSync(path.join(ROOT,'render/game.js'),'utf8');
if(!/staffStand\(f,sp,dt\)/.test(G)||!/REST\.blendStand\(f\.rig,1,/.test(G))bad.push('game.js does not stand the staff / rail (blendStand)');
const v=readFileSync(path.join(ROOT,'render/players_test.html'),'utf8');
if(!/import \{ restPose \} from '\.\/rest\.js'/.test(v)||!/restPose\(f\.rig, mode/.test(v))bad.push('players_test.html does not use restPose');
if(bad.length){console.error('rest_pose.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`rest_pose.check ok (free heel ${(soleLift('stand',{side:1})[0]*100).toFixed(1)} cm, ready drop ${(restValues('ready').drop*100).toFixed(1)} cm)`);
