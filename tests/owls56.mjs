// Optional integration check: Node 22+, three@0.186.1. No WebGPU context needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canPitch, isActive, delivery } from '../render/owls56.js';
import { pitchU, pitchRelease } from '../render/pitchtime.js';
import { simGame, ROSTERS, RELEASE, ARRIVE } from '../engine/index.js';

globalThis.self=globalThis;
globalThis.createImageBitmap=async () => ({width:512,height:512,close(){}});
const bytes=fs.readFileSync(new URL('../assets/Owls56-Pitch.glb',import.meta.url));
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
const d=delivery(THREE,gltf);
const game=simGame(56,{}, {teams:[0,1],starters:[0,0]});
const event=game.ev.find(e=>e.k==='P');
const player=ROSTERS[game.teams[event.pit[0]]].pit[event.pit[1]];
assert.equal(player.id,'owls-p1');
assert(canPitch(event,player));
for(const override of [{po:true},{bk:true},{r:'ibb'},{k:'CHG'}])assert(!canPitch({...event,...override},player));
assert(!canPitch(event,ROSTERS[1].pit[1]));
assert(!canPitch(event,ROSTERS[2].bat[0]));
const origin=d.place(0,-18.4);
assert(origin[2]>-18 && origin[2]<-16);
assert(origin[1]>1.3 && origin[1]<2.2);
const before=d.pose(.51,RELEASE,false);
for(const speed of [110,130,160]){
  const pr=pitchRelease(Math.hypot(...origin),speed,RELEASE,ARRIVE);
  const grip=d.pose(pitchU(pr,pr,RELEASE),RELEASE,false);
  assert(Math.hypot(...grip.map((v,j)=>v-origin[j]))<1e-5);
}
let count=0;
d.root.traverseVisible(o=>{if(o.isMesh){count++;assert(!['Horsehide','Ball thread'].includes(o.material.name))}});
assert.equal(count,22);
assert.equal(d.pose(ARRIVE,RELEASE,true),null);
assert.equal(d.root.visible,false);
assert.equal(d.pose(3,RELEASE,false),null);
assert.deepEqual(d.pose(.51,RELEASE,false),before);

/* Full-time retarget: Yang is active outside the delivery too, but not in
 * the finale mob or the inning break; other pitchers never get his model. */
assert(isActive(event,player));
assert(isActive({...event,k:'CHG'},player));
assert(isActive({...event,po:true},player)); /* pickoff: retarget, not clip */
assert(!isActive({...event,k:'END'},player));
assert(!isActive({...event,k:'BRK'},player));
assert(!isActive(event,ROSTERS[1].pit[1]));

/* A standing standard-figure skeleton (players.js bone names, metres): a right-hander as the game draws him, facing +z (home), so
 * his throwing-side joints (R) are on his right, world -x (players.js mirrors x for throws 'R'). */
const g=new THREE.Group(); g.position.set(0,0,-18.4);
const stand={pelvis:[0,.95,0],spine:[0,1.1,0],chest:[0,1.35,0],neck:[0,1.5,0],head:[0,1.65,0],
  shL:[.2,1.45,0],elL:[.3,1.2,-.05],handL:[.36,.97,.05],shR:[-.2,1.45,0],elR:[-.3,1.2,-.05],handR:[-.36,.97,.05],
  thL:[.1,.9,0],knL:[.11,.48,.03],ftL:[.12,.08,0],toeL:[.12,.03,.15],
  thR:[-.1,.9,0],knR:[-.11,.48,.03],ftR:[-.12,.08,0],toeR:[-.12,.03,.15]};
const fig={g,bones:Object.keys(stand).map(name=>{const b=new THREE.Object3D(); b.name=name; g.add(b); return b; })};
const setFig=(at,yaw=0)=>{for(const b of fig.bones)b.position.set(...at[b.name]);g.rotation.y=yaw};
const W=n=>d.root.getObjectByName(n).getWorldPosition(new THREE.Vector3());
const F=n=>fig.bones.find(b=>b.name===n).getWorldPosition(new THREE.Vector3());
const near=(a,b,tol,msg)=>assert(a.distanceTo(b)<tol,`${msg}: ${a.toArray().map(v=>v.toFixed(3))} vs ${b.toArray().map(v=>v.toFixed(3))}`);
const bend=(a,b,c)=>180-W(a).sub(W(b)).angleTo(W(c).sub(W(b)))*180/Math.PI;   /* 0 = straight */
/* #1834: the retargeted man is a whole body in the old figure's pose, not bones pointing the right way with the rest pose's twist */
function wholeBody(label,fwd){
  const up=new THREE.Vector3(0,1,0),right=W('UpperArmR').sub(W('UpperArmL')).normalize();
  const chestFwd=up.clone().cross(right);                                  /* forward = up x (left -> right) */
  assert(chestFwd.dot(fwd)>.9,`${label}: chest faces ${chestFwd.toArray().map(v=>v.toFixed(2))}, want ${fwd.toArray()}`);
  const hipFwd=up.clone().cross(W('ThighR').sub(W('ThighL')).normalize());
  assert(hipFwd.dot(fwd)>.9,`${label}: hips face ${hipFwd.toArray().map(v=>v.toFixed(2))}`);
  near(W('HandR'),F('handR'),.02,`${label}: throwing hand on the old figure's`); near(W('HandL'),F('handL'),.02,`${label}: glove hand on the old figure's`);
  for(const s of ['L','R']){
    const a=W('Foot'+s),f=F('ft'+s);
    assert(Math.hypot(a.x-f.x,a.z-f.z)<.02&&a.y-f.y>0&&a.y-f.y<.08,`${label}: foot ${s} ${a.toArray().map(v=>v.toFixed(3))} not over the old ankle ${f.toArray().map(v=>v.toFixed(3))}`);
    assert(W('UpperArm'+s).y<W('Neck').y+.02,`${label}: shoulder ${s} sits above the neck base (shrugged over the head)`);
    assert(bend('Thigh'+s,'Shin'+s,'Foot'+s)<35,`${label}: knee ${s} bent ${bend('Thigh'+s,'Shin'+s,'Foot'+s).toFixed(0)} deg while standing`);
  }
  const head=W('Head');assert(head.y>W('Neck').y&&head.y>1.55&&head.y<1.85,`${label}: head joint at ${head.y.toFixed(2)} m`);
  near(d.root.getObjectByName('Ball').getWorldPosition(new THREE.Vector3()),W('HandR'),.2,`${label}: ball socket rides the throwing hand`);
}
d.place(0,-18.4);
setFig(stand);
const gripIdle=d.blend(fig,null,0);
assert.equal(d.root.visible,true); /* no swap: model stays on between pitches */
assert(gripIdle.every(Number.isFinite));
wholeBody('standing, facing home',new THREE.Vector3(0,0,1));
const hips=W('Hips');
assert(Math.abs(hips.y-1.0)<.12 && Math.abs(hips.z+18.4)<.05 && Math.abs(hips.x)<.05,`retarget hips ${hips.toArray()}`);
/* turned to first base (a pickoff look): the whole body turns with the old figure, twice the same answer */
setFig(stand,Math.PI/2); d.blend(fig,null,0);
wholeBody('standing, facing +x',new THREE.Vector3(1,0,0));
const again=W('HandL'); d.blend(fig,null,0); near(W('HandL'),again,1e-9,'retarget is stateless');
/* crouched to field a ball: pelvis down, knees out in front, hands low; hands and feet still on the old figure's */
const crouch={...stand,pelvis:[0,.62,-.1],spine:[0,.75,-.05],chest:[0,.95,.1],neck:[0,1.08,.2],head:[0,1.2,.28],
  shL:[.2,1.02,.16],shR:[-.2,1.02,.16],elL:[.24,.8,.33],elR:[-.24,.8,.33],handL:[.2,.55,.45],handR:[-.2,.55,.45],
  thL:[.1,.6,-.1],thR:[-.1,.6,-.1],knL:[.2,.42,.28],knR:[-.2,.42,.28]};
setFig(crouch); d.blend(fig,null,0);
near(W('HandR'),F('handR'),.06,'crouch: throwing hand'); near(W('HandL'),F('handL'),.06,'crouch: glove hand');   /* at full reach his straight arm may stop a few cm short */
for(const s of ['L','R']){const a=W('Foot'+s),f=F('ft'+s);assert(Math.hypot(a.x-f.x,a.z-f.z)<.02,`crouch: foot ${s} slid`);
  assert(W('Shin'+s).z>W('Thigh'+s).z+.1,`crouch: knee ${s} does not point forward`);assert(bend('Thigh'+s,'Shin'+s,'Foot'+s)>50,`crouch: knee ${s} not bent`)}
assert(W('Hips').y<.8,'crouch: pelvis stays up');
setFig(stand);
/* Blend weight 1 at release is the pure clip: grip does not drift. */
const gripClip=d.blend(fig,d.clipTime(RELEASE,RELEASE),1);
assert(Math.hypot(...gripClip.map((v,j)=>v-origin[j]))<1e-5);
/* Mid-blend stays visible and finite (clip tail fading into retarget). */
const gripMid=d.blend(fig,d.clipDuration-.25,.5);
assert.equal(d.root.visible,true);
assert(gripMid.every(Number.isFinite));
console.log('Owls 56 delivery OK',origin);
