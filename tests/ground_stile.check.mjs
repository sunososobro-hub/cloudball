/* #1617: render/park_looks/ground_stile.js, plain Node. Runs the plain JS half (the same arithmetic as the TSL): the three hex-tiling
 * weights are a partition of unity, the blend is continuous across every triangle edge, a point one tile away reads a different part of
 * the tile (no repeat), the blend keeps the variance (plain weights lose it), the taps follow the tier, and game.js wires the module in. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {STILE,stileTaps,hash22,hexTaps,stileBlend,stileUVs} from '../render/park_looks/ground_stile.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[];
let seed=1617;const rnd=()=>(seed=(seed*1664525+1013904223)>>>0)/4294967296;/* seeded: the check is the same every run */
const N=20000,key=v=>v[0]+','+v[1];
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
/* 5. tiers: desktop tiers 0-1 three taps, low tiers and touch screens off */
if(stileTaps(0,false)!==3||stileTaps(1,false)!==3)bad.push('tiers 0-1 do not get 3 taps');
if(stileTaps(2,false)!==0||stileTaps(3,false)!==0||stileTaps(9,false)!==0)bad.push('low tiers are not off');
for(let t=0;t<4;t++)if(stileTaps(t,true)!==0)bad.push(`touch screen tier ${t} is not off`);
if(!(STILE.CELL<1))bad.push('a cell as large as the tile shows the whole repeat');
/* 6. game.js: loads the module, samples the zoom levels through it, follows the tier, has the off switch, warmUp waits */
const game=readFileSync(path.join(ROOT,'render/game.js'),'utf8'),src=readFileSync(path.join(ROOT,'render/park_looks/ground_stile.js'),'utf8');
for(const [re,msg] of [[/import\(new URL\('park_looks\/ground_stile\.js'/,'game.js does not import ground_stile.js'],[/STILE_M\.stileSampler\(TSL,u,/,'the zoom levels are not read through stileSampler'],
  [/STILE_M\.stileTaps\(gfxTier,IS_MOBILE_TURF\)/,'taps are not picked by tier'],[/gfxTier=clamp\(n,0,TIER_MAX\);stileSync\(\)/,'setTier does not re-sync the taps'],
  [/OFF\.has\('stile'\)/,'no ?off=stile switch'],[/groundReliefReady,groundStileReady\]/,'warmUp does not wait for the module']])if(!re.test(game))bad.push(msg);
if(!/\.grad\(dx, dy\)/.test(src))bad.push('taps do not use the unshifted gradients (mip seams on the lattice)');
if(/Math\.random|Date\.now|new Date/.test(src))bad.push('ground_stile.js uses Math.random or Date');
if(bad.length){console.error('ground_stile.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`ground_stile.check ok (max step ${jump.toExponential(1)}, ${shifts.size} shifts over 40 m, variance kept ${kV.toFixed(2)} vs plain ${kP.toFixed(2)})`);
