/* #1668 part 2: on max the batter's box chalk (render/props/mound.js) is paint lying flat on the clay. Cause of the owner's dark band:
 * the chalk was a raised strip (6 mm box, 7.6 cm wide) over the 12 cm painted line with the darker box decal between them, so from a
 * low eye the strip's top slid off the painted line behind it and its side face showed: a darker copy of the box on the near side of
 * every line (the inner side of the far and the right line from behind the plate). Runs the real chalk layout (chalkPieces / chalkQuads,
 * mound.js loaded with three.js stubbed): no side faces, every triangle faces up at CHALK_Y; the slide at a 5 deg eye stays under
 * 2 cm; every piece is at least as wide as the painted line and lies on a box or catcher's-box line; box corners are covered; the
 * catcher's box side lines start at the boxes' inner back corners and nothing runs across behind the plate. */
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {BOX_MARK as B} from '../render/park_looks/turf.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],b=m=>bad.push(m);
const stub=()=>{const f=function(){};const p=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:p,apply:()=>p,construct:()=>p,set:()=>true});return p};
globalThis.__THREE_STUB=stub();
const raw=readFileSync(path.join(ROOT,'render/props/mound.js'),'utf8');
const src=raw.replace(/^import \* as THREE from 'three\/webgpu';.*$/m,'const THREE=globalThis.__THREE_STUB;')
  .replace(/^import \* as TSL from 'three\/tsl';.*$/m,'const TSL=globalThis.__THREE_STUB;')
  .replace(/^import \{mat\} from '\.\.\/pbr\.js';.*$/m,'const mat=globalThis.__THREE_STUB;')
  .replace(/^import \{FIELD\} from '\.\/field\.js';.*$/m,'const FIELD=globalThis.__THREE_STUB;')
  .replace(/from '(\.\.?\/[^']+)'/g,(_,r)=>`from '${pathToFileURL(path.join(ROOT,'render/props',r)).href}'`);/* its pure neighbours (turf.js, mound_shape.js) load for real */
if(/from 'three/.test(src))b('mound.js has a three.js import this check does not stub');
const dir=mkdtempSync(path.join(tmpdir(),'chalk-')),file=path.join(dir,'mound_stub.mjs');
let M;try{writeFileSync(file,src);M=await import(pathToFileURL(file).href)}finally{rmSync(dir,{recursive:true,force:true})}
const {MOUND,chalkPieces,chalkQuads}=M,P=chalkPieces(),Q=chalkQuads(),EPS=1e-6;
if(P.length<60)b(`only ${P.length} chalk pieces`);
if(JSON.stringify(P)!==JSON.stringify(chalkPieces()))b('chalk pieces differ between two loads');
/* 1. flat: 4 vertices and 2 triangles per piece, all at CHALK_Y, every triangle's normal straight up (no side face anywhere) */
if(Q.pos.length!==P.length*12||Q.idx.length!==P.length*6)b(`quads: ${Q.pos.length/3} vertices, ${Q.idx.length/3} triangles for ${P.length} pieces`);
for(let i=1;i<Q.pos.length;i+=3)if(Q.pos[i]!==Math.fround(MOUND.CHALK_Y)){b(`chalk vertex at y ${Q.pos[i]}, not CHALK_Y`);break}
for(let t=0;t<Q.idx.length;t+=3){const [a,c,d]=[0,1,2].map(k=>Q.idx[t+k]*3),ux=Q.pos[c]-Q.pos[a],uz=Q.pos[c+2]-Q.pos[a+2],vx=Q.pos[d]-Q.pos[a],vz=Q.pos[d+2]-Q.pos[a+2],ny=uz*vx-ux*vz;
  if(!(ny>EPS)){b(`chalk triangle ${t/3} does not face up (area ${ny.toExponential(2)})`);break}}
/* 2. it lies on the clay: decal < powder < chalk, and from a 5 deg eye the chalk slides under 2 cm off the painted line (the 6 mm strip slid 6.9 cm) */
if(!(MOUND.BOX_Y>0&&MOUND.BOX_Y<MOUND.POWDER_Y&&MOUND.POWDER_Y<MOUND.CHALK_Y))b('heights: want 0 < BOX_Y < POWDER_Y < CHALK_Y');
{const slide=MOUND.CHALK_Y/Math.tan(5*Math.PI/180);if(!(slide<.02))b(`chalk slides ${(slide*100).toFixed(1)} cm off the painted line at a 5 deg eye`)}
/* 3. every piece is on a line of the layout, along it, and covers the painted width */
const x0=B.cx-B.hx,x1=B.cx+B.hx,z1=B.hz,[hw,cz0,cz1]=MOUND.CATCHER,near=(a,c)=>Math.abs(a-c)<EPS;
if(!near(MOUND.CHALK_W,2*B.half))b(`CHALK_W ${MOUND.CHALK_W} is not the painted line's width ${2*B.half}`);
if(MOUND.BOX.length!==2||!MOUND.BOX.every(([a,c],i)=>near(a,i?-x1:x0)&&near(c,i?-x0:x1))||!near(MOUND.BOX_Z[0],-z1)||!near(MOUND.BOX_Z[1],z1))b('MOUND.BOX is not turf.js BOX_MARK');
const lineOf=p=>{const ax=Math.abs(p.x),alongX=Math.abs(Math.sin(p.ang))<EPS,alongZ=Math.abs(Math.cos(p.ang))<EPS;
  if(alongX&&near(Math.abs(p.z),z1)&&ax>x0-B.half-EPS&&ax<x1+B.half+EPS)return 'box end';
  if(alongZ&&(near(ax,x0)||near(ax,x1))&&Math.abs(p.z)<z1)return 'box side';
  if(alongZ&&near(ax,hw)&&p.z>cz0&&p.z<cz1)return 'catcher side';
  if(alongX&&near(p.z,cz1)&&ax<hw+B.half+EPS)return 'catcher back';
  return null},count={};
for(const p of P){const k=lineOf(p);if(!k){b(`stray chalk piece at ${p.x.toFixed(3)},${p.z.toFixed(3)} (dir ${p.ang.toFixed(2)})`);break}count[k]=(count[k]||0)+1;
  if(p.w<MOUND.CHALK_W-EPS||p.w>MOUND.CHALK_W*(1+MOUND.CHALK_WIDER)+EPS){b(`piece width ${p.w.toFixed(3)} at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);break}}
for(const k of ['box end','box side','catcher side','catcher back'])if(!count[k])b(`no chalk on the ${k} lines`);
/* 4. corners: the corner square of each box and of the catcher's box back is under a piece (point-in-quad on the real vertices) */
const inPiece=(x,z)=>P.some(p=>{const c=Math.cos(p.ang),s=Math.sin(p.ang),u=(x-p.x)*c+(z-p.z)*s,v=-(x-p.x)*s+(z-p.z)*c;return Math.abs(u)<=p.len/2+EPS&&Math.abs(v)<=p.w/2+EPS});
for(const sx of [-1,1])for(const cx of [x0,x1])for(const cz of [-z1,z1])for(const [dx,dz] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const x=sx*cx+dx*B.half*.9,z=cz+dz*B.half*.9;
  if(!inPiece(x,z))b(`box corner not chalked at ${x.toFixed(3)},${z.toFixed(3)}`)}
/* 4b. rulebook size (#1668 part 3): 4 ft x 6 ft, inner line 6 in off the plate's edge (plate half 8.5 in) */
if(Math.abs(2*B.hx-1.219)>.02||Math.abs(2*B.hz-1.829)>.02||Math.abs(x0-(.2159+.1524))>.01)b(`batter's box ${(2*B.hx).toFixed(3)} x ${(2*B.hz).toFixed(3)} m, inner line at ${x0.toFixed(3)}; rulebook 1.219 x 1.829, .368`);
/* 5. the catcher's box: side lines continue the boxes' inner lines from their back corners; nothing crosses behind the plate in front of its back line */
if(!(hw>x0&&hw<x1)||!near(cz0,z1))b(`catcher's box starts at |x| ${hw}, z ${cz0}; it must start on the boxes' back line z ${z1} between their lines ${x0} .. ${x1}`);
if(!near(hw,.546,.005))b(`catcher's box is ${2*hw} m wide, rulebook 43 in = 1.092 m`);
{const across=P.find(p=>Math.abs(p.x)<x0-B.half&&p.z>-z1&&p.z<cz1-B.half);if(across)b(`chalk between the boxes at ${across.x.toFixed(2)},${across.z.toFixed(2)}`)}
/* 6. wiring: the chalk mesh is built from these quads and is drawn over the decal and the powder */
if(!/chalkGeo\(\)\{const \{pos,idx\}=chalkQuads\(\)/.test(raw))b('mound.js: chalkGeo does not build from chalkQuads');
{const off=n=>{const m=raw.match(n);return m?+m[1]:NaN},ch=off(/new THREE\.Mesh\(chalkGeo\(\),new THREE\.MeshStandardMaterial\(\{[^}]*polygonOffsetFactor:(-[\d.]+)/),pw=off(/alphaMap:powderTex\(bx\)[^}]*polygonOffsetFactor:(-[\d.]+)/);
  if(!(ch<pw&&pw<0))b(`polygon offset: chalk ${ch} must be stronger than the powder ${pw}`)}
if(/BoxGeometry\(len/.test(raw))b('mound.js: the chalk is a box again');
if(bad.length){console.error('chalk_flat.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`chalk_flat.check OK (${P.length} flat pieces at ${MOUND.CHALK_Y*1000} mm; box ends ${count['box end']}, sides ${count['box side']}, catcher ${count['catcher side']+count['catcher back']})`);
