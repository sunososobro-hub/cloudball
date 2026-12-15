/* #612 part 1: the dugout rail (plain data + pure maths, no three.js, no DOM, no Date / Math.random).
 * Bench players stand or lean at the front rail of both dugouts in idle poses; when the batting team scores, its rail claps (hands together and
 * apart) from the first runner's arrival at home until RAIL_CLAP_HOLD s after the last. Renderer only (rule 12, 10): the engine event stream
 * says who scored and when (`moves` entries to base 4, `arriveT`); nothing here changes an outcome. Nobody appears or vanishes (#42): the bench
 * stands there from the first frame to the last, so a dugout never gains or loses a body.
 * Local frame as props/dugout.js: x along the foul line, z away from the field (front face z 0); game.js dugout(t) is the point, turned
 * sign(x)*45 degrees. Arm targets are in the rig space of game.js aimArm (shoulder x BAT_SHOULDER_X, hands at about chest height .62). */
export const RAIL_N = 4;               /* bench figures per dugout at most (game.js draws fewer on the lower tiers) */
export const RAIL_Z = .7;              /* m behind the front face: against the rail cap */
export const RAIL_X = [-4.2, -2.4, -.6, 1.2]; /* m along the dugout: clear of the steps (props/dugout.js OPEN) */
export const RAIL_CLAP_HOLD = 2.2;     /* s the rail keeps clapping after the last runner is home */
export const RAIL_CLAP_HZ = 3;         /* claps per second */
export const RAIL_RAMP = .3;           /* s from idle to full clap and back */
export const RAIL_LEAN = [.2, .5, .3]; /* hands of a leaning player: out on the rail */
export const RAIL_TOGETHER = [.04, .62, .38], RAIL_APART = [.4, .62, .3];

/* slot at local x lx of dugout point [dx, dz] (turn rotY = sign(dx) * PI/4): {x, z (world), fx, fz (facing the field), lean} */
function slotAt(dug, lx, lean) {
  const th = Math.sign(dug[0] || -1) * Math.PI / 4, lz = RAIL_Z;
  return { x: dug[0] + lx * Math.cos(th) + lz * Math.sin(th), z: dug[1] - lx * Math.sin(th) + lz * Math.cos(th),
    fx: -Math.sin(th), fz: -Math.cos(th), lean };
}
/* #1676 part 5: the bench. Odd slots sit on the bench along the back wall instead of standing at the rail (same figures, no new draw call):
 * the hips on the bench top, the legs forward and down to the floor (game.js crouch with sitPose), arms down, facing the field. */
export const BENCH_Z = 1.7 - .12 - .42 / 2; /* m: bench centre line, props/dugout.js and dugout_lite.js (D - back wall - BENCH_D / 2) */
export const SEAT_H = .47;             /* m above the dugout floor: bench top (BENCH_H .45 + plank) */
export const FLOOR_MAX = .3, FLOOR_LITE = .08; /* m: top of the dugout floor slab, props/dugout.js DUG.F (max) and dugout_lite.js floor (other tiers) */
export const SIT_SHRINK = .3, SIT_SPLAY = .15, SIT_LEAN = .1; /* leg shortening (bent knees), knee splay (rad), torso lean toward the field (rad) */
export const SIT = [false, true, false, true]; /* which rail slots sit on the bench */
function benchSlotAt(dug, lx) { const s = slotAt(dug, lx, false), th = Math.sign(dug[0] || -1) * Math.PI / 4, dz = BENCH_Z - RAIL_Z;
  return { ...s, x: s.x + dz * Math.sin(th), z: s.z + dz * Math.cos(th), sit: true }; }
/* slot i of dugout point [dx, dz]: {x, z (world), fx, fz (facing the field), lean (idle: arms on the rail), sit (on the bench)} */
export function railSlot(dug, i) { const lx = RAIL_X[i % RAIL_X.length]; return SIT[i % SIT.length] ? benchSlotAt(dug, lx) : i % RAIL_N === STEP_SLOT ? stepSlot(dug) : slotAt(dug, lx, i % 2 === 0); }
/* #1676 part 7: the man due up. One standing bench slot stands at the steps (plate end, off the rail: hands down, not leaning) instead of mid-rail,
 * the same body all game on both dugouts, so nobody appears or vanishes and no draw call is added. Helmet and bat for the batting side: part 8 (stepGear). */
export const STEP_SLOT = 2, STEP_X = 4.3; /* bench slot index; m along the dugout: beside the manager (MGR_X 3.2), before the opening (starts at 5) */
export function stepSlot(dug) { return { ...slotAt(dug, STEP_X, false), step: true }; }
/* #1676 part 8: gear of the man at the steps. Only the batting side's dugout sends him out dressed to hit (batting helmet, bat on the shoulder);
 * the fielding side's bench man stands in his cap with empty hands. Pure function of (slot, which half is batting), so nothing appears or vanishes. */
export function stepGear(slot, batting) { const on = !!(slot && slot.step && batting); return { helmet: on, bat: on }; }
/* crouch inputs that put the hips of a figure of scale k (legs LEG_LEN * k when standing) at SEAT_H: {fwd, splay, shrink, lean}, fwd from
 * k * leg * (1 - shrink) * cos(splay) * cos(fwd) = SEAT_H (game.js crouch drops the body by leg - that) */
export const LEG_LEN = .86;            /* m: game.js LEG_LEN, the standing hip height of a k = 1 figure */
export function sitPose(k = 1) {
  const len = LEG_LEN * (k || 1) * (1 - SIT_SHRINK) * Math.cos(SIT_SPLAY), c = Math.max(-1, Math.min(1, SEAT_H / len));
  return { fwd: Math.acos(c), splay: SIT_SPLAY, shrink: SIT_SHRINK, lean: SIT_LEAN };
}
/* #1676 part 6: reaction. The bench stands up when its team scores: the seated pose fades to standing as the clap weight w (0..1, clapAt) rises,
 * so the whole bench claps on its feet and sits again RAIL_CLAP_HOLD s after the last runner is home. w 0 = sitPose, w 1 = upright (all four inputs 0). */
export function sitPoseAt(k = 1, w = 0) {
  const q = sitPose(k), f = 1 - Math.max(0, Math.min(1, w || 0));
  return { fwd: q.fwd * f, splay: q.splay * f, shrink: q.shrink * f, lean: q.lean * f };
}
/* #1676 part 3: the manager (總教練) stands at the home-plate end of the rail, next to the steps, leaning on the rail; he claps with the bench */
export const MGR_X = 3.2;              /* m along the dugout: past the last bench slot (RAIL_X 1.2), clear of the opening (starts at 5) */
export function mgrSlot(dug) { return slotAt(dug, MGR_X, true); }
/* #1676 part 11: the high-five. The manager (rail end nearest the steps) puts his right hand up and out toward the field while a scorer jogs in to the
 * dugout (game.js peelAt: the scorer reaches the dugout point at arriveT + peelLen). hiFiveAt gives the weight 0..1 of that raised hand for the
 * arrival times `times` (s since the event start): up in HIFIVE_RAMP s, held HIFIVE_HOLD s, down in HIFIVE_RAMP s; pure, from past events only. */
export const HIFIVE_HAND = [.3, .88, .5];   /* right-hand target in the aimArm rig space: shoulder height, forward (x mirrored for the left) */
export const HIFIVE_HOLD = .5, HIFIVE_RAMP = .25; /* s the hand stays up around the arrival; s to raise / lower it */
export function hiFiveAt(times, u) {
  let w = 0;
  for (const t of times || []) { if (!Number.isFinite(t)) continue;
    const up = Math.max(0, Math.min(1, (u - (t - HIFIVE_HOLD / 2 - HIFIVE_RAMP)) / HIFIVE_RAMP)), down = Math.max(0, Math.min(1, (t + HIFIVE_HOLD / 2 + HIFIVE_RAMP - u) / HIFIVE_RAMP));
    w = Math.max(w, Math.min(up, down)); }
  return w;
}
/* right-hand target for the clap / rest hand `h` (or null) blended with the raised hand by weight w */
export function hiFiveHand(h, w) { const from = h || [.3, -.03, 0]; return from.map((v, j) => v + (HIFIVE_HAND[j] - v) * Math.max(0, Math.min(1, w || 0))); }
/* arrival times (s since the event start) of the runners who score in event e (a P event with moves to base 4) */
export function scoreTimes(e) {
  if (!e || e.k !== 'P') return [];
  return (e.moves || []).filter(m => m[1] === 4 && m[3] && Number.isFinite(m[3].arriveT)).map(m => m[3].arriveT);
}
/* clap weight 0..1 at u for the arrival times arr, and the clap phase 0..1 (restarts at the first arrival) */
export function clapAt(arr, u) {
  if (!arr || !arr.length) return { w: 0, phase: 0 };
  const a = Math.min(...arr), b = Math.max(...arr) + RAIL_CLAP_HOLD;
  const up = Math.max(0, Math.min(1, (u - a) / RAIL_RAMP)), down = Math.max(0, Math.min(1, (b - u) / RAIL_RAMP));
  const w = Math.min(up, down), t = Math.max(0, u - a) * RAIL_CLAP_HZ;
  return { w, phase: t - Math.floor(t) };
}
/* the two hand targets [x, y, z] (right hand; the left mirrors x) for a clap weight and phase, or the lean / rest pose */
export function handsAt(slot, w, phase) {
  const k = .5 - .5 * Math.cos(2 * Math.PI * phase), mix = (a, b, f) => a.map((v, j) => v + (b[j] - v) * f);
  const idle = slot.lean ? RAIL_LEAN : null;
  if (w <= 0) return idle;
  const clap = mix(RAIL_APART, RAIL_TOGETHER, k);
  return idle ? mix(idle, clap, w) : mix([.3, -.03, 0], clap, w);
}
