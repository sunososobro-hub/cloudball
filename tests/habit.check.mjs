/* #941 part 3: idle habit is a pure function of the player key: same in -> same out, different men differ, all four habits are used,
 * the rate is low and matches what habitOn does over many pitches. Plain Node. */
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/habit.js')).href);
const {habitFor,habitOn,HABITS,RATE,AMP,DUR_SPREAD}=M;
const ids=[];for(let i=1;i<=60;i++)ids.push(`team-p${i}`);
const j=o=>JSON.stringify(o);
for(const id of ids){if(j(habitFor(id))!==j(habitFor(id)))bad.push(`habitFor(${id}) is not pure`);
  for(let n=0;n<20;n++)if(habitOn(id,n)!==habitOn(id,n))bad.push(`habitOn(${id},${n}) is not pure`);}
const seen=new Set(),sig=new Set();
for(const id of ids){const h=habitFor(id);seen.add(h.variant);sig.add(j(h))}
if(seen.size!==HABITS.length)bad.push(`60 ids use ${seen.size} of ${HABITS.length} habits`);
if(sig.size!==ids.length)bad.push(`only ${sig.size} distinct habits for ${ids.length} ids`);
if(j(habitFor('x-p1'))===j(habitFor('x-p2')))bad.push('two ids give identical habit parameters');
for(const id of ids){const h=habitFor(id);
  for(const f of['rate','amp','dur'])if(!Number.isFinite(h[f]))bad.push(`${id}.${f} not finite`);
  if(h.rate<RATE[0]||h.rate>RATE[1])bad.push(`${id} rate ${h.rate} out of range`);
  if(h.amp<AMP[0]||h.amp>AMP[1])bad.push(`${id} amp ${h.amp} out of range`);
  if(h.dur<=0||h.dur>1.2*(1+DUR_SPREAD))bad.push(`${id} dur ${h.dur} out of range`);}
if(!(RATE[1]<=.3))bad.push('habit rate is not low');
let on=0,tot=0;for(const id of ids){let c=0;for(let n=0;n<400;n++){if(habitOn(id,n))c++}
  const f=c/400;on+=c;tot+=400;if(Math.abs(f-habitFor(id).rate)>.08)bad.push(`${id} habitOn share ${f.toFixed(3)} far from rate ${habitFor(id).rate.toFixed(3)}`);}
if(on/tot>.25)bad.push(`overall habit share ${(on/tot).toFixed(3)} too high`);
if(M.playerKey({id:'a'})!=='a')bad.push('playerKey not re-exported');
{const {habitHand,HAND,HAB_AT}=M;
  for(const id of ids){const h=habitFor(id);
    if(habitHand(h,-.1).w!==0||habitHand(h,h.dur+.1).w!==0)bad.push(`${id} habit hand not zero outside its clip`);
    let peak=0;for(let i=1;i<40;i++){const r=habitHand(h,h.dur*i/40);if(r.w<0||r.w>1)bad.push(`${id} hand weight ${r.w} out of 0..1`);peak=Math.max(peak,r.w)}
    if(peak<.5)bad.push(`${id} habit hand peak ${peak.toFixed(2)} too small to see`);
    if(j(habitHand(h,h.dur*.4))!==j(habitHand(h,h.dur*.4)))bad.push(`${id} habitHand not pure`);
    if(HAB_AT+h.dur>1.15)bad.push(`${id} clip ends ${HAB_AT+h.dur} after the load starts at 1.15`);}
  if(HAND.length!==HABITS.length)bad.push('one hand target per habit');
  for(const t of HAND)if(Math.hypot(t[0]+.3,t[1]-.57,t[2])>.6)bad.push(`hand target ${t} out of arm reach`);}
/* #941 part 9: fielders. Pure, mirrored to the bare (right) hand, own pitches (not the batting ones), own start, over before the release. */
{const {fieldHand,fieldOn,fieldLag,habitHand,HAB_AT,FIELD_END,FIELD_LAG_MAX}=M;let diffN=0,lags=new Set();
  for(const id of ids){const h=habitFor(id),L=fieldLag(id);lags.add(L.toFixed(3));
    if(fieldLag(id)!==L||L<0||L>FIELD_LAG_MAX)bad.push(`${id} fieldLag ${L} not pure or out of range`);
    if(HAB_AT+L+h.dur>FIELD_END)bad.push(`${id} fielder clip ends ${(HAB_AT+L+h.dur).toFixed(3)} after FIELD_END ${FIELD_END}`);
    for(let n=0;n<20;n++){if(fieldOn(id,n)!==fieldOn(id,n))bad.push(`fieldOn(${id},${n}) is not pure`);if(fieldOn(id,n)!==habitOn(id,n))diffN++}
    if(fieldHand(h,L-.01,L).w!==0||fieldHand(h,L+h.dur+.01,L).w!==0)bad.push(`${id} fielder hand not zero outside its clip`);
    const a=fieldHand(h,L+h.dur*.4,L),b=habitHand(h,h.dur*.4);
    if(Math.abs(a.w-b.w)>1e-9||a.p[0]!==-b.p[0]||a.p[1]!==b.p[1]||a.p[2]!==b.p[2])bad.push(`${id} fieldHand is not the mirrored habitHand`);
    if(Math.hypot(a.p[0]-.3,a.p[1]-.57,a.p[2])>.6)bad.push(`${id} fielder hand target ${a.p} out of the right arm's reach`);}
  if(diffN===0)bad.push('fieldOn picks the same pitches as habitOn');
  if(lags.size<ids.length*.9)bad.push(`only ${lags.size} distinct fielder starts for ${ids.length} ids`);
  if(!(FIELD_END<1.6))bad.push('FIELD_END not before the engine release (1.6 s)');}
if(bad.length){console.error('habit.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`habit.check ok (${HABITS.length} habits, ${sig.size} distinct of ${ids.length}, share ${(on/tot).toFixed(3)})`);
