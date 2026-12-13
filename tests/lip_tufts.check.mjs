/* #1619 part 2: the edge tufts stand on the grass/clay step and hang over it (render/park_looks/turf.js RIM, rimKeep, rimPull,
 * placeEdge(n, seed, rim); the mesh lift in turf_mesh.js). Plain Node. Runs the placement at the game's counts and checks: every tuft
 * on grass, in its zone, same every load; the last RIM.W m before the infield clay carries a solid fringe (the old scatter left it
 * bare) on the mound circle, the grass square's edge and the infield arc; blades cross the line; the roots never do; the fringe is even
 * along the line (no wobble, no gaps); the chalk stays clear; rim = false is still part 11's scatter; the wiring. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {RIM,LIP,EDGE,HERO_N,GAME_TURF,TUFT_FLOATS,placeEdge,rimKeep,rimPull,edgeKeep,edgeZone,grassDist,fieldInfield,fieldChalk,fieldDiamond,DIAMOND_Z,tuftGeometry} from '../render/park_looks/turf.js';
import {INF_C,INF_R,MOUND_C,MOUND_R} from '../render/park_looks/tour.js';
const OLD_SUM=-193471647;   /* placeEdge(32000) without rim: x, z, yaw, tint, dry of every tuft (#1669: the height is mown). Was -62244331 (e837086c) until #1670 part 3 moved the mound clay circle to the regulation centre and radius */
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],b=m=>bad.push(m);
const G=tuftGeometry(EDGE),[mx,mz]=MOUND_C,[ix,iz]=INF_C,F=TUFT_FLOATS;/* #1670 part 3: mound circle and infield arc have their own centres */
/* a blade vertex of the tuft over the clay (the shader's footprint: geometry x height, turned by yaw; no distance widening) */
const over=(x,z,yaw,h)=>{const c=Math.cos(yaw),s=Math.sin(yaw);for(let i=0;i<G.pos.length;i+=3){const px=G.pos[i],pz=G.pos[i+2];if(fieldInfield(x+(px*c-pz*s)*h,z+(px*s+pz*c)*h)>0)return true}return false};
/* per metre of line: roots within RIM.W of three edges, tufts with a blade over the clay at the mound, and the mound rim by 30 degree sector */
function measure(T){const m={mound:0,sq:0,arc:0,over:0,sect:new Array(12).fill(0),minClay:Infinity,chalk:0},k=T.length/F;
  for(let o=0;o<T.length;o+=F){const x=T[o],z=T[o+1],d=-fieldInfield(x,z),dm=Math.hypot(x-mx,z-mz)-MOUND_R,ds=fieldDiamond(x,z),da=Math.hypot(x-ix,z-iz)-INF_R;
    m.minClay=Math.min(m.minClay,d);if(fieldChalk(x,z)>-.05)m.chalk++;
    if(dm>0&&dm<=RIM.W){m.mound++;m.sect[Math.floor((Math.atan2(z-mz,x-mx)+Math.PI)/(Math.PI/6))%12]++}
    if(dm>0&&dm<.1&&over(x,z,T[o+2],T[o+3]))m.over++;
    if(ds>0&&ds<=RIM.W&&x>=4&&x<12&&z>DIAMOND_Z)m.sq++;   /* the grass square's edge between home and first, x 4..12 m */
    if(da>0&&da<=RIM.W&&d===da&&z<-40)m.arc++}       /* the outfield side of the infield arc behind second */
  const Lm=2*Math.PI*MOUND_R,Ls=8*Math.SQRT2,La=2*INF_R*Math.acos((-40-iz)/-INF_R);
  return {k,mound:m.mound/Lm,sq:m.sq/Ls,arc:m.arc/La,over:m.over/Lm,sect:m.sect,minClay:m.minClay,chalk:m.chalk}}
const n0=GAME_TURF.desktop[0].edge,T=placeEdge(n0,undefined,true),T2=placeEdge(n0,undefined,true),k=T.length/F,old=placeEdge(n0),R=measure(T),O=measure(old);
if(k!==n0)b(`rim scatter placed ${k} of ${n0}`);if(T.some((v,i)=>v!==T2[i]))b('rim scatter not the same every load');
for(let i=0;i<k;i++){const x=T[i*F],z=T[i*F+1],h=T[i*F+3],zn=edgeZone(x,z);
  if(!(grassDist(x,z)>0)){b(`tuft ${i} off the grass at ${x.toFixed(2)},${z.toFixed(2)}`);break}
  if(zn!==(i<HERO_N?2:1)){b(`tuft ${i} in zone ${zn}`);break}
  if(!(h>0&&h<=EDGE.h[1]+1e-6)){b(`tuft ${i} height ${h}`);break}}
/* the fringe: the old scatter left the last RIM.W m bare; now at least 30 roots per metre of line round the mound (a tuft's footprint is about
   3 cm), 20 on the band (the square's edge, the infield arc), and at least 15 tufts per metre of the mound circle put a blade over the clay */
if(!(O.mound<1&&O.over<1))b(`old scatter already at the line (${O.mound.toFixed(1)} per m)`);
if(!(R.mound>=30))b(`mound rim ${R.mound.toFixed(1)} roots per m`);if(!(R.sq>=20))b(`grass square rim ${R.sq.toFixed(1)} roots per m`);
if(!(R.arc>=20))b(`infield arc rim ${R.arc.toFixed(1)} roots per m`);if(!(R.over>=15))b(`${R.over.toFixed(1)} tufts per m hang over the mound line`);
/* tidy: no root on or past the line, and the fringe is even along it (every 30 degree sector of the mound within 30 % of the mean) */
if(!(R.minClay>0))b(`a root on the clay (${R.minClay})`);
/* #1670 part 3: summed over the default seed and seeds 1-7 (one seed's ~75 roots per sector is sampling noise: the mound moved .51 m and seed
   14211 alone swung to 35 %), so the bar is tighter: within 20 % of the mean */
{const sect=R.sect.slice();for(let sd=1;sd<8;sd++)measure(placeEdge(n0,sd,true)).sect.forEach((v,i)=>sect[i]+=v);
  const mean=sect.reduce((a,v)=>a+v,0)/12;for(const [i,v] of sect.entries())if(Math.abs(v/mean-1)>.2)b(`mound rim sector ${i}: ${v} against a mean of ${mean.toFixed(1)} (8 seeds)`)}
/* the phone's hero-only count keeps the same fringe round the mound (the hero zone is placed first); the tier 1 band keeps a thinner one */
{const P=measure(placeEdge(HERO_N,undefined,true)),D1=measure(placeEdge(GAME_TURF.desktop[1].edge,undefined,true));
  if(Math.abs(P.mound-R.mound)>1e-9)b('hero-only count has another mound fringe');if(!(D1.arc>=5))b(`tier 1 arc rim ${D1.arc.toFixed(1)} roots per m`)}
/* chalk stays clear: no root within 5 cm of a foul line, and rimKeep still thins there while it is full at the clay line */
if(R.chalk)b(`${R.chalk} roots within 5 cm of the chalk`);
if(!(rimKeep(mx,mz+MOUND_R+.005)===1&&edgeKeep(mx,mz+MOUND_R+.005)===0))b('rimKeep does not stand at the clay line where edgeKeep thins');
if(rimKeep(mx,mz)!==0||!(rimKeep(40,-40.2)<.3)||rimKeep(40,-40.03)!==0||rimKeep(40,-42)!==1)b('rimKeep on clay, on or beside the chalk (foul line at 40, -40)');
/* rimPull: straight to u metres short of the clay, only from grass within RIM.REACH */
{const p=rimPull(mx+MOUND_R+.5,mz,.02),q=rimPull(mx,mz+MOUND_R+.3,.05);
  if(!p||Math.abs(p[0]-(mx+MOUND_R+.02))>1e-6||Math.abs(p[1]-mz)>1e-6)b(`rimPull along x gives ${p}`);if(!q||Math.abs(q[1]-(mz+MOUND_R+.05))>1e-6)b(`rimPull along z gives ${q}`);
  if(rimPull(mx,mz,.02)!==null||rimPull(mx+MOUND_R+RIM.REACH+.1,mz,.02)!==null)b('rimPull from the clay or from beyond its reach')}
/* rim = false: part 11's scatter, value for value (a checksum taken before this part). The seventh float, the ground colour under the
   tuft (tuftGround), is left out: it follows the field paint (FIELD_COL, #1618), not the placement; so is the fourth, the height (#1669,
   tests/turf_mow.check.mjs owns it). */
{let s=0,j=0;for(let i=0;i<old.length;i++){if(i%F===6||i%F===3)continue;s=(s+Math.round(old[i]*1e4)*(j++%97+1))%2147483647}
  if(old.length!==n0*F||s!==OLD_SUM)b(`placeEdge without rim changed (checksum ${s})`)}
/* wiring: the game passes the lip switch, the mesh places with the rim and raises the edge layer by LIP.H */
const game=readFileSync(path.join(ROOT,'render/game.js'),'utf8'),tm=readFileSync(path.join(ROOT,'render/park_looks/turf_mesh.js'),'utf8');
for(const [src,re,msg] of [[game,/realTurf\(\{[^}]*lip:!OFF\.has\('lip'\)/,'game.js: realTurf does not get the lip switch'],[tm,/placeEdge\(EDGE_MAX\[[^\]]*\], undefined, lip\)/,'turf_mesh.js: the edge layer is not placed with the rim'],
  [tm,/if \(lip && L === EDGE\) mesh\.position\.y = LIP\.H;/,'turf_mesh.js: the edge layer is not raised onto the turf top']])if(!re.test(src))b(msg);
if(!(LIP.H>0&&RIM.W<=.1&&RIM.SHARE>0&&RIM.SHARE<.5))b('RIM / LIP numbers out of range');
if(bad.length){console.error('lip_tufts.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`lip_tufts.check ok (roots per m in the last ${RIM.W*100} cm: mound ${R.mound.toFixed(1)}, square ${R.sq.toFixed(1)}, arc ${R.arc.toFixed(1)}; was ${O.mound.toFixed(1)}; ${R.over.toFixed(1)} per m hang over the mound line)`);
