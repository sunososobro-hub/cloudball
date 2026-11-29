/* #941 part 1: batting stance is a pure function of (player key, hand): same in -> same out, different men differ, all six variants are used,
 * offsets stay small, the waggle stops with the load. Also: game.js really applies it (offsets enter K, import present). Plain Node. */
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/stance.js')).href);
const {stanceFor,playerKey,waggleAt,STANCE_VARIANTS,KEYS,SPREAD}=M;
const ids=[];for(let i=1;i<=60;i++)ids.push(`team-b${i}`);
const j=o=>JSON.stringify(o);
for(const id of ids)for(const h of['L','R'])if(j(stanceFor(id,h))!==j(stanceFor(id,h)))bad.push(`stanceFor(${id},${h}) is not pure`);
const seen=new Set(),sig=new Set();
for(const id of ids){const s=stanceFor(id,'R');seen.add(s.variant);sig.add(j(s.d))}
if(seen.size!==STANCE_VARIANTS.length)bad.push(`60 ids use ${seen.size} of ${STANCE_VARIANTS.length} variants`);
if(sig.size!==ids.length)bad.push(`only ${sig.size} distinct stances for ${ids.length} ids`);
if(STANCE_VARIANTS.length<4||STANCE_VARIANTS.length>6)bad.push('want 4-6 stance variants');
const a=stanceFor('x-b1','R'),b=stanceFor('x-b2','R');if(j(a.d)===j(b.d))bad.push('two ids give identical stance parameters');
let lefty=0;for(const id of ids)if(stanceFor(id,'L').variant!==stanceFor(id,'R').variant)lefty++;if(lefty<10)bad.push('batting hand barely changes the pick');
let max=0;for(const id of ids)for(const n of KEYS)max=Math.max(max,Math.abs(stanceFor(id,'R').d[n]));
if(max>.5)bad.push(`an offset reaches ${max}, a stance must stay a small change of the keyframes`);
if(waggleAt(a.waggle,1.3,0)!==0)bad.push('waggle runs after the load starts');
let peak=0;for(let t=0;t<3;t+=.01)peak=Math.max(peak,Math.abs(waggleAt(a.waggle,t,1)));if(!(peak>0&&peak<=M.WAGGLE_AMP[1]+1e-9))bad.push(`waggle peak ${peak} outside its amplitude`);
if(playerKey({id:'a'})!=='a'||playerKey({name:'n',num:5})!=='n#5'||playerKey(null)!=='')bad.push('playerKey fallback wrong');
if(SPREAD>.06)bad.push('SPREAD too large');
const g=readFileSync(path.join(ROOT,'render/game.js'),'utf8');
if(!/import\(new URL\('stance\.js'/.test(g)||!/SD\.d\[k\]/.test(g)||!/batStance\(e\)/.test(g))bad.push('game.js does not load / apply render/stance.js');
if(bad.length){console.error('stance.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`stance.check ok (${STANCE_VARIANTS.length} variants, ${sig.size} distinct of ${ids.length})`);
