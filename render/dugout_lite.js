/* render/dugout_lite.js: the cheap dugout for the tiers that do not draw render/props/dugout.js (#313, phone / non-max).
 * Pure data, no three.js: game.js turns each part into one unlit-cheap box mesh named 'old:dugout' (props/index.js hides them while max is on,
 * so max keeps the polished dugout alone). Same footprint as props/dugout.js DUG (L 14, D 1.7, H 2.25, roof L+.3 by D+.35) in the same local
 * frame: x along the foul line, z away from the field (front face at z 0), y up; the group stands at the point game.js calls dugout(t) and turns
 * sign(x)*45 degrees like the polished one. #1676 part 1: a room a viewer reads as a dugout, 18 boxes per dugout (was 4): floor slab, back wall, one end wall, roof on 4 posts, a low front wall with a padded rail cap and a 2 m opening with two steps at the home-plate end, a bench with a pad band behind it, bat rack, helmet shelf with helmets, a water cooler. No textures, no PBR.
 * #1676 part 2 (the rendered frame of part 1 still read as one flat beige wall with blue stripes: these boxes take no shadow, so the inside was as bright as the
 * sunlit front wall): the parts under the roof carry a baked shade (LITE.SHADE; gear and pads LITE.GEAR_SHADE so their colour still reads), a roof fascia in the
 * team colour marks the roof edge, and the pad parts (`pad: 1`: rail cap, pad band, helmets, fascia) take o.pad = the colour of the team that sits there.
 * game.js draws two meshes per dugout (shell with vertex colours + pads), 19 boxes, 228 triangles. */
/* L, D, H repeat props/dugout.js DUG (that file imports three, so a plain Node check cannot load it; tests/dugout_lite.check.mjs compares them). */
export const LITE={L:14,D:1.7,H:2.25,WALL_T:.22,BACK_T:.12,ROOF_T:.2,ROOF_OVER_X:.3,ROOF_OVER_Z:.35,WALL:0x9a9890,ROOF:0x4c5462,FLOOR:0x77746c,POST:0x5a606c,FRONT_H:.95,OPEN:2,POST_W:.14,POST_N:4,BENCH_H:.45,BENCH_D:.42,BENCH:0x8a6a45,STEP:0xb8b4a8,RACK:0x3a3f48,COOLER:0xe07a1f,PAD:0x2f4f9a,RAIL_CAP:.08,
  SHADE:.45,/* colour factor of the walls, floor and bench under the roof (open shade against the sunlit front wall, about one stop) */GEAR_SHADE:.7,/* pad band, helmets, cooler: shaded less, the team colour must still read */FASCIA_H:.3,FASCIA_T:.06};
/* hex colour x k per channel */
export const dim=(c,k)=>(Math.round((c>>16&255)*k)<<16|Math.round((c>>8&255)*k)<<8|Math.round((c&255)*k))>>>0;

/* -> {rotY, parts: [{name, w, h, d, x, y, z, color}]} (box centres in the local frame; x, z = the dugout point). Local +x points at home plate on both sides
   (props/dugout.js mirrors the same way), so the opening and the bat rack sit at the plate end. o.pad = the team colour of the rail cap, pad band and helmets. */
export function liteDugout(x,z,o){const {L,D,H,WALL_T,BACK_T,ROOF_T,ROOF_OVER_X,ROOF_OVER_Z,POST,FRONT_H,OPEN,POST_W,POST_N,BENCH_H,BENCH_D,RAIL_CAP,SHADE,GEAR_SHADE,FASCIA_H,FASCIA_T}=LITE,pad=(o&&o.pad)||LITE.PAD,hand=(x||-1)<0?1:-1;
  /* k = baked shade (1 = in the open); isPad = 1 for a part in the team colour */
  const P=(name,w,h,d,px,py,pz,color,k=1,isPad=0)=>({name,w,h,d,x:hand*px,y:py,z:pz,color:dim(color,k),shade:k,pad:isPad}),parts=[];
  const fw=L-OPEN-.2,fx=-(L/2-fw/2),bw=L-OPEN-.8,bx=-(L/2-bw/2-.1),bz=D-BACK_T-BENCH_D/2,rx=L/2-OPEN-1.4;
  parts.push(P('floor',L-2*WALL_T,.08,D,0,.04,D/2,LITE.FLOOR,SHADE),
    P('back',L,H,BACK_T,0,H/2,D-BACK_T/2,LITE.WALL,SHADE),
    P('side-',WALL_T,H,D,-(L/2-WALL_T/2),H/2,D/2,LITE.WALL,SHADE));
  for(let i=0;i<POST_N;i++){const px=-(L/2-.2)+i*(L-.4)/(POST_N-1);parts.push(P('post'+i,POST_W,H,POST_W,px,H/2,POST_W/2+.05,POST))}
  parts.push(P('roof',L+ROOF_OVER_X,ROOF_T,D+ROOF_OVER_Z,0,H+ROOF_T/2,D/2-ROOF_OVER_Z/2,LITE.ROOF),
    P('front',fw,FRONT_H,.2,fx,FRONT_H/2,.15,LITE.WALL),
    P('rail',fw,RAIL_CAP,.3,fx,FRONT_H+RAIL_CAP/2,.15,pad,1,1),
    P('fascia',L+ROOF_OVER_X,FASCIA_H,FASCIA_T,0,H+ROOF_T-FASCIA_H/2,-ROOF_OVER_Z-FASCIA_T/2,pad,1,1),
    P('step1',OPEN,.15,.4,L/2-OPEN/2-.1,.075,.25,LITE.STEP),
    P('step2',OPEN,.3,.3,L/2-OPEN/2-.1,.15,.55,LITE.STEP),
    P('bench',bw,.08,BENCH_D,bx,BENCH_H,bz,LITE.BENCH,SHADE),
    P('padband',bw,.5,.03,bx,1.3,D-BACK_T-.015,pad,GEAR_SHADE,1),
    P('rack',1.2,.9,.1,rx,.6,D-BACK_T-.05,LITE.RACK,SHADE),
    P('shelf',1.4,.05,.25,rx-1.5,1.5,D-BACK_T-.125,LITE.RACK,SHADE),
    P('helmets',1.0,.2,.2,rx-1.5,1.625,D-BACK_T-.12,pad,GEAR_SHADE,1),
    P('cooler',.35,.5,.35,-(L/2-1),.25,D-BACK_T-.2,LITE.COOLER,GEAR_SHADE));
  return{x,z,rotY:Math.sign(x||-1)*Math.PI/4,parts}}
