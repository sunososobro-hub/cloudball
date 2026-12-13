/* #1678 part 1: assets/kit_ao.b64.txt (the uniform's baked occlusion, assets/tools/kit_ao.py) must decode for the shipped pack's vertex
 * count, sit only on the kit (jersey / pants vertices), leave open cloth open (chest, thigh front) and close the places a baseball uniform
 * really shades (between the legs at the crotch seam). Runs render/kit_ao.js on the shipped files. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {decodeKitAO,kitAmbient,KIT_AO_STRENGTH,KIT_AO_ATTR} from '../render/kit_ao.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const raw=Buffer.from(readFileSync(path.join(ROOT,'assets/players.b64.txt'),'utf8').trim(),'base64'),hl=raw.readUInt32LE(4);
const H=JSON.parse(raw.toString('utf8',8,8+hl)),n=H.n;
const txt=readFileSync(path.join(ROOT,'assets/kit_ao.b64.txt'),'utf8'),o=decodeKitAO(txt,n);
if(!o)bad.push(`kit_ao.b64.txt does not decode for the pack's ${n} vertices (rerun python3 assets/tools/kit_ao.py assets)`);
if(decodeKitAO(txt,n+1)!==null)bad.push('a file for another vertex count must decode to null (stale file = no occlusion, not garbage)');
if(decodeKitAO('',n)!==null||decodeKitAO('not base64 !!',n)!==null||decodeKitAO(Buffer.from('CBF1\0\0\0\0').toString('base64'),0)!==null)bad.push('empty / bad / other-format text must decode to null');
if(o){
  let p=8+hl;const Pq=new Uint16Array(raw.buffer.slice(raw.byteOffset+p,raw.byteOffset+p+n*6));p+=n*6+(H.kinds.length-1)*n*6+n*8;
  const IX=new Uint16Array(raw.buffer.slice(raw.byteOffset+p,raw.byteOffset+p+H.ni*2)),pos=(i,k)=>H.lo[k]+Pq[i*3+k]*H.ps[k];
  const kit=new Uint8Array(n),pants=new Uint8Array(n);
  for(const [st,c,nm] of H.groups)if(nm==='jersey'||nm==='pants')for(let k=st;k<st+c;k++){kit[IX[k]]=1;if(nm==='pants')pants[IX[k]]=1}
  const off=[];let sum=0,cnt=0,deep=0;
  for(let i=0;i<n;i++){if(o[i]<0||o[i]>1)bad.push(`vertex ${i}: occlusion ${o[i]} outside 0..1`);if(!kit[i]){if(o[i]!==0)off.push(i);continue}sum+=o[i];cnt++;if(o[i]>.25)deep++}
  if(off.length)bad.push(`${off.length} vertices off the kit carry occlusion (first ${off[0]}): skin and shoes are not this file's job`);
  const mean=sum/cnt;
  if(deep<50)bad.push(`only ${deep} kit vertices are more than a quarter shut: the file reads as empty`);
  if(mean>.15)bad.push(`mean kit occlusion ${mean.toFixed(3)}: open cloth is being dimmed (ray range too long?)`);
  /* Between the legs just under the pelvis = the crotch seam; the front of the chest and of the thigh see the whole sky */
  const J=H.joints,avg=f=>{let s=0,c=0;for(let i=0;i<n;i++)if(kit[i]&&f(i)){s+=o[i];c++}return c?s/c:NaN};
  const crotch=avg(i=>pants[i]&&Math.abs(pos(i,0))<.03&&pos(i,1)<J.pelvis[1]-.08&&pos(i,1)>J.pelvis[1]-.2);
  const chest=avg(i=>!pants[i]&&Math.abs(pos(i,0))<.1&&pos(i,2)>J.shL[2]+.05&&pos(i,1)>J.pelvis[1]+.2&&pos(i,1)<J.shL[1]-.08);
  const thigh=avg(i=>pants[i]&&Math.abs(Math.abs(pos(i,0))-Math.abs(J.knL[0]))<.04&&pos(i,2)>J.knL[2]+.04&&pos(i,1)>J.knL[1]+.1&&pos(i,1)<J.pelvis[1]-.15);
  if(!(crotch>.3))bad.push(`crotch seam occlusion ${crotch.toFixed(3)}: expected clearly shut (> .3)`);
  if(!(chest<.05))bad.push(`open chest occlusion ${chest.toFixed(3)}: expected open (< .05)`);
  if(!(thigh<.05))bad.push(`open thigh front occlusion ${thigh.toFixed(3)}: expected open (< .05)`);
  console.log(`kit ao: ${cnt} kit vertices, mean ${mean.toFixed(3)}, ${deep} over .25; crotch ${crotch.toFixed(2)}, chest ${chest.toFixed(3)}, thigh front ${thigh.toFixed(3)}`);
}
/* The ambient factor the shader applies: open = 1, shut = 1 - strength, clamped */
if(kitAmbient(0)!==1||Math.abs(kitAmbient(1)-(1-KIT_AO_STRENGTH))>1e-9||kitAmbient(-3)!==1||kitAmbient(9)!==kitAmbient(1)||Math.abs(kitAmbient(.5,.5)-.75)>1e-9)bad.push('kitAmbient: open must be 1, shut 1 - strength, clamped to 0..1');
if(!(KIT_AO_STRENGTH>0&&KIT_AO_STRENGTH<=1))bad.push(`KIT_AO_STRENGTH ${KIT_AO_STRENGTH} must be in (0, 1]`);
if(KIT_AO_ATTR!=='kitOcc')bad.push('players.js sets the geometry attribute by the literal name kitOcc');
if(bad.length){console.error('FAIL kit_ao:\n- '+bad.join('\n- '));process.exit(1)}
console.log('ok kit_ao');
