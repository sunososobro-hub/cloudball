/* #1668 part 1: chalk lines meet where the layout says. A foul line is not chalked through a batter's box or between the plate and
 * the box: it starts on the box's front line (turf.js FOUL_START), where the 45 deg line leaves the box, and its square end stays
 * inside that line's stroke (no wedge sticking out of the corner). Runs the layout the ground draws from (turf.js fieldChalk /
 * fieldKind / grassDist) and the real field map drawing (field_tex.js on a recording canvas); the TSL mirror (ground_vary.js) cannot run
 * in plain Node, so its wiring to the same constant is read from the source. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {BOX_MARK as B,FOUL_START,CHALK_HALF,fieldChalk,fieldKind,grassDist} from '../render/park_looks/turf.js';
import {drawFieldTex,FOUL_FROM} from '../render/field_tex.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],b=m=>bad.push(m),S2=Math.SQRT1_2;
const x0=B.cx-B.hx,x1=B.cx+B.hx,z0=-B.hz,z1=B.hz;/* the box rectangle (stroke centre line), first-base side; the other box is its mirror */
/* signed metres to the box rectangle's centre line (< 0 inside); the box's own stroke is |boxD| < half */
const boxD=(x,z)=>{const qx=Math.abs(Math.abs(x)-B.cx)-B.hx,qz=Math.abs(z)-B.hz;return Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0)};
/* 1. no foul chalk on the clay inside either box or between the plate and the box, on a 5 mm grid (under the box's own stroke it is white on white) */
{let n=0;for(const s of [-1,1])for(let x=0;x<=x1+B.half;x+=.005)for(let z=z0-B.half+.001;z<=z1+B.half;z+=.005){if(Math.abs(boxD(x,z))<B.half)continue;n++;
    if(fieldChalk(s*x,z)>0){b(`foul chalk inside the box / plate area at ${(s*x).toFixed(3)},${z.toFixed(3)}`);x=9;break}}
  if(n<100000)b(`box area sampled only ${n} points`)}
/* 2. the line is whole from the box's front line out: on its centre line every 1 cm from the start to 40 m, CHALK_HALF wide just past the box */
for(const s of [-1,1]){for(let L=FOUL_START+.001;L<40;L+=.01){const x=s*L*S2,z=-L*S2;if(!(fieldChalk(x,z)>0)||fieldKind(x,z)!=='chalk'){b(`foul line broken ${L.toFixed(2)} m from home (side ${s})`);break}}
  const L=FOUL_START+.5,cx=s*L*S2,cz=-L*S2,w=d=>fieldChalk(cx+s*d*S2,cz+d*S2)>0;/* across the line */
  if(!w(CHALK_HALF-.002)||!w(-CHALK_HALF+.002)||w(CHALK_HALF+.002)||w(-CHALK_HALF-.002))b(`foul line is not ${2*CHALK_HALF} m wide past the box (side ${s})`)}
/* 3. it meets the box: the start is on the front line (z = -hz) between the box's side lines, and both corners of the square end lie inside
      the front line's stroke, so the line comes out of the stroke's outer edge and nothing shows inside the box */
{const sx=FOUL_START*S2;if(Math.abs(sx-B.hz)>1e-9||!(sx>x0+B.half&&sx<x1-B.half))b(`foul line starts at |x| ${sx.toFixed(3)}, not on the box's front line between its sides`);
  for(const d of [-CHALK_HALF,CHALK_HALF]){const ez=-sx+d*S2;if(!(Math.abs(ez-z0)<B.half))b(`line end corner at z ${ez.toFixed(3)} sticks out of the front line's stroke`)}}
/* 4. tufts and pebbles read the same line (grassDist): off the line start it is no chalk */
if(!(grassDist(.3,-.3)<0)||!(grassDist(30,-30)<0)||!(grassDist(30,-31)>0))b('grassDist around the foul line');
/* 5. the field map (max, ?off=crisp, the 九宮格 field): each foul line is stroked from the box's front line, never from the plate */
{const log=[],ctx=new Proxy({},{get:(_,k)=>k==='getImageData'?()=>({data:new Uint8ClampedArray(64)}):(...a)=>log.push([k,...a]),set:(_,k,v)=>{log.push(['='+String(k),v]);return true}});
  const T=drawFieldTex({createElement:()=>({width:0,height:0,getContext:()=>ctx})}),near=(a,c)=>Math.abs(a-c)<1e-6;
  if(!near(FOUL_FROM*Math.SQRT2,FOUL_START))b(`field_tex.js FOUL_FROM ${FOUL_FROM} is not turf.js FOUL_START / sqrt 2`);
  /* the two long strokes: a moveTo followed by a lineTo that ends ~110 m out */
  const lines=[];for(let i=0;i<log.length-1;i++)if(log[i][0]==='moveTo'&&log[i+1][0]==='lineTo'&&log[i+2]&&log[i+2][0]==='stroke')lines.push([log[i],log[i+1]]);
  if(lines.length!==2)b(`field map strokes ${lines.length} foul lines, want 2`);
  for(const [m,l] of lines){const s=Math.sign(l[1]-T.X(0));if(!near(m[1],T.X(s*FOUL_FROM))||!near(m[2],T.Y(-FOUL_FROM)))b(`field map foul line starts at pixel ${m[1].toFixed(1)},${m[2].toFixed(1)}, not on the box's front line`);
    if(near(m[1],T.X(0)))b('field map foul line starts at the plate')}
  const rects=log.filter(o=>o[0]==='strokeRect');/* the boxes it must meet are the ones BOX_MARK describes */
  if(rects.length!==2||!rects.every(r=>near(r[2],T.Y(z0))&&near(r[3],2*B.hx*T.S)&&near(r[4],2*B.hz*T.S)&&(near(r[1],T.X(x0))||near(r[1],T.X(-x1)))))b('field map batter boxes are not turf.js BOX_MARK')}
/* 6. wiring of the TSL mirror: the shader's foul line and box come from the same constants */
{const gv=readFileSync(path.join(ROOT,'render/park_looks/ground_vary.js'),'utf8');
  if(!/along\.sub\(FOUL_START\)/.test(gv))b('ground_vary.js: the foul line does not start at FOUL_START');
  if(!/MARK = \{ box: \[BOX_MARK\.cx, BOX_MARK\.hx, BOX_MARK\.half\]/.test(gv)||!/BOX_MARK\.hz\)/.test(gv))b('ground_vary.js: the box outline is not turf.js BOX_MARK')}
if(bad.length){console.error('chalk_meet.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`chalk_meet.check OK (foul lines start ${FOUL_START.toFixed(3)} m from home, on the box's front line)`);
