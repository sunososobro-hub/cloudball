/* render/park_looks/ground_relief.js (#1566, part 2 of #1564): light-driven relief for the game ground and the stand concrete on the
 * non-max tiers (0-3; on max props/field.js and the polished props draw these surfaces). Before, tiers 0/1 had flat paint: the mowing
 * stripes were two colours that look the same from every side, the dirt was as smooth and as rough as the grass, the stands had no relief.
 *   - grass: each STRIPE_M band of fair outfield grass has its blades combed toward or away from home (the band parity of field_tex.js /
 *     turf.js STRIPE_Z0). The comb tilts the normal (LEAN) and adds a view-dependent sheen (SHEEN): a band looks lighter when its blades
 *     lean away from the eye, so the stripes change with the camera angle (they swap ends from the centre-field camera).
 *   - dirt: the render/pbr.js `dirt` relief (seeded height field -> normal + roughness images) in metres on the ground, fading with
 *     distance like the other near detail; dirt roughness is kept above grass roughness (DIRT_ROUGH vs GRASS_ROUGH).
 *   - stands: the pbr.js `cast` concrete relief (pores, form-board seams) as a bump and a roughness multiplier, triplanar in world metres.
 * The TSL builders take the TSL namespace and the pbr.js maps as arguments, so this file loads in plain Node (tests/ground_relief.check.mjs).
 * Everything is a function of world position: nothing random, nothing downloaded. `?off=relief` = the ground and stands before #1566. */
import { STRIPE_M, STRIPE_Z0, DIAMOND_R, DIAMOND_Z } from './turf.js';
import { TRACK_R } from './tour.js';

export const RELIEF = {
  LEAN: .2,              /* horizontal tilt of the grass normal toward the comb direction */
  SHEEN: .12,            /* how much lighter (darker) a band looks when its blades lean straight away from (toward) the eye */
  DIRT_N: .35,           /* strength of the pbr.js dirt relief normal (world tilt per unit of decoded normal) */
  NEAR: [25, 70],        /* metres from the eye over which the dirt grain fades out (was game.js's #132 range before #1614 moved that to 40..110 m; kept: no ringing far away) */
  GRASS_ROUGH: [.78, .9],/* grass roughness clamp after the comb */
  DIRT_ROUGH: [.93, 1],  /* dirt roughness clamp: always above grass */
  STAND_TILE_M: 2,       /* one cast-concrete tile = 2 m of stand */
  STAND_BUMP: .5,        /* bump scale of the stand concrete */
};

/* ---- plain JS (the same rules as the TSL below; the check runs these) ---- */
/* band parity of world z: 0 = even band (the lighter paint in field_tex.js), 1 = odd */
export const stripeBand = z => { const b = Math.floor((z - STRIPE_Z0) / STRIPE_M); return ((b % 2) + 2) % 2; };
/* the comb direction on the ground (x, z): even bands lean toward -z (away from home plate), odd bands toward +z */
export const combDir = z => stripeBand(z) === 0 ? [0, -1] : [0, 1];
/* striped (fair outfield) grass: fair territory, inside the warning track, outside the infield diamond square */
export const isStriped = (x, z) => Math.abs(x) < -z && Math.hypot(x, z) < TRACK_R && Math.abs(x) + Math.abs(z - DIAMOND_Z) > DIAMOND_R;
/* sheen multiplier at ground point (x, z) seen from eye [ex, ey, ez] on striped grass */
export function sheenAt(x, z, eye) {
  if (!isStriped(x, z)) return 1;
  const dx = x - eye[0], dy = -eye[1], dz = z - eye[2], l = Math.max(Math.hypot(dx, dy, dz), 1e-3), [cx, cz] = combDir(z);
  return 1 + (cx * dx + cz * dz) / l * RELIEF.SHEEN;
}

/* ---- TSL ---- */
/* T = three/tsl namespace; w = world xz node; isGrass = 0..1 node; maps = pbr.js reliefMaps('dirt').
   Returns {sheen, tilt (world vec3), rough(r0) -> roughness node}. */
export function groundRelief(T, { w, isGrass, maps }) {
  const { vec2, vec3, float, floor, fract, abs, length, step, max, min, dot, mix, smoothstep, clamp, texture, positionWorld, cameraPosition } = T;
  const x = w.x, z = w.y, ax = abs(x);
  const striped = step(ax, z.negate()).mul(step(length(w), TRACK_R)).mul(step(DIAMOND_R, ax.add(abs(z.sub(DIAMOND_Z))))).mul(isGrass);
  const band = fract(floor(z.sub(STRIPE_Z0).div(STRIPE_M)).mul(.5)).mul(2);/* 0 even, 1 odd (also below zero) */
  const lean = vec2(0, band.mul(2).sub(1));/* even -> (0, -1), odd -> (0, 1) */
  const d = positionWorld.sub(cameraPosition), dh = d.xz.div(max(length(d), 1e-3));
  const sheen = float(1).add(dot(lean, dh).mul(RELIEF.SHEEN).mul(striped));
  const dirt = float(1).sub(isGrass), near = float(1).sub(smoothstep(RELIEF.NEAR[0], RELIEF.NEAR[1], length(d)));
  const uv = w.div(maps.m), n = texture(maps.nm, uv).rgb.mul(2).sub(1), rm = texture(maps.rm, uv).g.div(maps.rmMean);
  const tilt = vec3(lean.x, 0, lean.y).mul(striped.mul(RELIEF.LEAN)).add(vec3(n.x, 0, n.y.negate()).mul(dirt.mul(near).mul(RELIEF.DIRT_N)));
  const rough = r0 => mix(clamp(r0.mul(.92), ...RELIEF.GRASS_ROUGH), clamp(r0.mul(mix(float(1), rm, near)).add(.04), ...RELIEF.DIRT_ROUGH), dirt);
  return { sheen, tilt, rough };
}

/* stand concrete: maps = pbr.js reliefMaps('cast'). Returns {normal (view-space node), rough(r0) -> node}.
   Bump from the screen derivatives of the triplanar height (Mikkelsen, "Bump Mapping Unparametrized Surfaces on the GPU", listing 2). */
export function standRelief(T, { maps }) {
  const { triplanarTexture, texture, float, vec2, dFdx, dFdy, cross, dot, abs, sign, normalize, positionWorld, normalWorld, positionView, normalView } = T;
  const s = float(1 / RELIEF.STAND_TILE_M), tri = t => triplanarTexture(texture(t), null, null, s, positionWorld, normalWorld);
  const h = tri(maps.ao).r, dH = vec2(dFdx(h), dFdy(h)).mul(RELIEF.STAND_BUMP);
  const sx = normalize(dFdx(positionView)), sy = normalize(dFdy(positionView)), n = normalView, R1 = cross(sy, n), R2 = cross(n, sx), det = dot(sx, R1);
  const normal = normalize(abs(det).mul(n).sub(sign(det).mul(R1.mul(dH.x).add(R2.mul(dH.y)))));
  return { normal, rough: r0 => r0.mul(tri(maps.rm).g.div(maps.rmMean)) };
}
