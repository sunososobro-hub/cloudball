/* render/park_looks/ground_vary.js (#1420 part 9): the part 4 ground variation in TSL, shared by look B1 (look_b1.js) and the game
 * ground (render/game.js, imported on demand). Moved out of look_b1.js unchanged: the TSL mirror of turf.js dirtToneRaw /
 * grassToneRaw (same hash, noise, constants; divided by GROUND_MEAN). `lod` = a uniform holding lodDist(1, fov), set per frame, so the
 * fine grain is zoom-aware (the telephoto centre-field pitch camera sees it on the mound and plate). */
import { vec2, vec3, float, dot, smoothstep, distance, cameraPosition, positionWorld, Fn, fract, floor, mod, mix, min, max, abs, length, clamp, fwidth } from 'three/tsl';
import { GROUND, GROUND_MEAN, HASH_P, FIELD_COL, FIELD_COL_WAS, STRIPE_M, STRIPE_Z0, DIAMOND_R, DIAMOND_Z, CHALK_HALF, BAGS, LIP, BOX_MARK, FOUL_START } from './turf.js';
import { WALL_R, TRACK_R, INF_C, INF_R, HOME_R, MOUND_C, MOUND_R, BAG_R } from './tour.js';

const tH21 = Fn(([q]) => { const p = fract(mod(q, HASH_P).mul(vec2(123.34, 456.21))).toVar(); p.addAssign(dot(p, p.add(45.32))); return fract(p.x.mul(p.y)); });
const tVn = Fn(([q]) => {
  const i = floor(q), f = fract(q), u = f.mul(f).mul(float(3).sub(f.mul(2)));
  const a = tH21(i), b = tH21(i.add(vec2(1, 0))), c = tH21(i.add(vec2(0, 1))), d = tH21(i.add(vec2(1, 1)));
  return a.add(b.sub(a).mul(u.x)).add(c.sub(a).mul(u.y)).add(a.sub(b).sub(c).add(d).mul(u.x).mul(u.y));
});
const tFbm = q0 => { let q = q0, s = float(0), a = .5; for (let i = 0; i < 4; i++) { s = s.add(tVn(q).mul(a)); q = q.mul(2.03).add(17); a *= .5; } return s.div(.9375); };
const swing = (amp, v) => float(1).add(v.mul(2).sub(1).mul(amp));   /* 1 + amp * (2v - 1) */

/* p = world xz; returns { dirt, grass } tone multipliers (mean 1 over the park) */
export function groundVary(p, lod) {
  const D = GROUND.dirt, G = GROUND.grass, nk = float(1).sub(smoothstep(GROUND.near[0], GROUND.near[1], distance(cameraPosition, positionWorld).mul(lod)));
  const fb = (o, sc) => tFbm(p.mul(sc).add(o));
  const dirt = swing(D.patch.amp, smoothstep(.25, .75, fb(D.patch.off, D.patch.scale)))
    .mul(float(1).sub(smoothstep(.55, .85, fb(D.damp.off, D.damp.scale)).mul(D.damp.amp)))
    .mul(swing(D.streak.amp, tFbm(vec2(p.x.mul(D.streak.scale[0]), p.y.mul(D.streak.scale[1])))))
    .mul(swing(nk.mul(D.grain.amp), tVn(p.mul(D.grain.scale[0])).mul(.5).add(tVn(p.mul(D.grain.scale[1])).mul(.5))));
  const grass = swing(G.patch.amp, smoothstep(.3, .7, fb(G.patch.off, G.patch.scale))).mul(swing(nk.mul(G.grain.amp), tVn(p.mul(G.grain.scale))));
  return { dirt: dirt.div(GROUND_MEAN.dirt), grass: grass.div(GROUND_MEAN.grass) };
}

/* ---- crisp field layout (#1420 part 10): the TSL mirror of turf.js fieldKind (same shapes and colours, signed metres > 0 inside),
 * each edge antialiased over one screen pixel (fwidth), so it stays sharp under the broadcast lens. map = the field map's colour
 * (linear, unused since the white marks are analytic too; kept in the signature for the `?off=crisp` caller). Returns { rgb, isGrass }.
 * #1619 part 1: lip = true draws the infield grass/clay edge as a step (the TSL mirror of turf.js lipShift / lipKind / lipFloor: the turf top
 * is read where the eye's ray crosses height LIP.H, so the cut face shows from the clay side and the turf hides clay from the grass side;
 * contact seam and dry ridge on the clay) and returns `tilt`, a world-space vec3 to add to the ground normal (ridge and turf roll-over).
 * Three more evaluations of the infield shape per pixel, no texture, no noise: the line stays tidy. Part 3: the warning track's grass
 * edge steps too (clay = infield shapes or track, turf.js fieldDirt); the seam and ridge darken / lighten the track paint there. */
const lin = hex => { const n = parseInt(hex.slice(1), 16); return vec3(...[n >> 16, (n >> 8) & 255, n & 255].map(c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; })); };
const aa = d => clamp(d.div(max(fwidth(d), 1e-4)).add(.5), 0, 1);
const MARK = { box: [BOX_MARK.cx, BOX_MARK.hx, BOX_MARK.half], base: .22 * Math.SQRT2 };   /* box centre x, half width, half stroke (turf.js BOX_MARK); base half-diagonal */
const box = (p, cx, cz, hx, hz) => { const q = abs(p.sub(vec2(cx, cz))).sub(vec2(hx, hz)); return length(max(q, vec2(0, 0))).add(min(max(q.x, q.y), 0)); };   /* signed, < 0 inside */
const circ = (p, cx, cz, r) => float(r).sub(length(p.sub(vec2(cx, cz))));
const sqAt = q => float(DIAMOND_R).sub(abs(q.x).add(abs(q.y.sub(DIAMOND_Z)))).mul(Math.SQRT1_2);   /* infield grass square, > 0 inside */
const dirtAt = q => {   /* turf.js dirtIn: the infield skin, home, mound and bag circles, signed metres > 0 inside */
  let d = min(circ(q, INF_C[0], INF_C[1], INF_R), sqAt(q).negate());
  d = max(d, max(circ(q, 0, 0, HOME_R), circ(q, MOUND_C[0], MOUND_C[1], MOUND_R)));
  for (const [bx, bz] of BAGS) d = max(d, circ(q, bx, bz, BAG_R));
  return d;
};
const trackAt = q => { const rq = length(q); return min(min(rq.sub(TRACK_R), float(WALL_R).sub(rq)), q.y.negate().sub(abs(q.x)).mul(Math.SQRT1_2)); };   /* turf.js fieldTrack */
const clayAt = q => max(dirtAt(q), trackAt(q));   /* turf.js fieldDirt: the lip's clay (#1619 part 3) */
let PAINT = FIELD_COL;   /* #1618: the paint fieldCrisp draws with; game.js `?off=claytone` picks the one before it (call before fieldCrisp) */
export const fieldPaint = was => { PAINT = was ? FIELD_COL_WAS : FIELD_COL; };
export function fieldCrisp(p, map, lip = false) {
  const C = PAINT, ax = abs(p.x), r = length(p), off = p.y.negate().sub(ax).mul(Math.SQRT1_2), along = ax.sub(p.y).mul(Math.SQRT1_2);
  const dirt = dirtAt(p);
  /* #1619: q = where the eye's ray to p crosses the turf top (turf.js lipShift) */
  const sh = lip ? cameraPosition.xz.sub(p).mul(min(float(LIP.H).div(max(cameraPosition.y, LIP.EYE_MIN)), 1)) : null;
  const q = lip ? p.add(sh.mul(min(float(LIP.SHIFT_MAX).div(max(length(sh), 1e-5)), 1))) : p, sq = sqAt(q);
  const fair = aa(off), track = min(min(r.sub(TRACK_R), float(WALL_R).sub(r)), off);   /* every distance stays continuous: a jump blurs over fwidth */
  const chalk = min(min(float(CHALK_HALF).sub(abs(off)), float(WALL_R).sub(along)), along.sub(FOUL_START));   /* #1668: the foul line starts on the box's front line (turf.js fieldChalk) */
  const sw = p.y.sub(STRIPE_Z0).div(STRIPE_M * 2), sd = abs(fract(sw.sub(.25)).mul(2).sub(1)).sub(.5).mul(STRIPE_M);   /* triangle wave, metres; > 0: band 0 (even) */
  const grassC = mix(lin(C.foul), mix(lin(C.stripe[1]), lin(C.stripe[0]), aa(sd)), fair.mul(aa(float(TRACK_R).sub(r))));
  const kDia = aa(sq), kTrack = aa(track), kP = aa(dirt), kChalk = aa(chalk);
  let rgb = mix(grassC, lin(C.diamond), kDia), kDirt = kP, wall = float(0), tilt = null, kT = kTrack;
  if (lip) {
    const dP = max(dirt, track), kC = aa(dP);   /* clay at p: infield or track (part 3) */
    const dQ = clayAt(q), kQ = aa(dQ), g0 = vec2(clayAt(q.add(vec2(LIP.EPS, 0))).sub(dQ), clayAt(q.add(vec2(0, LIP.EPS))).sub(dQ)), g = g0.div(max(length(g0), 1e-6));   /* g points into the clay */
    const w = max(float(LIP.SEAM), fwidth(dP).mul(LIP.PX)), k = min(float(LIP.MAX_M).div(w), 1), up = smoothstep(float(0), w, dP);
    const ridge = up.mul(float(1).sub(smoothstep(w, w.add(LIP.RIDGE), dP))).mul(k), roll = float(1).sub(kQ).mul(float(1).sub(smoothstep(0, LIP.ROLL, dQ.negate())));
    const floorC = mix(lin(C.dirt), lin(C.track), kTrack);
    kDirt = kC.mul(kQ); wall = kQ.mul(float(1).sub(kC));
    rgb = mix(rgb, floorC.mul(float(1).sub(float(1).sub(up).mul(k).mul(LIP.SHADOW))).mul(float(1).add(ridge.mul(LIP.DRY))), kDirt);
    rgb = mix(rgb, mix(mix(lin(C.dirt), lin(C.track), aa(trackAt(q))), lin(C.diamond), LIP.WALL_GRASS).mul(LIP.WALL), wall);
    kT = float(0);   /* the track is inside kDirt now (hidden where the turf overhangs it) */
    tilt = vec3(g.x, 0, g.y).mul(ridge.mul(kDirt).mul(LIP.TILT).add(roll.mul(LIP.TURF_TILT)));
  } else { rgb = mix(rgb, lin(C.dirt), kDirt); rgb = mix(rgb, lin(C.track), kTrack); }
  rgb = mix(rgb, lin(C.chalk), kChalk);
  /* the small white marks of field_tex.js, also analytic: plate, rubber, the three bases (.44 m squares at 45 deg), batter's box outlines */
  const ax2 = abs(p.x), plate = min(min(float(.22).sub(ax2), p.y.add(.22)), float(.22).sub(ax2).sub(p.y).mul(Math.SQRT1_2));
  const rub = box(p, 0, -18.425, .3, .075).negate();
  let marks = max(plate, max(rub, float(MARK.box[2]).sub(abs(box(vec2(ax2, p.y), MARK.box[0], 0, MARK.box[1], BOX_MARK.hz)))));
  for (const [bx, bz] of BAGS) marks = max(marks, float(MARK.base).sub(abs(p.x.sub(bx)).add(abs(p.y.sub(bz)))));
  const white = aa(marks).mul(float(1).sub(kChalk));
  return { rgb: mix(rgb, lin(C.chalk), white), isGrass: float(1).sub(max(max(max(kDirt, wall), kT), max(kChalk, white))), tilt };
}
