/* render/props/dugout.js: both dugouts (#215: home round 0, the proof object; road round 1). Polish rounds edit only this file (#237: render/pbr.js is read-only, new materials live here; round notes in this header and on the #215 board).
 * Field-level dugout set into the front of the foul-line stand: raised concrete floor with steps in the opening, low front wall with a
 * padded rail cap and a galvanised lean rail, back wall with a pad band, wooden bench, bat rack, helmet shelf, corrugated roof underside
 * with lamp strips, roof fascia in the home team's trim colour (same colour inputs as #203's PARKS: pad, trim).
 * Local frame: x along the foul line, +x toward home plate on either side (the road side is built mirrored, so its bat rack is at the
 * plate end too), z away from the field (front face at z 0, the point where players leave the field), y up.
 * Road dugout (round 1): the same shell plus what a visiting bench carries in: a water cooler on a stand with a cup tube, a stack of
 * equipment bags and a ball bucket at the steps, towels on the rail. (#1676 part 9: the water cooler moved out of the road gear: both dugouts have one.)
 * Round 0 sizes: everything fits between the line point game.js uses as the dugout (14.1 m off the line) and the stand front (15.9 m).
 * Round 2 (both dugouts, owner's "interior too dark, pores too coarse, hot fascia, gear does not read"): back and side walls painted a pale
 * cream inside (painted block) with the lamp spill baked as a faint emissive that fades down the wall, raw concrete only outside, cast
 * concrete at a 1 m tile (pores 2 cm, not 4), a matte fascia (was a near-mirror stripe), lamp strips in galvanised housings, yellow step
 * nosings, team jackets on hooks above the pad band (neutral grey on the road side), helmets in the full trim colour, gloves and towels on the bench, tracked dirt and
 * seed shells from the steps along the mat. Home and road keep the same shell; the road gear of round 1 is unchanged. */
import * as THREE from 'three/webgpu';
import {mat,box,cyl} from '../pbr.js';

export const DUG={L:14,D:1.7,H:2.25,F:.3,FRONT_H:.95,OPEN:2,WALL_T:.22,ROOF_T:.2,BENCH_H:.45,BENCH_D:.42,RAIL_H:1.25,POST_GAP:2.3,LAMPS:4,LAMP_GLOW:2.4,SPILL:.16,JACKETS:7,GLOVES:4};
/* road extras: cooler (radius, height, stand height), bags (count), towels (count) */
export const ROAD={COOL_R:.2,COOL_H:.48,STAND_H:.55,BAGS:4,TOWELS:3};

/* o: {x, z: the dugout point game.js uses, colors: {pad (css), trim (int)}, name (default 'homeDugout'), road (adds the visitors' gear)}
   -> THREE.Group standing there. Local x is mirrored on the +x (first-base) side so +x always points at home plate. */
export function buildDugout(o){const {L,D,H,F,FRONT_H,OPEN,WALL_T,ROOF_T,BENCH_H,BENCH_D,RAIL_H,POST_GAP,LAMPS,LAMP_GLOW,SPILL,JACKETS,GLOVES}=DUG;
  const g=new THREE.Group();g.name='prop:'+(o.name||'homeDugout');g.position.set(o.x,0,o.z);g.rotation.y=Math.sign(o.x||-1)*Math.PI/4;
  const hand=(o.x||-1)<0?1:-1;
  const add=(geo,m,x,y,z,ry=0)=>{const ms=new THREE.Mesh(geo,m);ms.position.set(hand*x,y,z);ms.rotation.y=hand*ry;ms.castShadow=ms.receiveShadow=true;g.add(ms);return ms};
  const conc=mat('concrete'),steel=mat('paintedSteel'),galv=mat('galvSteel'),wood=mat('wood'),deck=mat('paintedSteel',{relief:'ribbed',color:0x3a4252}),
    mat_=mat('rubber'),T=m=>m.userData.tileM,C1=()=>1;/* C1: cast concrete at a 1 m tile (round 2: round 0's 2 m tile made 4 cm pores) */
  const pad=mat('vinylPad').clone(),trim=mat('paintedSteel',{relief:'plain',rough:.78,metal:.05}).clone(),shell=mat('gloss').clone();
  /* round 2: painted block inside (pale cream, the lamp spill baked in as a faint warm emissive), yellow safety nosing, dirt tracked in */
  const paint=mat('concrete',{relief:'plain',color:0xcfc8b6,rough:.85,emissive:0xfff0d0,emissiveIntensity:SPILL}),
    nose=mat('paintedSteel',{relief:'plain',color:0xd9b21c,rough:.7,metal:.05}),dirt=mat('dirt',{color:0x7c5f42}),
    jacket=mat('vinylPad',{relief:'woven',rough:.9}).clone(),towel=mat('vinylPad',{relief:'woven',color:0xece8de,rough:.95}),
    glove=mat('leather',{color:0x8a5a2e}),seed=new THREE.MeshStandardMaterial({color:0x2b2622,roughness:.9});
  const lamp=new THREE.MeshStandardMaterial({color:0xfff6e0,emissive:0xfff3d6,emissiveIntensity:LAMP_GLOW,roughness:.4});
  /* floor slab, rubber mat along the bench, steps in the opening */
  add(box(L,F,D-WALL_T,C1()),conc,0,F/2,WALL_T+(D-WALL_T)/2);
  add(box(L-1,.012,.9,T(mat_)),mat_,0,F+.006,D-.12-BENCH_D-.5);
  add(box(OPEN,F/2,.38,C1()),conc,0,F/4,-.19);add(box(OPEN,F,WALL_T,C1()),conc,0,F/2,WALL_T/2);
  add(box(OPEN,.012,.06),nose,0,F/2+.006,-.35);add(box(OPEN,.012,.06),nose,0,F+.006,.03);/* nosings on both treads */
  /* dirt tracked in over the steps and along the mat, seed shells by the bench */
  add(box(OPEN-.5,.006,.3,T(dirt)),dirt,0,F/2+.003,-.18);add(box(OPEN+.6,.006,.7,T(dirt)),dirt,0,F+.004,WALL_T+.4);
  {const sg=new THREE.BoxGeometry(.012,.004,.006);for(let i=0;i<60;i++){const h1=(Math.sin(i*12.9898)*43758.5453)%1,h2=(Math.sin(i*78.233)*12543.21)%1;
    add(sg,seed,(h1)*(L/2-1.2),F+.003,D-.12-BENCH_D-.15-Math.abs(h2)*.5,i)}}
  /* front wall in two pieces either side of the opening, padded cap on top */
  const fw=(L-OPEN)/2;for(const s of [-1,1]){const cx=s*(OPEN/2+fw/2);
    add(box(fw,FRONT_H,WALL_T,C1()),conc,cx,FRONT_H/2,WALL_T/2);add(box(fw+.04,.14,WALL_T+.1,T(pad)),pad,cx,FRONT_H+.07,WALL_T/2)}
  /* back wall, pad band behind the bench, side walls */
  add(box(L,H,.12,C1()),conc,0,H/2,D-.06);add(box(L-2*WALL_T,H-F,.01,T(paint)),paint,0,F+(H-F)/2,D-.125);
  add(box(L-.4,.75,.06,T(pad)),pad,0,F+BENCH_H+.45,D-.15);
  for(const s of [-1,1]){add(box(WALL_T,H,D,C1()),conc,s*(L/2-WALL_T/2),H/2,D/2);add(box(.01,H-F,D-WALL_T-.13),paint,s*(L/2-WALL_T-.005),F+(H-F)/2,WALL_T+(D-WALL_T-.13)/2)}
  /* roof: corrugated steel underside, concrete top, fascia in the team trim colour, lamp strips under the front edge */
  add(box(L+.3,ROOF_T,D+.35,T(deck)),deck,0,H+ROOF_T/2,D/2-.17);
  add(box(L+.3,.06,D+.35,T(conc)),conc,0,H+ROOF_T+.03,D/2-.17);/* roof top: concrete, the ribs only show from below */
  add(box(L+.34,.34,.06,T(trim)),trim,0,H+.07,-.37);
  for(let i=0;i<LAMPS;i++){const lx=-L/2+L*(i+.5)/LAMPS;add(box(1.3,.07,.16,T(galv)),galv,lx,H-.035,.35);add(new THREE.BoxGeometry(1.2,.012,.1),lamp,lx,H-.076,.35)}
  /* galvanised lean rail on the front wall: posts and a top pipe on each side of the opening */
  for(const s of [-1,1]){const x0=s*OPEN/2,x1=s*(L/2-WALL_T),n=Math.max(1,Math.round(Math.abs(x1-x0)/POST_GAP));
    for(let i=0;i<=n;i++)add(cyl(.025,.025,RAIL_H-FRONT_H,8,T(galv)),galv,x0+(x1-x0)*i/n,FRONT_H+(RAIL_H-FRONT_H)/2,WALL_T/2);
    const p=add(cyl(.03,.03,Math.abs(x1-x0),10,T(galv)),galv,(x0+x1)/2,RAIL_H,WALL_T/2);p.rotation.z=Math.PI/2}
  /* bench: three wooden slats on steel legs along the back wall */
  const bz=D-.12-BENCH_D/2;for(let i=0;i<3;i++)add(box(L-1.2,.04,BENCH_D/3-.015,T(wood)),wood,0,F+BENCH_H,bz-BENCH_D/3+i*BENCH_D/3);
  for(let x=-(L-1.4)/2;x<=(L-1.4)/2+1e-6;x+=(L-1.4)/5)add(box(.05,BENCH_H-.02,BENCH_D-.06,T(steel)),steel,x,F+(BENCH_H-.02)/2,bz);
  /* bat rack at the home-plate end: a wooden rack with slots and bats standing in it */
  const rx=L/2-WALL_T-.75;add(box(1.2,.9,.28,T(wood)),wood,rx,F+.45,D-.12-.14);add(box(1.2,.04,.3,T(wood)),wood,rx,F+.92,D-.12-.38);
  const bat=mat('wood',{color:0xc8a070,rough:.35});
  for(let i=0;i<7;i++){const b=add(cyl(.033,.012,.84,10,T(bat)),bat,rx-.5+i*.165,F+.42+.12,D-.12-.38);b.rotation.x=-.18+.03*(i%3)}
  /* helmet shelf at the other end: steel cubbies, a helmet in each */
  const hx=-(L/2-WALL_T-.8),HZ=D-.12-.17;add(box(1.4,1.1,.34,T(steel)),steel,hx,F+BENCH_H+.85,HZ);
  const hg=new THREE.SphereGeometry(.13,16,10,0,Math.PI*2,0,Math.PI*.55),brim=new THREE.BoxGeometry(.17,.015,.08);
  for(let r=0;r<2;r++)for(let c=0;c<4;c++){const x=hx-.525+c*.35,y=F+BENCH_H+.45+r*.5;add(box(.32,.02,.32,T(steel)),steel,x,y,HZ-.02);
    add(hg,shell,x,y+.01,HZ-.06);add(brim,shell,x,y+.02,HZ-.2)}
  /* team jackets on hooks above the pad band (centre run of the bench), hanging slightly askew */
  for(let i=0;i<JACKETS;i++){const jx=-L/2+3.2+i*(L-6.4)/(JACKETS-1);add(cyl(.012,.012,.08,6,T(galv)),galv,jx,F+BENCH_H+1.32,D-.16).rotation.x=Math.PI/2;
    const j=add(box(.46,.62,.07,T(jacket)),jacket,jx,F+BENCH_H+1.02,D-.2,.04*Math.sin(i*2.1));j.rotation.z=.05*Math.sin(i*3.7);
    add(box(.12,.5,.07,T(jacket)),jacket,jx+.26*(i%2?1:-1),F+BENCH_H+1.0,D-.21)}
  /* gloves and folded towels on the bench, so the bench reads as used from the field */
  for(let i=0;i<GLOVES;i++){const gx=-L/2+2.4+i*2.6+.3*Math.sin(i);add(new THREE.SphereGeometry(.12,10,6,0,Math.PI*2,0,Math.PI*.5),glove,gx,F+BENCH_H+.02,D-.12-BENCH_D/2,i*.7).scale.set(1,.55,1.25);
    add(box(.32,.04,.24,T(towel)),towel,gx+1.1,F+BENCH_H+.04,D-.12-BENCH_D/2+.03,.2*Math.sin(i*5))}
  cooler(add);if(o.road)roadGear(add,shell);
  /* colours from the home park (pad = vinyl, trim = fascia and helmets); called again when the park changes */
  g.userData.recolor=P=>{if(!P)return;pad.color.set(P.pad);const c=new THREE.Color(P.trim);trim.color.copy(c);shell.color.copy(c).multiplyScalar(.9);if(o.road)jacket.color.set(0x2c3038);else jacket.color.copy(c).multiplyScalar(.75)};/* visitors' jackets stay neutral, like their gear */
  g.userData.recolor(o.colors);return g}

/* water cooler (#1676 part 9: both dugouts, not only the visitors'): a steel stand against the front wall at the outfield end of the room, clear of the rail
   spots (rail.js RAIL_X -4.2 .. 1.2), the steps and the bench gear: tapered body, white lid, tap, a cup tube on the wall beside it, a bin of cups under it */
export const COOLER={X:-(DUG.L/2-1.1)};
function cooler(add){const {F,WALL_T,FRONT_H}=DUG,{COOL_R,COOL_H,STAND_H}=ROAD,T=m=>m.userData.tileM;
  const steel=mat('paintedSteel'),galv=mat('galvSteel'),cool=mat('gloss',{color:0xd8641e,rough:.3}),lid=mat('gloss',{color:0xe9e6df,rough:.35}),bucket=mat('rubber',{color:0x2a2d33});
  const cx=COOLER.X,cz=WALL_T+COOL_R+.08,top=F+STAND_H;
  add(box(.5,.03,.5,T(steel)),steel,cx,top-.015,cz);
  for(const [a,b] of [[-1,-1],[1,-1],[-1,1],[1,1]])add(cyl(.015,.015,STAND_H-.03,6,T(galv)),galv,cx+a*.22,F+(STAND_H-.03)/2,cz+b*.22);
  add(cyl(COOL_R,COOL_R*.92,COOL_H,20,T(cool)),cool,cx,top+COOL_H/2,cz);
  add(cyl(COOL_R*1.03,COOL_R*1.03,.07,20,T(lid)),lid,cx,top+COOL_H+.035,cz);
  add(cyl(COOL_R*.3,COOL_R*.3,.03,10,T(lid)),lid,cx,top+COOL_H+.085,cz);
  const tap=add(cyl(.018,.018,.07,8,T(lid)),lid,cx,top+.07,cz+COOL_R+.03);tap.rotation.x=Math.PI/2;
  add(cyl(.045,.045,.45,10,T(lid)),lid,cx-.42,F+FRONT_H-.3,WALL_T+.05);
  add(cyl(.12,.1,.28,12,T(bucket)),bucket,cx-.42,F+.14,WALL_T+.16)}

/* the visitors' gear (road dugout round 1): shapes first; colours stay neutral so nothing reads as a team the park does not know */
function roadGear(add,shell){const {L,D,F,OPEN,WALL_T,FRONT_H,BENCH_D}=DUG,{BAGS,TOWELS}=ROAD,T=m=>m.userData.tileM;
  const steel=mat('paintedSteel'),galv=mat('galvSteel'),cool=mat('gloss',{color:0xd8641e,rough:.3}),lid=mat('gloss',{color:0xe9e6df,rough:.35}),
    bag=mat('leather',{color:0x22252b,rough:.7}),cloth=mat('vinylPad',{relief:'woven',color:0xe8e4da,rough:.95}),bucket=mat('rubber',{color:0x2a2d33});
  /* equipment bags stacked on the floor on the plate side of the steps, a ball bucket in front of them */
  for(let i=0;i<BAGS;i++){const lw=.95-.1*(i%2),x=OPEN/2+.65+(i%2)*.12,y=F+.13+Math.floor(i/2)*.25,z=WALL_T+.32+(i>1?.02:0)+(i%2)*.36;
    add(box(lw,.26,.34,T(bag)),bag,x,y,z,(i%2?.06:-.04));add(cyl(.02,.02,lw*.8,6,T(steel)),steel,x,y+.135,z).rotation.z=Math.PI/2}
  add(cyl(.16,.14,.36,14,T(bucket)),bucket,OPEN/2+1.55,F+.18,WALL_T+.3);
  const ball=new THREE.SphereGeometry(.037,8,6);for(let i=0;i<9;i++)add(ball,lid,OPEN/2+1.55+.1*Math.cos(i*2.4)*(i%3)/2,F+.37+.02*(i%2),WALL_T+.3+.1*Math.sin(i*2.4)*(i%3)/2);
  /* towels hung over the lean rail: a folded flat panel each side of the pipe */
  for(let i=0;i<TOWELS;i++){const x=OPEN/2+2.4+i*1.5;for(const s of [-1,1]){const t=add(box(.38,.42,.012,T(cloth)),cloth,x,DUG.RAIL_H-.2,WALL_T/2+s*.035);t.rotation.x=s*.08}}
  /* the bench end nearest the plate gets a second helmet on the bench, a visitor's spare */
  const hg=new THREE.SphereGeometry(.13,16,10,0,Math.PI*2,0,Math.PI*.55);add(hg,shell,L/2-2.2,F+DUG.BENCH_H+.03,D-.12-BENCH_D/2)}

/* slot descriptors (#237): dugout(1) in game.js is where the home side leaves the field, dugout(0) the road side (first base):
   same shell mirrored, plus the visitors' gear. The cheap dugouts of the other tiers (render/dugout_lite.js, game.js, meshes named old:dugout, #313) are what max hides. */
export const PROPS=[
  {name:'homeDugout',build:c=>{const [x,z]=c.dugout(1);return buildDugout({x,z,colors:c.park()})},old:c=>c.old('dugout')},
  {name:'roadDugout',build:c=>{const [x,z]=c.dugout(0);return buildDugout({x,z,colors:c.park(),name:'roadDugout',road:true})},old:c=>c.old('dugout')},
];
