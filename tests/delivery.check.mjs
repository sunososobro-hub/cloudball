/* #941 part 2: pitching delivery is a pure function of (player key, hand): same in -> same out, different men differ, all six variants are used,
 * values stay in a sane range. Plain Node. */
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/delivery.js')).href);
const {deliveryFor,DELIVERY_VARIANTS,FIELDS,SPREAD}=M;
const ids=[];for(let i=1;i<=60;i++)ids.push(`team-p${i}`);
const j=o=>JSON.stringify(o);
for(const id of ids)for(const h of['L','R'])if(j(deliveryFor(id,h))!==j(deliveryFor(id,h)))bad.push(`deliveryFor(${id},${h}) is not pure`);
const seen=new Set(),sig=new Set();
for(const id of ids){const d=deliveryFor(id,'R');seen.add(d.variant);sig.add(j(d))}
if(seen.size!==DELIVERY_VARIANTS.length)bad.push(`60 ids use ${seen.size} of ${DELIVERY_VARIANTS.length} variants`);
if(sig.size!==ids.length)bad.push(`only ${sig.size} distinct deliveries for ${ids.length} ids`);
if(DELIVERY_VARIANTS.length<4||DELIVERY_VARIANTS.length>6)bad.push('want 4-6 delivery variants');
if(j(deliveryFor('x-p1','R'))===j(deliveryFor('x-p2','R')))bad.push('two ids give identical delivery parameters');
let lefty=0;for(const id of ids)if(deliveryFor(id,'L').variant!==deliveryFor(id,'R').variant)lefty++;if(lefty<10)bad.push('throwing hand barely changes the pick');
for(const id of ids){const d=deliveryFor(id,'R');
  for(const f of FIELDS)if(!Number.isFinite(d[f]))bad.push(`${id}.${f} not finite`);
  if(d.kick<.6||d.kick>1.5)bad.push(`${id} kick ${d.kick} out of range`);
  if(d.tempo<.8||d.tempo>1.2)bad.push(`${id} tempo ${d.tempo} out of range`);
  if(d.pause<0||d.pause>.4)bad.push(`${id} pause ${d.pause} out of range`);
  if(Math.abs(d.slot)>1.1)bad.push(`${id} slot ${d.slot} out of range`);}
for(const f of FIELDS)if(!(SPREAD[f]>=0&&SPREAD[f]<=.1))bad.push(`SPREAD.${f} too large`);
if(M.playerKey({id:'a'})!=='a')bad.push('playerKey not re-exported');
/* part 5: pitchClipTime is the plain two-ramp map without a delivery, hits the knee and the release frame exactly with one, never runs backwards */
const O={start:1.2,knee:2.33,kneeU:.6,release:1.6,tr:3.1,end:4.6},{pitchClipTime,PAUSE_MAX_SHARE}=M;
const plain=u=>u<O.kneeU?O.start+Math.max(0,u)*(O.knee-O.start)/O.kneeU:u<O.release?O.knee+(u-O.kneeU)*(O.tr-O.knee)/(O.release-O.kneeU):Math.min(O.end,O.tr+(u-O.release));
for(let u=-.2;u<=3;u+=.05)if(Math.abs(pitchClipTime(u,null,O)-plain(u))>1e-9)bad.push(`pitchClipTime(null) differs from the plain map at u=${u.toFixed(2)}`);
for(const id of ids){const d=deliveryFor(id,'R');let prev=-1;
  if(Math.abs(pitchClipTime(O.kneeU,d,O)-O.knee)>1e-9)bad.push(`${id} misses the knee`);
  if(Math.abs(pitchClipTime(O.release,d,O)-O.tr)>1e-9)bad.push(`${id} misses the release frame`);
  if(Math.abs(pitchClipTime(0,d,O)-O.start)>1e-9)bad.push(`${id} misses the set`);
  for(let u=0;u<=3;u+=.02){const t=pitchClipTime(u,d,O);if(t<prev-1e-9){bad.push(`${id} clip time runs backwards at u=${u.toFixed(2)}`);break}prev=t}
  const hold=Math.min(d.pause,PAUSE_MAX_SHARE*(O.release-O.kneeU));if(hold>.02&&Math.abs(pitchClipTime(O.kneeU+hold*.5,d,O)-O.knee)>1e-9)bad.push(`${id} does not hold at the top`)}
const pa=deliveryFor('x-p1','R'),pb={...pa,pause:.22,tempo:.92},pc={...pa,pause:0,tempo:1.1};
if(pitchClipTime(.3,pb,O)===pitchClipTime(.3,pc,O)||pitchClipTime(1,pb,O)===pitchClipTime(1,pc,O))bad.push('different deliveries give the same clip time');
if(bad.length){console.error('delivery.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`delivery.check ok (${DELIVERY_VARIANTS.length} variants, ${sig.size} distinct of ${ids.length})`);
