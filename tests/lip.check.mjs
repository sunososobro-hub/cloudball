/* #1619 part 1: the grass/clay edge as a step (render/park_looks/turf.js LIP, lipShift, lipKind, lipFloor; mirrored in TSL by
 * ground_vary.js fieldCrisp). Plain Node. Checks the cut face shows only from the clay side and is as wide as a LIP.H step looks from
 * that eye, the turf hides clay from the grass side, an overhead eye gives the flat layout back, the line is tidy (no jitter along the
 * mound circle), the seam is dark, the ridge lighter, and a far camera keeps a pixel-wide seam that fades instead of growing. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {LIP,lipShift,lipKind,lipFloor,fieldInfield,fieldKind} from '../render/park_looks/turf.js';
import {MOUND_C,MOUND_R,TRACK_R} from '../render/park_looks/tour.js';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),bad=[],b=m=>bad.push(m);
const STEP=.001,[mx,mz]=MOUND_C;/* #1670 part 3: the mound circle's own centre */
/* walk the line x = mx across the mound circle (clay inside MOUND_R) and measure each kind, metres */
function scan(eye,z0,z1){const n={grass:0,wall:0,clay:0};let first=null;for(let z=z0;z<z1;z+=STEP){const k=lipKind(mx,z,eye);n[k]+=STEP;if(k==='clay'&&first===null)first=z}return {...n,first}}
/* low infield camera on the plate side (+z): the far edge of the mound (z = mz - R) is seen from the clay side, the near edge from the grass side */
const eye=[0,3,6],far=mz-MOUND_R,near=mz+MOUND_R;
const sFar=scan(eye,far-1,far+.5),want=Math.hypot(...lipShift(mx,far,eye));
if(!(want>.1&&want<LIP.SHIFT_MAX))b(`test eye gives no usable step (shift ${want.toFixed(3)} m)`);
if(Math.abs(sFar.wall-want)>.01)b(`cut face from the clay side is ${sFar.wall.toFixed(3)} m, a ${LIP.H} m step looks ${want.toFixed(3)} m`);
if(Math.abs(sFar.first-far)>2*STEP)b(`clay floor starts at ${sFar.first.toFixed(3)}, the edge is at ${far.toFixed(3)}`);
const sNear=scan(eye,near-1,near+.5),hid=Math.hypot(...lipShift(mx,near,eye));
if(sNear.wall>STEP)b(`cut face seen from the grass side (${sNear.wall.toFixed(3)} m)`);
if(Math.abs((1-sNear.clay)-hid)>.01)b(`turf hides ${(1-sNear.clay).toFixed(3)} m of clay from the grass side, expected ${hid.toFixed(3)}`);
/* a lower eye sees a wider face, never wider than SHIFT_MAX; the shift never points away from the eye */
const wide=scan([0,.2,6],far-1,far+.5).wall;if(!(wide>sFar.wall&&wide<=LIP.SHIFT_MAX+2*STEP))b(`ground-level eye: face ${wide.toFixed(3)} m (cap ${LIP.SHIFT_MAX})`);
for(const e of [[0,16,-112],[40,8,10],[-30,1.2,-5]]){const [sx,sz]=lipShift(5,-20,e);if(sx*(e[0]-5)+sz*(e[2]+20)<=0)b('shift points away from the eye');if(Math.hypot(sx,sz)>LIP.SHIFT_MAX+1e-9)b('shift over the cap')}
/* overhead eye: the flat layout (no face wider than 2 mm anywhere on a grid over the infield) */
{let n=0,w=0;for(let x=-32;x<=32;x+=.37)for(let z=-50;z<=6;z+=.37){const top=[x,60,z],k=lipKind(x,z,top);n++;if(k==='wall')w++;else if((k==='clay')!==(fieldInfield(x,z)>0))b(`overhead kind differs from the layout at ${x.toFixed(2)}, ${z.toFixed(2)}`)}
  if(w)b(`overhead eye sees the cut face at ${w} of ${n} points`)}
/* tidy line: seen from the centre-field camera, the first clay along every radius of the mound circle sits on one smooth curve
   (neighbouring radii differ by under 2 cm over 2 degrees: no ragged jitter) */
{const cf=[1.6,16,-112];let prev=null,worst=0;for(let a=0;a<360;a+=2){const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);let r=MOUND_R+.6;
    while(r>MOUND_R-.6&&lipKind(mx+c*r,mz+s*r,cf)!=='clay')r-=STEP;if(prev!==null)worst=Math.max(worst,Math.abs(r-prev));prev=r}
  if(worst>.02)b(`edge jumps ${worst.toFixed(3)} m between neighbouring radii`)}
/* kinds agree with the crisp layout away from the edge */
if(lipKind(mx,mz,eye)!=='clay'||fieldKind(mx,mz)!=='dirt')b('mound centre is not clay');if(lipKind(0,-10,eye)!=='grass')b('infield grass is not grass');
/* part 3: the warning track's grass edge steps too. Along x = 0 the track starts at z = -TRACK_R: a low camera behind the wall
   sees the cut face from the track side, the plate camera sees the turf hide a strip of track. */
{const tz=-TRACK_R,cf=[0,2,-112],hp=[0,8,10];
  const run=e=>{const n={grass:0,wall:0,clay:0};for(let z=tz-.6;z<tz+.6;z+=STEP)n[lipKind(0,z,e)]+=STEP;return n};
  const a=run(cf),fa=Math.hypot(...lipShift(0,tz,cf));if(!(fa>.01))b(`track test eye gives no step (${fa})`);
  if(Math.abs(a.wall-fa)>.01)b(`track cut face from behind the wall ${a.wall.toFixed(3)} m, expected ${fa.toFixed(3)}`);
  const h=run(hp),fh=Math.hypot(...lipShift(0,tz,hp));if(h.wall>STEP)b(`track cut face seen from the plate side (${h.wall.toFixed(3)} m)`);
  if(Math.abs((.6-h.clay)-fh)>.01)b(`turf hides ${(.6-h.clay).toFixed(3)} m of track from the plate, expected ${fh.toFixed(3)}`);
  if(lipKind(0,-108,hp)!=='clay'||fieldKind(0,-108)!=='track')b('mid track is not clay')}
/* clay floor: dark at the turf, lighter than plain on the ridge, plain beyond; monotone seam */
const f0=lipFloor(0),fR=lipFloor(LIP.SEAM+.02),fFar=lipFloor(LIP.SEAM+LIP.RIDGE+.05);
if(Math.abs(f0-(1-LIP.SHADOW))>1e-9)b(`seam at the turf ${f0}`);if(!(fR>1&&fR<=1+LIP.DRY))b(`ridge ${fR}`);if(Math.abs(fFar-1)>1e-9)b(`plain clay ${fFar}`);
for(let i=0;i<10;i++){const d=LIP.SEAM*i/10;if(lipFloor(d+LIP.SEAM/10)<lipFloor(d))b(`seam not monotone at ${d.toFixed(3)}`)}
/* far camera: the seam is LIP.PX pixels wide, and fades (never a wide dark band) once a pixel covers more ground than MAX_M */
if(!(lipFloor(.1,.16)<.95))b('seam thinner than a pixel at 16 cm per pixel');if(!(lipFloor(0,2)>.9))b(`seam still dark at 2 m per pixel (${lipFloor(0,2).toFixed(3)})`);
/* wiring: fieldCrisp takes the lip, game.js passes the switch and adds the tilt to the ground normal */
const game=readFileSync(path.join(ROOT,'render/game.js'),'utf8'),gv=readFileSync(path.join(ROOT,'render/park_looks/ground_vary.js'),'utf8');
for(const [src,re,msg] of [[game,/fieldCrisp\(w,base\.rgb,!OFF\.has\('lip'\)\)/,'game.js: no ?off=lip switch on fieldCrisp'],[game,/F&&F\.tilt\)/,'game.js: lip tilt not passed to the ground build'],
  [game,/vec4\(lipTilt,0\)/,'game.js: lip tilt not added to the ground normal'],[gv,/export function fieldCrisp\(p, map, lip = false\)/,'ground_vary.js: fieldCrisp has no lip argument'],
  [gv,/const dQ = clayAt\(q\)/,'ground_vary.js: the lip does not read the track (clayAt)'],
  [gv,/LIP\.H\b[\s\S]*LIP\.SHIFT_MAX[\s\S]*LIP\.SEAM[\s\S]*LIP\.SHADOW[\s\S]*LIP\.WALL\b/,'ground_vary.js does not use the turf.js LIP constants']])if(!re.test(src))b(msg);
if(/Math\.random|Date\.now|new Date/.test(gv))b('ground_vary.js uses Math.random or Date');
if(bad.length){console.error('lip.check FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`lip.check ok (face ${sFar.wall.toFixed(3)} m from the clay side, ${hid.toFixed(3)} m of clay hidden from the grass side, seam x${f0.toFixed(2)})`);
