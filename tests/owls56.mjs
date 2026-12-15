// Optional integration check: Node 22+, three@0.186.1. No WebGPU context needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canPitch, delivery } from '../render/owls56.js';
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
console.log('Owls 56 delivery OK',origin);
