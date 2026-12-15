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

/* A standing standard-figure skeleton (players.js bone names, metres). */
const g=new THREE.Group(); g.position.set(0,0,-18.4);
const at={pelvis:[0,.95,0],spine:[0,1.1,0],chest:[0,1.35,0],neck:[0,1.5,0],head:[0,1.65,0],
  shL:[-.2,1.45,0],elL:[-.45,1.2,0],handL:[-.55,.95,0],shR:[.2,1.45,0],elR:[.45,1.2,0],handR:[.55,.95,0],
  thL:[-.1,.9,0],knL:[-.12,.5,0],ftL:[-.12,.08,0],toeL:[-.12,.03,.15],
  thR:[.1,.9,0],knR:[.12,.5,0],ftR:[.12,.08,0],toeR:[.12,.03,.15]};
const fig={g,bones:Object.entries(at).map(([name,pos])=>{
  const b=new THREE.Object3D(); b.name=name; b.position.set(...pos); g.add(b); return b; })};
d.place(0,-18.4);
const gripIdle=d.blend(fig,null,0);
assert.equal(d.root.visible,true); /* no swap: model stays on between pitches */
const handR=d.root.getObjectByName('HandR').getWorldPosition(new THREE.Vector3());
assert(Math.hypot(handR.x-.55,handR.y-.95,handR.z+18.4)<.4,`retarget hand ${handR.toArray()}`);
const hips=d.root.getObjectByName('Hips').getWorldPosition(new THREE.Vector3());
assert(Math.abs(hips.y-.95)<.15 && Math.abs(hips.z+18.4)<.3,`retarget hips ${hips.toArray()}`);
/* Blend weight 1 at release is the pure clip: grip does not drift. */
const gripClip=d.blend(fig,d.clipTime(RELEASE,RELEASE),1);
assert(Math.hypot(...gripClip.map((v,j)=>v-origin[j]))<1e-5);
/* Mid-blend stays visible and finite (clip tail fading into retarget). */
const gripMid=d.blend(fig,d.clipDuration-.25,.5);
assert.equal(d.root.visible,true);
assert(gripMid.every(Number.isFinite));
console.log('Owls 56 delivery OK',origin);
