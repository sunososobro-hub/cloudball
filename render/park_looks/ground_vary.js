/* render/park_looks/ground_vary.js (#1420 part 9): the part 4 ground variation in TSL, shared by look B1 (look_b1.js) and the game
 * ground (render/game.js, imported on demand). Moved out of look_b1.js unchanged: the TSL mirror of turf.js dirtToneRaw /
 * grassToneRaw (same hash, noise, constants; divided by GROUND_MEAN). `lod` = a uniform holding lodDist(1, fov), set per frame, so the
 * fine grain is zoom-aware (the telephoto centre-field pitch camera sees it on the mound and plate). */
import { vec2, float, dot, smoothstep, distance, cameraPosition, positionWorld, Fn, fract, floor, mod } from 'three/tsl';
import { GROUND, GROUND_MEAN, HASH_P } from './turf.js';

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
