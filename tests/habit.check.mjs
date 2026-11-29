/* #941 part 3: idle habit is a pure function of the player key: same in -> same out, different men differ, all habits are used,
 * the schedule is low-rate, bounded 0..1 and fires once per gap. Plain Node. */
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/habit.js')).href);
const {habitFor,habitAt,HABITS,HABIT_GAP}=M;
const ids=[];for(let i=1;i<=60;i++)ids.push(`team-h${i}`);
const j=o=>JSON.stringify(o);
for(const id of ids)if(j(habitFor(id))!==j(habitFor(id)))bad.push(`habitFor(${id}) is not pure`);
const seen=new Set(),sig=new Set();
for(const id of ids){const h=habitFor(id);seen.add(h.variant);sig.add(j(h))}
if(seen.size!==HABITS.length)bad.push(`60 ids use ${seen.size} of ${HABITS.length} habits`);
if(sig.size!==ids.length)bad.push(`only ${sig.size} distinct habits for ${ids.length} ids`);
if(HABITS.length<4||HABITS.length>6)bad.push('want 4-6 habits');
if(j(habitFor('x-h1'))===j(habitFor('x-h2')))bad.push('two ids give identical habit parameters');
if(!(HABIT_GAP[0]>=4))bad.push('habit gap below 4 s is a tic, not a habit');
for(const id of ids){const h=habitFor(id);
  if(!(h.gap>=HABIT_GAP[0]&&h.gap<=HABIT_GAP[1]))bad.push(`${id} gap ${h.gap} out of range`);
  if(!(h.dur>0&&h.dur<h.gap/2))bad.push(`${id} dur ${h.dur} too long for its gap`);
  let on=0,starts=0,prev=0,lo=1,hi=0;const T=120,dt=.01;
  for(let t=0;t<T;t+=dt){const w=habitAt(h,t);lo=Math.min(lo,w);hi=Math.max(hi,w);if(w>0)on+=dt;if(w>0&&prev===0)starts++;prev=w}
  if(lo<0||hi>1)bad.push(`${id} weight leaves 0..1`);
  if(!(hi>.99))bad.push(`${id} habit never reaches full weight`);
  const want=T/h.gap;if(Math.abs(starts-want)>1.5)bad.push(`${id} fires ${starts} times in ${T} s, want about ${want.toFixed(1)}`);
  if(on/T>.2)bad.push(`${id} busy ${Math.round(on/T*100)}% of idle time`);
  if(habitAt(h,-1)!==0||habitAt(h,NaN)!==0)bad.push(`${id} weight before idle starts`);}
const same=ids.filter(id=>habitFor(id).variant===habitFor(ids[0]).variant);
const first=h=>{let p=1;for(let t=0;t<30;t+=.01){const w=habitAt(h,t);if(w>0&&p===0)return Math.round(t*10)/10;p=w}return -1};/* first habit that starts after idle begins */if(same.length>1&&new Set(same.map(id=>first(habitFor(id)))).size<same.length)bad.push('men with one habit fire in lockstep');
if(bad.length){console.error('habit.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`habit.check ok (${HABITS.length} habits, ${sig.size} distinct of ${ids.length})`);
