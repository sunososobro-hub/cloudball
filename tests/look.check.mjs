/* #941 part 11: the look per player is a pure function of key + build + height: same in -> same out, different ids differ,
 * build moves the width, every value stays in its table / LIMITS, bad input never gives NaN. Plain Node. */
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
const M=await import(pathToFileURL(path.join(ROOT,'render/look.js')).href);
const {CREATE}=await import(pathToFileURL(path.join(ROOT,'league/freeagents.js')).href);
const {lookFor,LIMITS,HAIR_STYLES,HAIR_COLORS,SKIN_TONES,ACCENTS,SLEEVES}=M;
const j=o=>JSON.stringify(o),builds=Object.keys(CREATE.builds),ids=[];for(let i=1;i<=120;i++)ids.push(`team-p${i}`);
const sig=new Set(),hairs=new Set(),skins=new Set();let bald=0,band=0;
for(const [i,id] of ids.entries()){const B=CREATE.builds[builds[i%builds.length]],ht=B.ht[0]+(i%5)/4*(B.ht[1]-B.ht[0]),l=lookFor(id,B.body,ht);
  if(j(l)!==j(lookFor(id,B.body,ht)))bad.push(`lookFor(${id}) is not pure`);sig.add(j(l));hairs.add(l.hair);skins.add(l.skin);
  if(!(l.hair>=0&&l.hair<HAIR_STYLES.length))bad.push(`${id}.hair ${l.hair} out of range`);if(HAIR_STYLES[l.hair]==='bald')bald++;
  if(!HAIR_COLORS.includes(l.hairColor))bad.push(`${id}.hairColor not in table`);if(!SKIN_TONES.includes(l.skin))bad.push(`${id}.skin not in table`);
  for(const f of ['width','height'])if(!Number.isFinite(l[f])||l[f]<LIMITS[f][0]||l[f]>LIMITS[f][1])bad.push(`${id}.${f} ${l[f]} out of LIMITS`);
  if(!(l.sleeve>=0&&l.sleeve<SLEEVES))bad.push(`${id}.sleeve out of range`);if(!(l.sock>=0&&l.sock<ACCENTS.length))bad.push(`${id}.sock out of range`);
  if(l.band!==-1&&!(l.band>=0&&l.band<ACCENTS.length))bad.push(`${id}.band out of range`);if(l.band>=0)band++}
if(sig.size<ids.length*.95)bad.push(`only ${sig.size} distinct looks for ${ids.length} ids`);
if(hairs.size<4)bad.push(`only ${hairs.size} hair styles used`);if(skins.size<4)bad.push(`only ${skins.size} skin tones used`);
if(bald===0||bald>ids.length*.2)bad.push(`bald count ${bald} of ${ids.length} not a small minority`);if(band===0||band>ids.length*.7)bad.push(`band count ${band} implausible`);
if(j(lookFor('x-p1'))===j(lookFor('x-p2')))bad.push('two ids give identical looks');
/* build carries the width on average, height carries the scale */
const avg=fn=>{let s=0;for(const id of ids)s+=fn(id);return s/ids.length};const B=CREATE.builds,lo=CREATE.htRange[0],hi=CREATE.htRange[1];
const wSlim=avg(id=>lookFor(id,B.slim.body,1.82).width),wHeavy=avg(id=>lookFor(id,B.heavy.body,1.82).width);
if(!(wHeavy>wSlim+.1))bad.push(`heavy width ${wHeavy.toFixed(3)} not wider than slim ${wSlim.toFixed(3)}`);
const hTall=avg(id=>lookFor(id,B.normal.body,hi).height),hShort=avg(id=>lookFor(id,B.normal.body,lo).height);
if(!(hTall>hShort+.03))bad.push(`tall height ${hTall.toFixed(3)} not above short ${hShort.toFixed(3)}`);
for(const [b,h] of [[null,undefined],[{slim:'x'},'tall'],[{heavy:5},-1]]){const l=lookFor('z',b,h);for(const f of ['width','height'])if(!Number.isFinite(l[f]))bad.push(`lookFor(z,${j(b)},${h}).${f} not finite`)}
if(M.playerKey({id:'a'})!=='a')bad.push('playerKey not re-exported');
if(bad.length){console.error('look.check FAIL\n - '+bad.join('\n - '));process.exit(1)}
console.log(`look.check ok (${sig.size} distinct of ${ids.length}; hair ${hairs.size}, skin ${skins.size}, bald ${bald}, band ${band}; width slim ${wSlim.toFixed(2)} / heavy ${wHeavy.toFixed(2)})`);
