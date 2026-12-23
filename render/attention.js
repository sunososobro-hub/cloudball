/* render/attention.js (#1620 part 1): one attention point for the whole park. Pure (no three.js, no DOM, no clock, no Math.random), so a
 * check can run it and a seek lands where playing would. Display only (rules 10, 12): it reads the engine frames (simGame().ev) and never
 * writes them.
 *   attentionAt(e, u, opt)  the world point [x, y, z] everybody would be watching u seconds into frame e, and what it is (`kind`):
 *     'set'    the pitcher before the pitch          'pitch'  the pitch, hand to plate          'mitt'  the catcher holding it
 *     'ball'   a batted ball (the engine's flight when it has a launch, render/launch_path.js; else gb_path.js for a grounder, the hang / peak arc for a fly; the roll of a hit to its pickup)
 *     'hold'   the fielder with the ball             'throw'  a throw on its way to the engine's receiver
 *     'back'   the ball going back to the mound      'dead'   no live ball: the mound
 *   Part 4: a foul (the game.js arc into the stands, foul_bunt.js for a bunt) is 'ball'; a pickoff (e.po) and a steal (e.sbGo) follow the
 *   engine's throws in e.plan.actions (times from the frame start there, from ARRIVE for a ball in play); a balk stays on the mound.
 *   Part 5: a wild pitch / passed ball (e.wp, e.pb) follows the ball to the backstop and stays on it until the catcher picks it up; a dropped
 *   third strike (e.k3 with e.plan.k3) follows the ball off the mitt to the engine's pickup (plan.t0), then the throw to first or the tag run.
 *     opt.ball(e, u) -> [x, y, z] | null: the renderer's own drawn ball (game.js `bp`); when it answers, it wins while the ball is in flight.
 *   attentionOf(ev, t)      the same for the replay time t (finds the frame).
 *   One consumer rule for every role (ATTN_ROLE: fan, fielder, umpire, coach, dugout, ondeck), no per-case code:
 *     gazeWant(role, x, z, yaw0, p)  head first, then torso, toward p, inside the role's angle limits ({head, torso, within});
 *     gazeStep(cur, want, role, dt)  the turn-rate limit; gazeYaw(...) the facing a card / instanced fan shows;
 *     the reaction delay is read by asking for the point at t - ATTN_ROLE[role].delay. An acting figure's own clip wins (caller: weight 0).
 *   Jointed figures (part 2: fielders, base umpires, base coaches, the dugout rail) wear it through two more calls, the same for every role:
 *     gazeWeight(x, z, p, speed, clipYaw)  how much of a watcher he is now: 0 for the man the point is on, a man on the move, a man his clip turns;
 *     gazeFigure(G, role, x, z, yaw0, p, dt, w, feet)  one frame of his kept turn G -> { head, torso, twist, feet }: head on the neck, twist above
 *       the hips (ATTN_TWIST at most), the rest of the torso turn on the feet (a leaning / seated figure passes feet = false and never gets it).
 * Yaw = three.js rotation.y, 0 = facing +z (render/u2watch.js turnYaw). Check: tests/attention.check.mjs. */
import { RELEASE, ARRIVE, FENCE_R, BASES, FIELD_HOME, runTime, runDist, runnerTimeline } from '../engine/index.js';
import { gbPlan, gbPath, gbGlove, GB_GROUND_Y } from './gb_path.js';
import { ballPlan, ballAt } from './ball_path.js';
import { rollEndFor } from './roll.js';
import { foulBuntBall, FB_T, FB_ROLL_T } from './foul_bunt.js';

export const ATTN_MOUND = [FIELD_HOME.P[0], 1.4, FIELD_HOME.P[1]];   /* the pitcher's chest on the rubber */
export const ATTN_REL = [0, 1.8, -16.8];        /* pitch release point (tests/pitchtime.check.mjs REL) */
export const ATTN_PLATE_Z = .6;                 /* where the pitch is met / caught (game.js pitch target z) */
export const ATTN_HOLD_Y = 1.2;                 /* a fielder holding the ball: glove at the chest */
export const ATTN_FLY_GLOVE_Y = 1.5;            /* a caught fly comes down to the glove (game.js land y of an out) */
export const ATTN_PARK_R = FENCE_R + 14;        /* the point never leaves the park: a home run is watched to the back of the bleachers */
export const ATTN_Y_MAX = 60;                   /* m: above any pop-up; a guard, not a look */
export const ATTN_MITT_HOLD = 1.2;              /* s the catcher keeps the ball before throwing it back */
export const ATTN_BACK_DUR = 1.3;               /* s of the throw back to the mound */
export const ATTN_AFTER = .4;                   /* s the last man of a play is watched before the ball goes back */
export const ATTN_BACK_V = 45;                  /* m/s: the fastest the point travels back to the mound */
export const ATTN_VMAX = 90;                    /* m/s: nothing here moves the point faster (the check measures it) */
export const ATTN_BLEND = .25;                  /* s to ease onto the renderer's ball when opt.ball takes over */
/* part 4: a foul ball is the arc game.js draws for it (e.r 'foul': arc(hit0, [foulDir * 24, 9, 22], 12, (u - ARRIVE) / 1.6)) */
export const ATTN_FOUL_TO = [24, 9, 22];        /* m: where the foul goes into the stands; x is signed by e.foulDir */
export const ATTN_FOUL_PEAK = 12;               /* m above the straight line */
export const ATTN_FOUL_DUR = 1.6;               /* s from contact into the stands */
/* part 5: the wild-pitch / passed-ball / dropped-third ball, the same path game.js wpPlan / wpBall / k3Ball draws (game.js is a classic
 * script, so its numbers are repeated here: WP_DIRT_Z, WP_SKIP, WP_ROLL, WP_REST_X, NET_Z - 2.5, WP_C_REACT, WP_C_SPEED, WP_PICK, UMP_X + .9,
 * UMP_Z, WP_STOP, MITT_Z, K3_MIN_D) */
export const ATTN_WP = { dirtZ: -.3, skip: .25, roll: 1.7, restX: 4, restZ: 20 - 2.5, react: .35, speed: 6.5, pick: .5, roundX: .3 + .9, umpZ: 2.6,
  stop: .6, mittZ: .8, k3MinD: 2.5 };

/* per role: reaction delay (s), turn rate (rad/s; the torso turns at TORSO_RATE_K of it), largest head and torso yaw away from the rest facing */
export const ATTN_ROLE = {
  fan: { delay: .35, rate: 1.6, head: .9, torso: .35 },
  fielder: { delay: .15, rate: 4, head: 1.2, torso: Math.PI },
  umpire: { delay: .2, rate: 3, head: 1.2, torso: Math.PI },
  coach: { delay: .25, rate: 2.5, head: 1.2, torso: 1.2 },
  dugout: { delay: .4, rate: 2, head: 1.1, torso: .5 },
  ondeck: { delay: .3, rate: 2.5, head: 1.2, torso: .8 },
  pen: { delay: .45, rate: 2, head: 1.1, torso: .8 },       /* #1620 part 6: relievers and the pen catcher, out past the fence */
};
export const ATTN_TORSO_RATE_K = .5;
export const ATTN_NEAR = [1.5, 4];              /* m from the point: inside [0] he is the play, not a watcher (weight 0); a full watcher from [1] */
export const ATTN_MOVE = [1, 3];                /* m/s: faster than [0] he starts looking where he goes; from [1] he only does that */
export const ATTN_CLIP_YAW = .6;                /* rad: a torso his own clip already turns this far is acting (weight 0) */
export const ATTN_TWIST = .5;                   /* rad of the torso turn taken above the hips; a standing figure's feet take the rest */
export const ATTN_RELEASE_K = 4;                /* an acting figure gives the turn back this many times faster than he took it */

const lerp = (a, b, k) => a + (b - a) * k, sat01 = t => Math.max(0, Math.min(1, t)), hyp = Math.hypot;
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const dist = (a, b) => hyp(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const inPark = p => { const r = hyp(p[0], p[2]), k = r > ATTN_PARK_R ? ATTN_PARK_R / r : 1; return [p[0] * k, Math.max(0, Math.min(ATTN_Y_MAX, p[1])), p[2] * k]; };
const pitchSpot = e => [Number.isFinite(e.zx) ? e.zx : 0, .45 + (Number.isFinite(e.zy) ? e.zy : .5) * .75, ATTN_PLATE_Z];
const xz = (q, y) => [q[0], y, q[1]];

/* where the ball is while fielder `f` has it: the engine's stand point for the man who fields it, the bag for a receiver, his home spot otherwise */
function holderSpot(PL, f, base) {
  if (base != null && BASES[base]) return xz(BASES[base], ATTN_HOLD_Y);
  if (PL.CV && PL.CV.key === f && PL.CV.spot) return xz(PL.CV.spot, ATTN_HOLD_Y);
  if (PL.PV === f && PL.PVspot) return xz(PL.PVspot, ATTN_HOLD_Y);
  return FIELD_HOME[f] ? xz(FIELD_HOME[f], ATTN_HOLD_Y) : null;
}

/* the catcher's run to a ball that got by (game.js wpPlan): c0 -> round the umpire at M -> E short of the rest spot; sx = the pitch's side */
export function wpPlan(e) {
  const W = ATTN_WP, sx = e.zx < 0 ? -1 : 1, rest = [sx * W.restX, .04, W.restZ], c0 = [0, W.mittZ + .6], M = [sx * W.roundX, W.umpZ];
  const L1 = hyp(M[0] - c0[0], M[1] - c0[1]), D2 = hyp(rest[0] - M[0], rest[2] - M[1]), L = L1 + D2 - W.stop;
  const E = [M[0] + (rest[0] - M[0]) * (1 - W.stop / D2), M[1] + (rest[2] - M[1]) * (1 - W.stop / D2)];
  const reach = ARRIVE + W.react + runTime(L, W.speed);
  return { rest, c0, M, E, L1, L, reach, back: reach + W.pick };
}
/* the point d metres along the catcher's run */
export function wpAlong(P, d) { const [a, b, k] = d < P.L1 ? [P.c0, P.M, d / P.L1] : [P.M, P.E, (d - P.L1) / Math.max(1e-6, P.L - P.L1)]; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }
/* the ball u seconds into the frame (u >= ARRIVE): off the dirt (a wild pitch) or the mitt (passed ball, dropped third), then the roll to `rest` */
function skipRoll(spot, rest, u, roll, glance) {
  const W = ATTN_WP, dirt = glance ? [spot[0], spot[1], W.mittZ] : [spot[0] * .8, .03, W.dirtZ + .6];
  if (u < ARRIVE + W.skip) return mix(spot, dirt, sat01((u - ARRIVE) / W.skip));
  const k = sat01((u - ARRIVE - W.skip) / roll), e = 1 - (1 - k) * (1 - k), q = mix(dirt, rest, e);
  q[1] += (glance ? .3 : .5) * (1 - k) * 4 * e * (1 - e); return q;
}

/* the track of one frame: segments {a, b, kind, at(u)} in time order, each starting where the last one ended (so the point never jumps).
 * Cached per frame object (frames are never mutated by the renderer). */
const TRACKS = new WeakMap();
export function attentionTrack(e) {
  let S = TRACKS.get(e); if (S) return S;
  S = []; TRACKS.set(e, S);
  let cur = ATTN_MOUND, now = 0;
  const end = Number.isFinite(e.d) && e.d > 0 && e.d < 1e6 ? e.d : Infinity;
  const line = (b, p, kind) => { if (!(b > now)) { return; } const a = now, p0 = cur; S.push({ a, b, kind, at: u => mix(p0, p, sat01((u - a) / (b - a))) }); cur = p; now = b; };
  const path = (b, f, kind) => { if (!(b > now)) { return; } const a = now; S.push({ a, b, kind, at: f }); cur = f(b); now = b; };
  const p = e.play, PL = e.plan;
  /* the engine's own list of who has the ball and where it is thrown; action times count from t0 */
  const throws = t0 => {
    const acts = (PL.actions || []).filter(a => Number.isFinite(a.t)).slice().sort((x, y) => x.t - y.t);
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i], t = t0 + a.t;
      if (a.a === 'field' || a.a === 'catch') { if (t > now) line(t, cur, 'ball'); }
      else if (a.a === 'throw' && a.to) {
        const rc = acts.find(q => q.a === 'receive' && q.f === a.to && q.t >= a.t), to = holderSpot(PL, a.to, rc ? rc.base : null);
        if (!to) continue;
        line(Math.max(t, now), cur, 'hold');
        line(Math.max(rc ? t0 + rc.t : now + dist(cur, to) / (PL.v || ATTN_BACK_V), now + dist(cur, to) / ATTN_VMAX), to, 'throw');
      }
    }
  };
  const pickoff = e.po && !e.bk && PL && PL.po && Array.isArray(PL.actions);
  if (e.k !== 'P' || e.r === 'ibb' || e.bk || (e.po && !pickoff)) { S.push({ a: 0, b: Infinity, kind: 'dead', at: () => ATTN_MOUND }); return S; }
  const spot = pitchSpot(e);
  if (pickoff) throws(0);   /* no pitch: the pitcher holds the ball on the rubber, then the engine's throws to the bag (and back) */
  else { line(RELEASE, ATTN_REL, 'set'); line(ARRIVE, spot, 'pitch'); }
  if (e.r === 'inplay' && p && PL && Number.isFinite(p.hang) && p.hang > 0) {
    const T = p.hang, dead = p.res === 'HR' || !!p.groundRule, gb = p.type === 'GB', catchT = Number.isFinite(PL.catchT) ? Math.max(PL.catchT, T) : T;
    const land = [p.lx, PL.hit || gb ? GB_GROUND_Y : ATTN_FLY_GLOVE_Y, p.lz];
    /* #1625 part 11: a ball with a launch: the same flight, roll and glove the ball mesh draws (ball_path.js), up to the pickup */
    const F = p.launch ? ballPlan({ play: p, p0: spot, land, rollEnd: PL.hit && PL.target ? rollEndFor(land, PL.target, GB_GROUND_Y) : land, stand: PL.stand || PL.target, T, catchT, type: p.type, hit: !!PL.hit, hr: p.res === 'HR', restY: GB_GROUND_Y }) : null, fl = F && F.launch;
    if (fl) path(ARRIVE + F.T, u => fl.at(u - ARRIVE), 'ball');
    else if (gb) { const plan = gbPlan(spot, land, T, false); path(ARRIVE + T, u => gbPath(spot, land, T, u - ARRIVE, false, plan), 'ball'); }
    const fly = t => { const k = sat01(t / T), q = mix(spot, land, k); q[1] += (Number.isFinite(p.peak) ? p.peak : 0) * 4 * k * (1 - k); return q; };
    if (!gb && !fl) path(ARRIVE + T, u => fly(u - ARRIVE), 'ball');
    if (!dead) {
      /* after it comes down: into the glove (a fielded grounder), or the hit rolls to where the engine has him pick it up */
      const stand = PL.stand || PL.target, pick = PL.hit && PL.target ? xz(PL.target, GB_GROUND_Y) : null;
      /* the roll of a base hit is render/ball_path.js ballAt (hops, friction), the same function the ball mesh reads; not a straight line to the pickup */
      if (fl) { if (catchT > F.T && (pick || gb)) path(ARRIVE + catchT, u => ballAt(F, Math.min(u - ARRIVE, catchT - 1e-9)) || cur, 'ball'); }
      else if (pick && catchT > T) { const B = ballPlan({ p0: spot, land, rollEnd: pick, stand, T, catchT, type: p.type, hit: true, hr: false, pre: gb ? null : fly, restY: GB_GROUND_Y }); path(ARRIVE + catchT, u => ballAt(B, u - ARRIVE) || pick, 'ball'); }
      else if (pick) line(ARRIVE + catchT, pick, 'ball');
      else if (gb && stand && catchT > T) path(ARRIVE + catchT, u => gbGlove(land, stand, T, catchT, u - ARRIVE), 'ball');
      throws(ARRIVE);   /* then the engine's throws */
    }
  } else if (pickoff) { /* the throws are already in */ }
  else if (e.r === 'foul' && (e.foulDir === 1 || e.foulDir === -1)) {
    const dir = e.foulDir;
    if (e.bunt) path(ARRIVE + FB_T + FB_ROLL_T, u => foulBuntBall(spot, dir, Math.min(u - ARRIVE, FB_T + FB_ROLL_T), GB_GROUND_Y) || spot, 'ball');   /* hop + roll, then it rests */
    else { const to = [dir * ATTN_FOUL_TO[0], ATTN_FOUL_TO[1], ATTN_FOUL_TO[2]];
      path(ARRIVE + ATTN_FOUL_DUR, u => { const k = sat01((u - ARRIVE) / ATTN_FOUL_DUR), q = mix(spot, to, k); q[1] += ATTN_FOUL_PEAK * 4 * k * (1 - k); return q; }, 'ball'); }
  } else if (e.wp) {
    /* part 5: off the dirt / the mitt to the backstop; it lies there until the catcher gets to it, then he has it */
    const P = wpPlan(e), roll = ATTN_WP.roll;
    path(ARRIVE + ATTN_WP.skip + roll, u => skipRoll(spot, P.rest, u, roll, !!e.pb), 'ball');
    line(P.reach, P.rest, 'ball');
    line(P.back, [P.rest[0], ATTN_HOLD_Y, P.rest[2]], 'hold');
  } else if (e.k3 && PL && PL.k3 && Number.isFinite(PL.t0)) {
    /* part 5: a dropped third strike: the ball rolls on the wild-pitch path only as far as the catcher gets by the engine's pickup (plan.t0) */
    const P = wpPlan(e), W = ATTN_WP, D = Math.max(W.k3MinD, Math.min(P.L, (PL.t0 - ARRIVE - W.react) * W.speed)), r = wpAlong(P, D);
    const rest = [r[0], .04, r[1]], roll = Math.max(.2, Math.min(W.roll, PL.t0 - ARRIVE - W.skip - .1));
    path(ARRIVE + W.skip + roll, u => skipRoll(spot, rest, u, roll, true), 'ball');
    line(PL.t0, rest, 'ball');
    if (PL.k3tag && Number.isFinite(PL.tagAt)) {
      /* he picks it up and runs up the line to tag the batter: the point goes to where the batter is at the tag (the engine's run timeline) */
      const tl = runnerTimeline(0, 1, { kind: 'wp' }), h = BASES[0], f = BASES[1], n = hyp(f[0] - h[0], f[1] - h[1]) || 1;
      const d = Math.min(n, runDist(PL.tagAt - tl.st0, tl.spd));
      line(PL.tagAt, [h[0] + (f[0] - h[0]) * d / n, ATTN_HOLD_Y, h[1] + (f[1] - h[1]) * d / n], 'hold');
    } else throws(0);   /* the catcher's throw to the first baseman (times from the frame start) */
  } else {
    line(ARRIVE + ATTN_MITT_HOLD, spot, 'mitt');
    if (e.sbGo && PL && Array.isArray(PL.actions)) throws(0);   /* a steal: the catcher's throw to the covering man (times from the frame start) */
  }
  /* back to the pitcher: the play's last man is watched for ATTN_AFTER, then the point travels to the mound no faster than ATTN_BACK_V */
  if (now + ATTN_AFTER < end) line(now + ATTN_AFTER, cur, S[S.length - 1].kind === 'mitt' ? 'mitt' : 'hold');
  const need = Math.max(ATTN_BACK_DUR, dist(cur, ATTN_MOUND) / ATTN_BACK_V);
  if (now + need <= end) line(now + need, ATTN_MOUND, 'back');
  else if (end > now) line(end, mix(cur, ATTN_MOUND, (end - now) / need), 'back');
  const last = cur; S.push({ a: now, b: Infinity, kind: 'dead', at: () => last });
  return S;
}

/* the point u seconds into frame e: { p: [x, y, z], kind }. opt.ball = the renderer's drawn ball (wins while kind is 'ball' / 'throw' / 'pitch') */
export function attentionAt(e, u, opt) {
  if (!e) return { p: ATTN_MOUND.slice(), kind: 'dead' };
  const S = attentionTrack(e), t = Math.max(0, Number.isFinite(u) ? u : 0);
  let s = S[S.length - 1]; for (const q of S) if (t < q.b) { s = q; break; }
  let p = s.at(t);
  if (opt && opt.ball && (s.kind === 'ball' || s.kind === 'throw' || s.kind === 'pitch')) {
    const b = opt.ball(e, t);
    if (b && b.length === 3 && b.every(Number.isFinite)) p = mix(p, b, Math.min(sat01((t - s.a) / ATTN_BLEND), sat01((s.b - t) / ATTN_BLEND)));
  }
  return { p: inPark(p), kind: s.kind };
}

/* the frame playing at replay time t (frames sorted by t; binary search) and the point there */
export function frameAt(ev, t) {
  if (!ev || !ev.length) return null;
  let lo = 0, hi = ev.length - 1;
  while (lo < hi) { const m = lo + hi + 1 >> 1; if (ev[m].t <= t) lo = m; else hi = m - 1; }
  return ev[lo];
}
export function attentionOf(ev, t, opt) { const e = frameAt(ev, t); return attentionAt(e, e ? t - e.t : 0, opt); }

/* ---- the one consumer rule ---- */
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clampTo = (v, m) => Math.max(-m, Math.min(m, v));
/* yaw offsets a figure at (x, z) resting at yaw0 wants so it watches p: the head takes what it can, the torso the rest; within = p is inside the role's reach */
export function gazeWant(role, x, z, yaw0, p, side = 0) {
  const L = ATTN_ROLE[role] || ATTN_ROLE.fan, dx = p[0] - x, dz = p[2] - z;
  if (hyp(dx, dz) < 1e-6) return { head: 0, torso: 0, within: true };
  let d = wrap(Math.atan2(dx, dz) - yaw0);
  /* side = the turn he already has. A man who can turn right round (reach >= pi) follows a point that crosses straight behind him the way he is
   * already turned (the same facing, counted one turn further) instead of swinging round the front to meet it over the other shoulder. */
  if (side) for (const c of [d + 2 * Math.PI, d - 2 * Math.PI]) if (Math.abs(c) <= L.head + L.torso && Math.abs(c - side) < Math.abs(d - side)) d = c;
  const head = clampTo(d, L.head), torso = clampTo(d - head, L.torso);
  return { head, torso, within: Math.abs(d) <= L.head + L.torso + 1e-9 };
}
/* one step of dt seconds from the offsets `cur` toward `want`, no faster than the role turns (weight w 0..1: 0 = an acting figure, back to rest) */
export function gazeStep(cur, want, role, dt, w = 1) {
  const L = ATTN_ROLE[role] || ATTN_ROLE.fan, m = L.rate * Math.max(0, dt), c = cur || { head: 0, torso: 0 };
  return { head: c.head + clampTo(want.head * w - c.head, m), torso: c.torso + clampTo(want.torso * w - c.torso, m * ATTN_TORSO_RATE_K) };
}
/* the facing a one-piece figure (crowd card, instanced fan) shows: rest yaw blended toward the point inside the seat limit */
export function gazeYaw(role, x, z, yaw0, p, w = 1) { const g = gazeWant(role, x, z, yaw0, p); return yaw0 + (g.head + g.torso) * w; }

/* ---- jointed figures (part 2) ---- */
/* how much of a watcher a figure at (x, z) is, 0..1: not the man the point is on, not a man on the move, not a man whose own clip turns him */
export function gazeWeight(x, z, p, speed = 0, clipYaw = 0) {
  const d = hyp(p[0] - x, p[2] - z), ramp = (v, r) => sat01((v - r[0]) / (r[1] - r[0]));
  return ramp(d, ATTN_NEAR) * (1 - ramp(Math.abs(speed), ATTN_MOVE)) * (1 - sat01(Math.abs(clipYaw) / ATTN_CLIP_YAW));
}
/* one frame of one figure. G = the turn he kept from the last frame ({head, torso} or null), yaw0 = the facing his pose gave him this frame,
 * w = gazeWeight (0 = acting: back to rest, ATTN_RELEASE_K times faster). Returns the new G plus how to wear it: twist + feet = torso. */
export function gazeFigure(G, role, x, z, yaw0, p, dt, w = 1, feet = true) {
  const c = G || { head: 0, torso: 0 }, want = gazeWant(role, x, z, yaw0, p, c.head + c.torso);
  if (!feet) want.torso = clampTo(want.torso, ATTN_TWIST);
  const g = gazeStep(c, want, role, w > 0 ? dt : dt * ATTN_RELEASE_K, w), twist = clampTo(g.torso, ATTN_TWIST);
  return { head: g.head, torso: g.torso, twist, feet: feet ? g.torso - twist : 0 };
}
