/* render/park_looks/tour.js: the pure part of the #1056 park look preview (park.html). No three.js, no DOM (plain Node check:
 * tests/park_looks.check.mjs). The camera tour, the field layout test the grass uses, the blade scatter and the blade budget.
 * Look A (play.html under its entry card) drifts with render/intro_cam.js; look B1 uses the same shot, so they compare 1:1.
 * `cam=low` (B1 only) is an eye-height drift over the third-base grass, to see the turf and the blades up close.
 * `cam=cf` (B1 only, #1420 hero shot) is the game's centre-field pitch camera (render/game.js camera list: 1.6, 16, -112, fov 5.5,
 * aimed at the plate) with a slow sideways drift of CF_SWAY m, so shimmer on the mound-to-plate grass shows. */
import { introShot } from '../intro_cam.js';
import { mulberry32 } from '../../engine/rng.js';
import { MOUND_REG } from '../mound_shape.js';

export const LOW_PERIOD_S = 50;            /* one low drift there and back */
export const LOW_FROM = [-37.5, 1.5, -26.2]; /* eye height over the third-base foul grass, 8 m off the line, past the infield dirt */
export const LOW_SWAY = 3.5;               /* metres in x and in z: the drift runs along the foul line */
export const LOW_AIM = [18, 3, -75];       /* across the infield toward right-centre */
export const LOW_FOV = 55;
export const CF_FROM = [1.6, 16, -112], CF_AIM = [0, 1, 0], CF_FOV = 5.5;   /* render/game.js centre-field camera */
export const CF_SWAY = .3, CF_PERIOD_S = 40;   /* metres sideways, one drift there and back */
export const STAND_FROM = [14, 5.5, -10], STAND_AIM = [47, 6, -26], STAND_FOV = 38;   /* `cam=stand`: a still look at the first-base stand from the field (stands / towers review) */
export const SHOTS = ['wide', 'low', 'cf', 'stand'];
export const shotParam = v => (v === 'low' || v === 'cf' || v === 'stand' ? v : 'wide');
export function tourShot(cam, tSec) {
  if (cam === 'cf') {
    const s = Math.sin(2 * Math.PI * tSec / CF_PERIOD_S);
    return { x: CF_FROM[0] + CF_SWAY * s, y: CF_FROM[1], z: CF_FROM[2], tx: CF_AIM[0], ty: CF_AIM[1], tz: CF_AIM[2], fov: CF_FOV };
  }
  if (cam === 'stand') return { x: STAND_FROM[0], y: STAND_FROM[1], z: STAND_FROM[2], tx: STAND_AIM[0], ty: STAND_AIM[1], tz: STAND_AIM[2], fov: STAND_FOV };
  if (cam !== 'low') return introShot(tSec);
  const s = Math.sin(2 * Math.PI * tSec / LOW_PERIOD_S);
  return { x: LOW_FROM[0] + LOW_SWAY * s, y: LOW_FROM[1], z: LOW_FROM[2] + LOW_SWAY * s, tx: LOW_AIM[0], ty: LOW_AIM[1], tz: LOW_AIM[2], fov: LOW_FOV };
}

/* game.js fitFov: the horizontal field of view is capped at HFOV_MAX degrees on wide screens (same framing as look A) */
export const HFOV_MAX = 80;
export const fitFov = (f, aspect) => Math.min(f, 2 * Math.atan(Math.tan(HFOV_MAX * Math.PI / 360) / aspect) * 180 / Math.PI);

/* Park layout (same shapes as render/field_tex.js and the stands of render/game.js): home (0,0), centre field at -z, metres. */
export const WALL_R = 110, TRACK_R = 106, INF_C = [0, -18.4], INF_R = 29, HOME_R = 4, BAG_R = 2.2;
/* #1670 part 3: the mound clay circle is the regulation one (mound_shape.js: 18 ft, centred 18 in in front of the rubber), not INF_C / 2.7 m */
export const MOUND_C = MOUND_REG.C, MOUND_R = MOUND_REG.R;
export const FOUL_GRASS = 15;              /* foul grass this far off the lines (the foul-line stands sit 16 m off) */
export const BACK_Z = 19;                  /* grass behind the plate ends at the backstop (z 20) */
const S2 = Math.SQRT1_2, BAGS = [[19.4, -19.4], [0, -38.8], [-19.4, -19.4]];
const inDiamond = (x, z) => Math.abs(x) + Math.abs(z + 19.4) < 16.2;   /* the infield grass square of field_tex.js */
/* 'grass' | 'dirt' | 'out' (beyond the wall, under the stands) */
export function groundAt(x, z) {
  const r = Math.hypot(x, z), along = (Math.abs(x) - z) * S2, off = (-z - Math.abs(x)) * S2;  /* off < 0: foul side */
  if (off >= 0) { if (r > WALL_R) return 'out'; if (r > TRACK_R) return 'dirt'; }
  else if (-off > FOUL_GRASS || z > BACK_Z || along > WALL_R) return 'out';
  if (Math.hypot(x, z) < HOME_R || Math.hypot(x - MOUND_C[0], z - MOUND_C[1]) < MOUND_R) return 'dirt';
  for (const [bx, bz] of BAGS) if (Math.hypot(x - bx, z - bz) < BAG_R) return 'dirt';
  if (Math.hypot(x - INF_C[0], z - INF_C[1]) < INF_R && !inDiamond(x, z)) return 'dirt';
  return 'grass';
}

/* Blade scatter: N tufts on the grass, denser near the plate (both cameras look from there), in a shuffled order so any prefix
 * is an even thinning (the adaptive budget only shortens the draw range). Out: Float32Array of [x, z, yaw, height, tint] per tuft. */
export const BLADE_REACH = 80;             /* tufts within this many metres of the plate; farther turf is the painted map under the haze */
export const BLADE_NEAR = 22;              /* density falls to a quarter at this distance */
export const TUFT_H = [.09, .22];          /* tuft height range, m */
export function placeTufts(n, seed = 1056) {
  const rnd = mulberry32(seed), out = new Float32Array(n * 5);
  for (let i = 0, guard = 0; i < n && guard < n * 60; guard++) {
    const x = (rnd() * 2 - 1) * BLADE_REACH, z = 20 - rnd() * (BLADE_REACH + 20), d = Math.hypot(x, z);
    if (d > BLADE_REACH || rnd() > (BLADE_NEAR / (BLADE_NEAR + d)) ** 2 * 2 || groundAt(x, z) !== 'grass') continue;
    out.set([x, z, rnd() * Math.PI, TUFT_H[0] + (TUFT_H[1] - TUFT_H[0]) * rnd() ** 1.5, rnd()], i * 5); i++;
  }
  return out;
}

/* Blade budget: grow while frames are cheap, cut while they are dear (one step per measured window). */
export const FT_SLOW = 22, FT_FAST = 14;   /* ms per frame: above SLOW cut, below FAST grow (a 60 Hz phone shows ~16.7) */
export const CUT = .65, GROW = 1.2;
export function nextBudget(cur, ftMs, min, max) {
  const n = ftMs > FT_SLOW ? cur * CUT : ftMs < FT_FAST ? cur * GROW : cur;
  return Math.round(Math.max(min, Math.min(max, n)));
}

/* Wall ad-board u from a world point on the wall arc (the GLB carries field-frame UVs, so look_b1 rewrites the wall's u): the arc runs
 * 135..225 deg of the three.js cylinder, u = 0 at the left end as seen from home, mirrored because the wall is seen from inside. */
export const WALL_ARC = [Math.PI * .75, Math.PI / 2];
export function wallU(x, z) {
  let t = Math.atan2(x, z); if (t < 0) t += Math.PI * 2;
  return 1 - Math.min(1, Math.max(0, (t - WALL_ARC[0]) / WALL_ARC[1]));
}
