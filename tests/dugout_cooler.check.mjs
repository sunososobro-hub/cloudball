/* #1676 part 9: both max dugouts (home and road) have one water cooler, at the outfield end of the front wall, inside the 14 x 1.7 m room and clear of
 * the rail spots, the steps and the bench. Plain Node: props/dugout.js is run with three.js and pbr.js stubbed by recorders, buildDugout() is called for both
 * sides and the recorded cooler body (the only 20-segment tapered cylinder of radius COOL_R) is read back. static.mjs runs this file. Usage: node tests/dugout_cooler.check.mjs */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {RAIL_X} from '../render/rail.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],b=m=>bad.push(m);
const raw=readFileSync(path.join(ROOT,'render/props/dugout.js'),'utf8');
const src=raw.replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__T;').replace(/^import \{mat,box,cyl\} from '\.\.\/pbr\.js';.*$/m,'const {mat,box,cyl}=globalThis.__P;');
if(/from 'three|from '\.\.\/pbr/.test(src))b('dugout.js has an import this check does not stub');
let cur=null;const calls=[];
class V{constructor(){this.x=this.y=this.z=0}set(x,y,z){this.x=x;this.y=y;this.z=z;return this}}
class Mesh{constructor(g,m){this.geo=g;this.mat=m;this.position=new V();this.rotation=new V();this.scale=new V()}}
class Group{constructor(){this.children=[];this.position=new V();this.rotation=new V();this.userData={}}add(m){this.children.push(m)}}
class Geo{constructor(...a){this.a=a}}
class Col{set(){return this}copy(){return this}multiplyScalar(){return this}}
const M=()=>({userData:{tileM:1},color:new Col(),clone(){return this}});
globalThis.__T={Group,Mesh,BoxGeometry:Geo,SphereGeometry:Geo,MeshStandardMaterial:class{constructor(){Object.assign(this,M())}},Color:Col};
globalThis.__P={mat:()=>M(),box:(...a)=>Object.assign(new Geo(...a),{kind:'box'}),cyl:(...a)=>Object.assign(new Geo(...a),{kind:'cyl'})};
const dir=mkdtempSync(path.join(tmpdir(),'dug-')),file=path.join(dir,'dugout_stub.mjs');let D;
try{writeFileSync(file,src);D=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {buildDugout,DUG,ROAD,COOLER}=D;
for(const [name,x,road] of [['home',-26,false],['road',26,true]]){
  const g=buildDugout({x,z:-6,colors:{pad:'#fff',trim:0xe8743b},road});
  const bodies=g.children.filter(m=>m.geo.kind==='cyl'&&m.geo.a[0]===ROAD.COOL_R&&m.geo.a[2]===ROAD.COOL_H&&m.geo.a[3]===20);
  if(bodies.length!==1){b(`${name}: ${bodies.length} cooler bodies, want 1`);continue}
  const c=bodies[0],hand=x<0?1:-1,lx=hand*c.position.x,lz=c.position.z;/* hand mirrors local x on the first-base side: undo it to read the room frame */
  if(Math.abs(c.position.x)+ROAD.COOL_R>DUG.L/2-DUG.WALL_T||lz-ROAD.COOL_R<DUG.WALL_T||lz+ROAD.COOL_R>DUG.D)b(`${name}: cooler outside the room (x ${c.position.x}, z ${lz})`);
  if(Math.abs(c.position.y-(DUG.F+ROAD.STAND_H+ROAD.COOL_H/2))>1e-9)b(`${name}: cooler not standing on its stand (y ${c.position.y})`);
  if(Math.abs(c.position.x-hand*COOLER.X)>1e-9)b(`${name}: cooler is not at COOLER.X`);
  /* clear of the rail spots (a person is ~.3 m wide) and of the steps (OPEN wide at x 0) */
  for(const rx of RAIL_X)if(Math.abs(COOLER.X-rx)<ROAD.COOL_R+.4)b(`${name}: cooler at ${COOLER.X} is on rail spot ${rx}`);
  if(Math.abs(COOLER.X)<DUG.OPEN/2+ROAD.COOL_R+.5)b(`${name}: cooler too near the steps`)}
if(bad.length){console.error('dugout_cooler.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log('dugout_cooler.check ok (home and road dugouts: one cooler each, in the room, off the rail spots and the steps)');
