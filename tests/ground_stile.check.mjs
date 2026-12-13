/* #1617: render/park_looks/ground_stile.js, plain Node. Runs the plain JS half (the same arithmetic as the TSL): the three hex-tiling
 * weights are a partition of unity, the blend is continuous across every triangle edge, a point one tile away reads a different part of
 * the tile (no repeat), the blend keeps the variance (plain weights lose it), the taps follow the tier, and game.js wires the module in.
 * Part 2, the 2-tap noise bands of the low tier: weights, no jump across a band border, neighbouring bands and bands one tile apart read
 * different parts of the tile, the variance is kept. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {STILE,stileTaps,hash22,hexTaps,stileBlend,stileUVs,bandNoise,bandShift,bandTaps,bandUVs} from '../render/park_looks/ground_stile.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
let seed=1617;const rnd=()=>(seed=(seed*1664525+1013904223)>>>0)/4294967296;/* seeded: the check is the same every run */
const N=20000,key=v=>v[0]+','+v[1];
const SAME_MAX=.3;/* part 2: share of points one tile apart allowed in the same band (3 taps: none; the plain repeat: all) */
/* a stand-in tile: any smooth periodic picture of the shifted UV */
const tile=(u,v)=>.5+.25*Math.sin(2*Math.PI*u)*Math.cos(2*Math.PI*v)+.2*Math.sin(2*Math.PI*(3*u+2*v));
const read=(u,v)=>{const {w}=hexTaps(u,v),uv=stileUVs(u,v);return stileBlend(uv.map(p=>tile(p[0],p[1])),w,.5)};
/* 1. weights: >= 0, sum 1; on a lattice vertex that vertex has all the weight */
let wBad=0;for(let i=0;i<N;i++){const {w}=hexTaps(rnd()*40-20,rnd()*40-20);if(w.some(x=>!(x>=0))||Math.abs(w[0]+w[1]+w[2]-1)>1e-9)wBad++}
if(wBad)bad.push(`${wBad} of ${N} points: weights not a partition of unity`);
{const {w}=hexTaps(1e-9,1e-9);if(!(Math.max(...w)>.999999))bad.push('a lattice vertex does not own its point')}
/* 2. continuity: two points 1e-6 tiles apart never differ by more than the tile's own slope allows (an edge jump would be ~0.1-1) */
let jump=0;for(let i=0;i<N;i++){const u=rnd()*40-20,v=rnd()*40-20,a=rnd()*2*Math.PI,d=Math.abs(read(u,v)-read(u+1e-6*Math.cos(a),v+1e-6*Math.sin(a)));if(d>jump)jump=d}
/* dense walk across many triangle edges */
for(let i=0;i<200000;i++){const u=-3+i*3e-5,v=.37*u+.11,d=Math.abs(read(u,v)-read(u+3e-5,v+.37*3e-5));if(d>jump)jump=d}
if(!(jump<.02))bad.push(`blend jumps by ${jump.toFixed(4)} between neighbouring points (edge seam)`);
/* 3. no repeat: one tile to the right (or up) the strongest tap reads a different shift of the tile; 40 m of 2.6 m tiles has hundreds of shifts */
let same=0;const top=(u,v)=>{const {verts,w}=hexTaps(u,v),k=w.indexOf(Math.max(...w));return hash22(...verts[k])};
for(let i=0;i<N;i++){const u=rnd()*15,v=rnd()*15,a=top(u,v);for(const b of [top(u+1,v),top(u,v+1)])if(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-3)same++}
if(same)bad.push(`${same} of ${2*N} points one tile apart read the same shift (the repeat is still there)`);
const shifts=new Set();for(let x=0;x<40;x+=.1)for(let z=0;z<40;z+=.1)for(const v of hexTaps(x/2.6,z/2.6).verts)shifts.add(key(v));
if(!(shifts.size>300))bad.push(`only ${shifts.size} lattice vertices over 40 m x 40 m of grass`);
/* the hash spreads the shifts over the whole tile on both axes */
{const h=[...shifts].map(k=>hash22(...k.split(',').map(Number)));for(const ax of [0,1]){const bins=new Array(8).fill(0);h.forEach(o=>bins[Math.min(7,Math.floor(o[ax]*8))]++);
  if(Math.min(...bins)<h.length/8*.5)bad.push(`hash axis ${ax} is not spread: bins ${bins.join(' ')}`)}
 if(h.some(o=>!(o[0]>=0&&o[0]<1&&o[1]>=0&&o[1]<1)))bad.push('hash outside 0..1')}
/* 4. variance: three independent unit-variance taps blended with the weights keep ~unit variance; plain weights would lose a third of it */
let sV=0,sP=0;const g=()=>{let s=0;for(let i=0;i<12;i++)s+=rnd();return (s-6)*.08};/* ~N(0, .08): stays inside the 0..1 clamp */
for(let i=0;i<N;i++){const {w}=hexTaps(rnd()*40,rnd()*40),c=[g(),g(),g()],b=stileBlend(c.map(x=>x+.5),w,.5)-.5,p=c[0]*w[0]+c[1]*w[1]+c[2]*w[2];sV+=b*b;sP+=p*p}
const kV=sV/N/.0064,kP=sP/N/.0064;
if(!(kV>.93&&kV<1.07))bad.push(`blend variance ratio ${kV.toFixed(3)} (want 1)`);
if(!(kP<.9))bad.push(`plain weights already keep the variance (${kP.toFixed(3)}): the test taps are not independent`);
/* 5. tiers: desktop tiers 0-1 three taps, tier 2 the two-tap bands (part 2), the floor tier and touch screens off */
if(stileTaps(0,false)!==3||stileTaps(1,false)!==3)bad.push('tiers 0-1 do not get 3 taps');
if(stileTaps(2,false)!==2)bad.push('tier 2 does not get the 2-tap bands');
if(stileTaps(3,false)!==0||stileTaps(9,false)!==0)bad.push('the floor tier is not off');
for(let t=0;t<4;t++)if(stileTaps(t,true)!==0)bad.push(`touch screen tier ${t} is not off`);
if(!(STILE.CELL<1))bad.push('a cell as large as the tile shows the whole repeat');
/* 7. part 2, the 2-tap bands. Weights >= 0 and sum 1; the noise stays in 0..1, so the band index stays in 0..BANDS */
const readB=(u,v)=>{const {w}=bandTaps(u,v),uv=bandUVs(u,v);return stileBlend(uv.map(p=>tile(p[0],p[1])),w,.5)};
let bW=0,bR=0;for(let i=0;i<N;i++){const u=rnd()*40-20,v=rnd()*40-20,{idx,w}=bandTaps(u,v),n=bandNoise(u,v);if(w.some(x=>!(x>=0))||Math.abs(w[0]+w[1]-1)>1e-9||idx[1]!==idx[0]+1)bW++;if(!(n>=0&&n<1&&idx[0]>=0&&idx[0]<STILE.BANDS))bR++}
if(bW)bad.push(`2 taps: ${bW} of ${N} points with bad weights`);if(bR)bad.push(`2 taps: ${bR} of ${N} points outside the noise range or the bands`);
/* continuity across band borders and noise cells: the same two walks as the hex blend */
let jumpB=0;for(let i=0;i<N;i++){const u=rnd()*40-20,v=rnd()*40-20,a=rnd()*2*Math.PI,d=Math.abs(readB(u,v)-readB(u+1e-6*Math.cos(a),v+1e-6*Math.sin(a)));if(d>jumpB)jumpB=d}
let crossed=0,was=null;for(let i=0;i<200000;i++){const u=-3+i*3e-5,v=.37*u+.11,d=Math.abs(readB(u,v)-readB(u+3e-5,v+.37*3e-5));if(d>jumpB)jumpB=d;const b=bandTaps(u,v).idx[0];if(was!==null&&b!==was)crossed++;was=b}
if(!(jumpB<.02))bad.push(`2 taps: blend jumps by ${jumpB.toFixed(4)} between neighbouring points (band seam)`);
if(!(crossed>20))bad.push(`2 taps: the walk crossed only ${crossed} band borders (the seam test saw too few)`);
/* on a band border all the weight is on the shift both sides share: the heavier tap reads the same UV on both sides */
{let chk=0,off=0;for(let i=0;i<400000&&chk<200;i++){const u=-5+i*2.5e-5,v=.61*u-.2,a=bandTaps(u,v),b=bandTaps(u+2.5e-5,v+.61*2.5e-5);if(a.idx[0]===b.idx[0])continue;chk++;
  const hi=Math.max(a.idx[0],b.idx[0]),wa=a.w[a.idx.indexOf(hi)],wb=b.w[b.idx.indexOf(hi)];if(!(wa>.999&&wb>.999))off++}
 if(chk<20||off)bad.push(`2 taps: ${off} of ${chk} band borders do not put the weight on the shared shift`)}
/* the shifts of the bands (0..BANDS) are spread over the tile: any two are at least a fifth of a tile apart (wrapped), so neighbours never read the same part */
{let dMin=9;const tor=d=>{d=Math.abs(d)%1;return Math.min(d,1-d)};for(let i=0;i<=STILE.BANDS;i++)for(let j=i+1;j<=STILE.BANDS;j++){const a=bandShift(i),b=bandShift(j);dMin=Math.min(dMin,Math.hypot(tor(a[0]-b[0]),tor(a[1]-b[1])))}
 if(!(dMin>.2))bad.push(`2 taps: two band shifts are ${dMin.toFixed(3)} tile apart`)}
/* the repeat: how often a point one tile away is in the same band (reads the same part of the tile), and how wide a band is */
let sameB=0;const topB=(u,v)=>{const {idx,w}=bandTaps(u,v);return idx[w[1]>w[0]?1:0]};
for(let i=0;i<N;i++){const u=rnd()*15,v=rnd()*15,a=topB(u,v);for(const b of [topB(u+1,v),topB(u,v+1)])if(a===b)sameB++}
const sameK=sameB/(2*N);if(!(sameK<SAME_MAX))bad.push(`2 taps: ${(sameK*100).toFixed(1)}% of points one tile apart read the same shift (want under ${SAME_MAX*100}%)`);
let runs=0,len=0;{let w0=null,n=0;for(let i=0;i<400000;i++){const u=i*1e-4,b=topB(u,.37*u+.11);if(b!==w0){if(w0!==null){runs++;len+=n}w0=b;n=0}n++}}
const bandW=len/runs*1e-4*Math.hypot(1,.37);if(!(bandW>.1&&bandW<.6))bad.push(`2 taps: a patch is ${bandW.toFixed(2)} tile wide on average (want .1 to .6: under a tile, wider than the blend)`);
/* variance: two independent taps keep ~unit variance; plain weights lose it */
let sV2=0,sP2=0;for(let i=0;i<N;i++){const {w}=bandTaps(rnd()*40,rnd()*40),c=[g(),g()],b=stileBlend(c.map(x=>x+.5),w,.5)-.5,p=c[0]*w[0]+c[1]*w[1];sV2+=b*b;sP2+=p*p}
const kV2=sV2/N/.0064,kP2=sP2/N/.0064;if(!(kV2>.93&&kV2<1.07))bad.push(`2 taps: blend variance ratio ${kV2.toFixed(3)} (want 1)`);
/* 6. game.js: loads the module, samples the zoom levels through it, follows the tier, has the off switch, warmUp waits */
const game=readFileSync(path.join(ROOT,'render/game.js'),'utf8'),src=readFileSync(path.join(ROOT,'render/park_looks/ground_stile.js'),'utf8');
for(const [re,msg] of [[/import\(new URL\('park_looks\/ground_stile\.js'/,'game.js does not import ground_stile.js'],[/STILE_M\.stileSampler\(TSL,u,/,'the zoom levels are not read through stileSampler'],
  [/STILE_M\.stileTaps\(gfxTier,IS_MOBILE_TURF\)/,'taps are not picked by tier'],[/\.mul\(T0\)\)\),stileN\)\)\)\(tx\)/,'the tap count is not passed to stileSampler (tier 2 would draw the hex taps)'],[/S\[stileN\]\|\|\(S\[stileN\]=STILE_M\.stileSampler/,'the sampler is not kept per tap count (a tier change would keep the first one)'],[/gfxTier=clamp\(n,0,TIER_MAX\);stileSync\(\)/,'setTier does not re-sync the taps'],
  [/OFF\.has\('stile'\)/,'no ?off=stile switch'],[/groundReliefReady,groundStileReady\]/,'warmUp does not wait for the module']])if(!re.test(game))bad.push(msg);
if(!/\.grad\(dx, dy\)/.test(src))bad.push('taps do not use the unshifted gradients (mip seams on the lattice)');
if(/Math\.random|Date\.now|new Date/.test(src))bad.push('ground_stile.js uses Math.random or Date');
if(bad.length){console.error('ground_stile.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`ground_stile.check ok (max step ${jump.toExponential(1)}, ${shifts.size} shifts over 40 m, variance kept ${kV.toFixed(2)} vs plain ${kP.toFixed(2)}; 2 taps: max step ${jumpB.toExponential(1)}, ${crossed} borders walked, same shift one tile away ${(sameK*100).toFixed(1)}%, patch ${bandW.toFixed(2)} tile, variance kept ${kV2.toFixed(2)} vs plain ${kP2.toFixed(2)})`);
