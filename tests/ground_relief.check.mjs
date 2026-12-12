/* #1566: render/park_looks/ground_relief.js, plain Node. Checks the comb follows the field_tex.js stripe bands (parity and direction),
 * the sheen changes with the camera side (stripes swap ends from centre field), only fair outfield grass is combed, the dirt is kept
 * rougher than the grass, and game.js wires the module into the ground and the stand concrete. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {RELIEF,stripeBand,combDir,isStriped,sheenAt} from '../render/park_looks/ground_relief.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const ft=readFileSync(path.join(ROOT,'render/field_tex.js'),'utf8'),game=readFileSync(path.join(ROOT,'render/game.js'),'utf8');
/* field_tex.js paints band i (z from -150 in 6 m steps) light when i is even: our band parity must be the same */
const m=ft.match(/for\(let z=(-?\d+),i=0;z<\d+;z\+=(\d+),i\+\+\)\{g\.fillStyle=i%2\?'(#[0-9a-f]+)':'(#[0-9a-f]+)'/);
if(!m)bad.push('field_tex.js stripe loop not found');
else{const z0=+m[1],step=+m[2],lum=h=>[1,3,5].reduce((s,i,k)=>s+parseInt(h.slice(i,i+2),16)*[.2126,.7152,.0722][k],0);
  if(!(lum(m[4])>lum(m[3])))bad.push('field_tex.js even band is not the lighter paint');
  for(let i=0;i<26;i++){const z=z0+i*step+step/2;if(stripeBand(z)!==i%2)bad.push(`band at z ${z}: parity ${stripeBand(z)}, field_tex.js ${i%2}`)}}
/* even bands lean away from home (-z), odd toward it: neighbours always opposite */
for(let z=-100;z<-40;z+=3){const a=combDir(z),b=combDir(z+6);if(a[1]+b[1]!==0)bad.push(`bands at z ${z} and ${z+6} lean the same way`)}
/* only fair outfield grass: not foul, not the infield diamond, not past the track */
if(!isStriped(0,-70))bad.push('centre field grass not combed');
if(isStriped(40,-20))bad.push('foul grass combed');
if(isStriped(0,-19.4))bad.push('infield diamond combed');
if(isStriped(0,-108))bad.push('warning track combed');
/* view dependence: from behind home (eye at +z, looking toward -z) an even band (leans -z) is lighter than an odd one; from centre field the reverse */
const zE=-75,zO=-69;if(stripeBand(zE)!==0||stripeBand(zO)!==1)bad.push('test bands picked wrong');
const home=[0,12,18],cf=[1.6,16,-112];
const dHome=sheenAt(0,zE,home)-sheenAt(0,zO,home),dCf=sheenAt(0,zE,cf)-sheenAt(0,zO,cf);
if(!(dHome>.05))bad.push(`from home the even band is not lighter (diff ${dHome.toFixed(3)})`);
if(!(dCf<-.05))bad.push(`from centre field the stripes do not swap (diff ${dCf.toFixed(3)})`);
if(sheenAt(40,-20,home)!==1)bad.push('sheen on foul grass');
/* dirt is rougher than grass at every input */
if(!(RELIEF.DIRT_ROUGH[0]>RELIEF.GRASS_ROUGH[1]))bad.push(`dirt roughness floor ${RELIEF.DIRT_ROUGH[0]} not above grass ceiling ${RELIEF.GRASS_ROUGH[1]}`);
/* game.js: loads the module with pbr.js, applies it in the ground build and on the stand concrete, has the off switch and warmUp waits */
for(const [re,msg] of [[/'park_looks\/ground_relief\.js','pbr\.js'\]/,'game.js does not import ground_relief.js with pbr.js'],[/reliefMaps\('dirt'\)/,'no pbr.js dirt relief'],
  [/reliefMaps\('cast'\)/,'no pbr.js cast relief on the stands'],[/GREL\.M\.groundRelief\(/,'ground build does not apply groundRelief'],[/standMat\.normalNode=S\.normal/,'stand concrete has no relief normal'],
  [/OFF\.has\('relief'\)/,'no ?off=relief switch'],[/groundVaryReady,groundReliefReady/,'warmUp does not wait for the relief']])if(!re.test(game))bad.push(msg);
/* rule 11 spirit: no randomness or clock in the module */
const src=readFileSync(path.join(ROOT,'render/park_looks/ground_relief.js'),'utf8');if(/Math\.random|Date\.now|new Date/.test(src))bad.push('ground_relief.js uses Math.random or Date');
if(bad.length){console.error('ground_relief.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`ground_relief.check ok (stripes swap ${dHome.toFixed(3)} -> ${dCf.toFixed(3)}, dirt rough >= ${RELIEF.DIRT_ROUGH[0]})`);
