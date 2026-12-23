/* #1622 (d3): measured realism rules of the picture. Numbers instead of looking: the frozen game (league/preseason/opening.json, seed 704)
 * plus the action studio's seed bank (render/game.js STUDIO_SEEDS: seeds 1..40) go through the pure render-side modules (no GPU, no
 * three.js, no DOM), and every rule counts the samples that pass and fail. (Sibling list: rules.mjs = baseball logic of the engine plan.)
 *   Output: one line per rule `name PASS|FAIL pass <n> fail <n>`, then `total: <pass> pass / <fail> fail / <total> rules`.
 *   Blocking rules (`blocking: true`) fail CI; the rest are REPORT-ONLY (they print) until their baseline is clean, then they turn blocking.
 *   HARD CAP: REALISM_MAX_RULES measured rules (owner: this must not grow into a pipeline). To add one see tests/realism/HANDOFF.md.
 * Part 2: walk_on_off = the walks of a pitching change, a mound visit and a pinch runner (visit.js, chgwalk.js, subjog.js).
 * Part 3: walk_on_off also follows the defensive replacement (subjog.js dsJog) and the catcher's mound visit (catchervisit.js).
 * Part 4: foot_slide = how far the planted foot skates over one step of game.js animate's run cycle (stepSlide), per runner leg and fielder run.
 * Part 7: walk_on_off also follows the half-inning jogs (BRK frame, render/brkjog.js brkJog as game.js brkSwap draws it).
 * Part 8: walk_on_off also follows the opening jog (PRE frame, brkJog as game.js's PRE branch now draws it).
 * Part 5: ball_in_body = at every catch / pickup the drawn ball is outside the fielder's torso cylinder (BODY_R, BODY_H).
 * Part 6: watchers_in_reach = the fielders not in the play and the four umpires, at rest, have the live ball inside their head + torso reach (gazeWant).
 * Measured here is what a pure module draws today. A fly ball in the air is still drawn inside game.js (`flyPath`), so its frames are
 * not sampled until #1621 (d2) moves the ball path into a module.
 * tests/realism_measured.check.mjs imports this file (static.mjs runs it). Usage: node tests/realism/measured.mjs */
import { readFileSync } from 'node:fs';
import { simGame, BASE_PATH, BASES, leadAt, fielderStart, ARRIVE, FIELD_HOME, FIELDER_KEYS } from '../../engine/index.js';
import { attentionAt, gazeYaw, gazeWant, ATTN_ROLE } from '../../render/attention.js';
import { parseRecording } from '../../league/recording.js';
import { gbPlan, gbPath, gbGlove, GB_GROUND_Y } from '../../render/gb_path.js';
import { ballPlan, ballAt } from '../../render/ball_path.js';
import { rollPlan, rollAt, rollEndFor, ROLL_Y, ROLL_G, ROLL_VIN_MAX } from '../../render/roll.js';
import { grdPlan, grdAt } from '../../render/grd_path.js';
import { dropPlan, dropAt } from '../../render/iffdrop.js';
import { onDirt } from '../../render/dust.js';
import { seatCrowd } from '../../render/park_looks/crowd_seats.js';
import { visitPlan, visitAt } from '../../render/visit.js';
import { oldAt, newAt, bullpenGate, bullpenExit } from '../../render/chgwalk.js';
import { prJog, dsJog, dsDoor } from '../../render/subjog.js';
import { catcherVisitPlan, catcherVisitAt } from '../../render/catchervisit.js';
import { brkEnds, brkJog, BRK_JOG_GAP, BRK_OFF_AT, BRK_ON_AT } from '../../render/brkjog.js';
import { legSwing, phasePerM } from '../../render/gait.js';
import { LEG_LEN } from '../../render/rest.js';

export const REALISM_MAX_RULES = 10;
export const STUDIO_SEEDS = 40;          /* render/game.js STUDIO_SEEDS: the action studio's seed bank */
export const FPS = 60;                   /* sampling rate of the drawn ball, frames per second */
export const FLY_GLOVE_Y = 1.5;           /* game.js land y of a caught fly: the glove, m */
export const HIT0 = [0, 1, .3];          /* game.js HIT0: bat contact point of a swing, m */
export const BALL_R = .0365;             /* baseball radius, m (official 7.3-7.5 cm across) */
export const BALL_SPEED_MAX = 55;        /* m/s; the hardest batted balls measured are ~54 m/s (120 mph) */
export const GLOVE_REACH_M = 1;          /* a set fielder's glove reaches this far from his feet, m (arm + glove) */
export const FIELDER_SPEED_MAX = 9.5;    /* m/s; elite sprint speed in baseball is ~9.1 m/s (30 ft/s) */
export const RUNNER_SPEED_MAX = 9.5;     /* m/s; same cap for a runner */
export const FAN_FACE_DEG = 30;          /* a seated fan reads as watching a point when his facing is within this angle of it */
export const FAN_SHARE_MIN = .9;         /* share of (fan, moment) pairs that must be watching the live ball */
export const WATCH_SHARE_MIN = .9;       /* share of (non-acting fielder / umpire, moment) pairs that must be able to watch the live ball */
export const FAN_STEP = 16;              /* every 16th seat is measured */
export const FAN_HZ = 10;                /* moments per second of live ball the fans are measured at */
export const DUGOUT = [26, -6];          /* game.js dugout(team): [+-INTRO_X, INTRO_Z], team 0 on +x; where a man is in or out of sight */
export const WALK_DOOR_M = 1.5;          /* a man may appear or be gone only within this of a door (dugout point, bullpen gate): the walks keep a lane up to 1 m beside the door line */
export const WALK_POST_M = .05;          /* m: "on his spot" (rubber, lead spot), where the frames before / after draw him */
export const WALK_SPEED_MAX = 9.5;       /* m/s; nobody coming on or going off outruns a sprinter (same source as RUNNER_SPEED_MAX) */
export const FOOT_SLIDE_M = .1;          /* m per step a planted foot may skate: a third of a shoe (~30 cm); a real planted spike does not move */
export const BODY_R = .2;                /* m: a fielder's torso half-width (shoulders ~40 cm across); a ball closer than this to his axis, below BODY_H, is inside him */
export const BODY_H = 1.9;               /* m: standing height of the rig (render/rest.js LEG_LEN rig, tall end of a fielder); above it the ball clears his head */
export const ANIM_SPEED_CAP = 9;         /* game.js animate: sp = min(s, 9) */

/* name: printed; unit: what one sample is; min: share of passing samples the rule needs (1 = every sample); blocking: fails CI when true */
export const MEASURED = [
  { name: 'ball_above_ground', unit: 'frames', min: 1, blocking: true },   /* drawn ball centre never lower than its radius */
  { name: 'ball_no_jump', unit: 'frames', min: 1, blocking: true },        /* frame-to-frame ball speed <= BALL_SPEED_MAX */
  { name: 'glove_to_ball', unit: 'catches', min: 1, blocking: true },      /* fielder within GLOVE_REACH_M of the ball at every catch / pickup */
  { name: 'fielder_speed', unit: 'runs', min: 1, blocking: true },         /* start -> catch spot never faster than FIELDER_SPEED_MAX */
  { name: 'runner_speed', unit: 'legs', min: 1, blocking: true },          /* a runner's top and average speed <= RUNNER_SPEED_MAX */
  { name: 'fans_face_ball', unit: 'fan-moments', min: FAN_SHARE_MIN, blocking: true },   /* locked game: fans facing the live ball */
  { name: 'walk_on_off', unit: 'walks', min: 1, blocking: true },           /* every man coming on / going off walks door <-> spot, no pop-in */
  { name: 'ball_in_body', unit: 'catches', min: 1, blocking: true },      /* at a catch / pickup the ball is outside the fielder's torso cylinder (BODY_R, BODY_H) */
  { name: 'foot_slide', unit: 'runs', min: 1, blocking: true },            /* planted foot skates <= FOOT_SLIDE_M per step at the run's speed */
  { name: 'watchers_in_reach', unit: 'figure-moments', min: WATCH_SHARE_MIN, blocking: true },   /* non-acting fielders + umpires: the live ball is inside their gaze reach */
];

const tally = new Map(MEASURED.map(r => [r.name, { pass: 0, fail: 0, worst: '' }]));
const mark = (name, ok, where) => { const t = tally.get(name); if (ok) t.pass++; else { t.fail++; if (!t.worst) t.worst = where(); } };

/* The ball a pure module draws for one in-play event: { t0, t1, at(t) } in seconds after contact, or null (bunt; a home run or caught fly without a launch).
 * #1625 part 11: a ball with a launch is the renderer's own ballPlan / ballAt, the engine's flight from the bat to the catch, the pickup or the seats. */
export function drawnBall(e) {
  const p = e.play, PL = e.plan;
  if (!p || !PL || p.bunt || !Number.isFinite(p.hang)) return null;
  const T = p.hang, gb = p.type === 'GB', hit = !!PL.hit, hr = p.res === 'HR', dirt = onDirt(p.lx, p.lz), land = [p.lx, GB_GROUND_Y, p.lz];
  if (p.launch && !p.groundRule && !PL.drop) {
    const spot = hit || gb ? land : [p.lx, FLY_GLOVE_Y, p.lz], F = ballPlan({ play: p, p0: HIT0, land: spot, rollEnd: hit && !hr ? rollEndFor(land, PL.target, ROLL_Y) : land, stand: PL.stand, T, catchT: PL.catchT, type: p.type, hit, hr, dirt, restY: ROLL_Y });
    if (F.launch) return { t0: 1e-6, t1: hr ? T : Math.max(PL.catchT, T), at: t => ballAt(F, t) };
  }
  if (hr) return null;
  if (p.groundRule) { const G = grdPlan(land); return { t0: T, t1: T + G.dur, at: t => grdAt(G, t - T) }; }
  const D = dropPlan(e);
  if (D) return { t0: D.at, t1: D.pick - 1e-6, at: t => dropAt(D, t) };
  if ((!gb && !hit) || !Number.isFinite(PL.catchT) || !Array.isArray(PL.target)) return null;
  const end = rollEndFor(land, PL.target, ROLL_Y), P = gb ? gbPlan(HIT0, land, T, dirt) : null;
  const R = hit ? rollPlan(land, end, PL.catchT - T, dirt, gb ? 0 : Math.min(ROLL_VIN_MAX, ROLL_G * T / 2)) : null;
  return { t0: gb ? 0 : T, t1: Math.max(PL.catchT, T), at: t => t < T ? gbPath(HIT0, land, T, t, false, P) : hit ? rollAt(R, land, end, t - T) : gbGlove(land, PL.stand, T, PL.catchT, t) };
}

/* Owner rule 2026-11-21 「任何人都要有進有出」. The walks the pure modules draw in a pitching-change (CHG), mound-visit (VIS), catcher-visit
 * (CVIS), pinch-run (SUB with `base`) or defensive-replacement (SUB role 'defensive') frame, as game.js calls them:
 * [{ who, at(u) -> [x, z] | null (not drawn), door, post, from, to }]. `from` / `to` say where he has to be when the frame starts /
 * ends: 'post' = on his spot (the frames around draw him there), 'door' = out of sight. `pos` = the position a defensive replacement
 * takes (the frame does not carry it: the stream's `substitution` event of that frame does, see defSubPos). */
const JOG_ORDER = FIELDER_KEYS.slice().sort((a, b) => Math.hypot(...FIELD_HOME[b]) - Math.hypot(...FIELD_HOME[a]));   /* game.js jogRank */
export function drawnWalks(e, pos, ev, i) {
  const dug = t => [(t === 0 ? 1 : -1) * DUGOUT[0], DUGOUT[1]], xz = p => p && [p[0], p[1]], W = [];
  if (e.k === 'CHG' || e.k === 'VIS') {
    const d = dug(e.def !== undefined ? e.def : 1 - e.s0.half), m = fielderStart('P', e.s0.b, e.s0.outs), V = visitPlan(d, m, e.d);
    if (V) W.push({ who: 'manager', door: d, post: null, from: 'door', to: 'door', at: u => { const a = visitAt(V, u); return a.visible ? [a.x, a.z] : null; } });
    if (e.k === 'CHG') {
      const gate = bullpenGate(d), exit = bullpenExit(d);
      W.push({ who: 'old pitcher', door: d, post: m, from: 'post', to: 'door', at: u => xz(oldAt(m, d, u, e.d)) });
      W.push({ who: 'reliever', door: gate, post: m, from: 'door', to: 'post', at: u => xz(newAt(m, gate, u, exit, e.d)) });
    }
  }
  if (e.k === 'SUB' && e.base >= 1 && e.base <= 3) {
    const [bx, bz] = BASES[e.base], [nx, nz] = BASES[e.base + 1], L = Math.hypot(nx - bx, nz - bz), ld = leadAt(0);
    const spot = [bx + (nx - bx) / L * ld, bz + (nz - bz) / L * ld], d = dug(e.s0.half), J = u => prJog(spot, d, u, e.d, [-bx, -bz]);
    W.push({ who: 'replaced runner', door: d, post: spot, from: 'post', to: 'door', at: u => xz(J(u).out) });
    W.push({ who: 'pinch runner', door: d, post: spot, from: 'door', to: 'post', at: u => xz(J(u).in) });
  }
  if (e.k === 'SUB' && e.role === 'defensive') {   /* game.js dsFielders: the new man jogs dugout -> position, the old one position -> dugout */
    const spot = pos && fielderStart(pos, e.s0.b, e.s0.outs), d = dug(1 - e.s0.half);
    if (Array.isArray(spot)) {
      const J = u => dsJog(spot, d, u, e.d), door = dsDoor(spot, d, e.d);
      W.push({ who: `replaced ${pos}`, door, post: spot, from: 'post', to: 'door', at: u => xz(J(u).out) });
      W.push({ who: `new ${pos}`, door, post: spot, from: 'door', to: 'post', at: u => xz(J(u).in) });
    }
  }
  if (e.k === 'CVIS') {   /* game.js cvisitOf: plate spot -> mound -> plate spot, always drawn (no door); a frame too short has no visit */
    const c0 = fielderStart('C', e.s0.b, e.s0.outs), V = catcherVisitPlan(c0, fielderStart('P', e.s0.b, e.s0.outs), e.d);
    if (V) W.push({ who: 'catcher', door: null, post: c0, from: 'post', to: 'post', at: u => { const a = catcherVisitAt(V, u); return [a.x, a.z]; } });
  }
  if (e.k === 'BRK' && ev) {   /* game.js brkSwap: the old side jogs spot -> its dugout from BRK_OFF_AT, the new side dugout -> spot from BRK_ON_AT */
    const off = e.s0.half, dOld = dug(1 - off), dNew = dug(off);
    for (const k of FIELDER_KEYS) {
      const be = brkEnds(ev, i, k, fielderStart), r = JOG_ORDER.indexOf(k) * BRK_JOG_GAP, tOff = BRK_OFF_AT + r, tOn = BRK_ON_AT + r;
      W.push({ who: `old ${k}`, door: dOld, post: be.from, from: 'post', to: 'door', at: u => { if (u >= BRK_ON_AT) return null; const J = brkJog(false, be.from, dOld, tOff, u); return J.visible ? [J.x, J.z] : null; } });
      W.push({ who: `new ${k}`, door: dNew, post: be.to, from: 'door', to: 'post', at: u => { if (u < BRK_ON_AT) return null; const J = brkJog(true, dNew, be.to, tOn, u); return J.visible ? [J.x, J.z] : null; } });
    }
  }
  if (e.k === 'PRE' && ev) {   /* game.js PRE branch: the fielding side jogs its dugout -> the spot the first pitch poses it on, from jogRank * JOG_GAP */
    const d = dug(1 - e.s0.half), nx = ev[i + 1] && ev[i + 1].s0;
    for (const k of FIELDER_KEYS) {
      const post = nx ? brkEnds(ev, i, k, fielderStart).to : FIELD_HOME[k], t0 = JOG_ORDER.indexOf(k) * BRK_JOG_GAP;
      W.push({ who: `opening ${k}`, door: d, post, from: 'door', to: 'post', at: u => { const J = brkJog(true, d, post, t0, u); return J.visible ? [J.x, J.z] : null; } });
    }
  }
  return W;
}
/* frame index -> position key of the defensive replacement made in that frame (stream `substitution`, role 'defensive', `f`, `pos`) */
export function defSubPos(stream) {
  const M = new Map();
  for (const x of stream || []) if (x.type === 'substitution' && x.role === 'defensive' && x.pos) M.set(x.f, x.pos);
  return M;
}
/* null when the walk is whole, else what is wrong with it: sampled at FPS over the frame [0, d], both ends included */
export function walkFault(w, d) {
  const near = (p, q, r) => !!q && Math.hypot(p[0] - q[0], p[1] - q[1]) <= r, n = Math.ceil(d * FPS), xy = p => `(${p[0].toFixed(1)}, ${p[1].toFixed(1)})`;
  const end = (p, need, when) => need === 'post' ? (p && near(p, w.post, WALK_POST_M) ? null : `${p ? 'at ' + xy(p) : 'not drawn'} ${when}, not on his spot`)
    : (!p || near(p, w.door, WALK_DOOR_M) ? null : `still out at ${xy(p)} ${when}`);
  let prev = null, pu = 0;
  for (let i = 0; i <= n; i++) {
    const u = Math.min(d, i / FPS), p = w.at(u);
    if (i === 0) { const f = end(p, w.from, 'when the frame starts'); if (f) return f; }
    else if (!prev !== !p && !near(p || prev, w.door, WALK_DOOR_M)) return `${p ? 'appears' : 'vanishes'} at ${xy(p || prev)}, ${u.toFixed(2)} s in`;
    else if (p && prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > WALK_SPEED_MAX * (u - pu) + 1e-9) return `jumps ${Math.hypot(p[0] - prev[0], p[1] - prev[1]).toFixed(2)} m in one frame, ${u.toFixed(2)} s in`;
    prev = p; pu = u;
  }
  return end(prev, w.to, 'when the frame ends');
}

/* Metres the planted foot skates over one step of game.js animate at ground speed v (m/s) for gait g ({ cadence, leg }; render/gait.js).
 * animate swings both legs from the hip by theta = swing sin(ph), swing = legSwing(sp, g), while ph advances phasePerM(sp, g) rad per metre:
 * over one step (half a cycle, pi / phasePerM m of ground) the foot under the body sweeps 2 LEG_LEN sin(swing) back relative to the hip.
 * The difference is the skate (rig at scale 1). #1681: both functions are render/gait.js's, the ones animate calls. */
export function stepSlide(v, g = { cadence: 1, leg: 1 }) {
  const sp = Math.min(Math.max(0, v), ANIM_SPEED_CAP);
  return Math.abs(2 * LEG_LEN * Math.sin(legSwing(sp, g)) - Math.PI / phasePerM(sp, g));
}

const fans = seatCrowd(), DEG = 180 / Math.PI;
/* figures at rest that watch the play: the nine fielders facing home, the four umpires facing the plate (tests/attention.check.mjs spots) */
const toHome = (x, z) => Math.atan2(-x, -z);
const WATCHERS = [...FIELDER_KEYS.map(k => [k, 'fielder', FIELD_HOME[k][0], FIELD_HOME[k][1]]), ...[[0, 1.6], [21.5, -23.5], [-2.5, -47], [-21.5, -23.5]].map(([x, z], i) => ['umpire' + i, 'umpire', x, z])];
function measure(ev, tag, withFans, stream) {
  const subPos = defSubPos(stream);
  for (const [i, e] of ev.entries()) {
    for (const w of drawnWalks(e, subPos.get(i), ev, i)) { const f = walkFault(w, e.d); mark('walk_on_off', !f, () => `${tag} t ${Number(e.t).toFixed(1)} ${e.k} (${e.d} s) ${w.who}: ${f}`); }
    if (e.k !== 'P' || e.r !== 'inplay' || !e.play || !e.plan) continue;
    const p = e.play, PL = e.plan, at = () => `${tag} t ${Number(e.t).toFixed(1)} ${p.type} ${p.res}`, B = drawnBall(e);
    if (B) {
      let prev = B.at(B.t0), pt = B.t0;
      for (let i = 0, t = B.t0; t <= B.t1; t = B.t0 + ++i / FPS) {
        const q = B.at(t); if (!q) continue;
        mark('ball_above_ground', q[1] >= BALL_R - 1e-9, () => `${at()}: y ${q[1].toFixed(3)} m at ${t.toFixed(2)} s`);
        if (t > pt) { const v = Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]) / (t - pt); mark('ball_no_jump', v <= BALL_SPEED_MAX, () => `${at()}: ${v.toFixed(1)} m/s at ${t.toFixed(2)} s`); }
        prev = q; pt = t;
        if (i % Math.round(FPS / FAN_HZ) === 0) {
          const acting = new Set([PL.fielder, ...(PL.actions || []).flatMap(a => [a.f, a.to])]), P = attentionAt(e, ARRIVE + t - ATTN_ROLE.fielder.delay).p;
          for (const [k, role, x, z] of WATCHERS) if (!acting.has(k)) mark('watchers_in_reach', gazeWant(role, x, z, toHome(x, z), P).within, () => `${at()}: ${k} cannot turn to the ball at ${t.toFixed(2)} s`);
        }
        if (withFans && i % Math.round(FPS / FAN_HZ) === 0) for (let k = 0; k < fans.length; k += 6 * FAN_STEP) {
          /* a fan faces (sin yaw, cos yaw): the row normal toward the field, turned toward the park's attention point as the crowd cards show it
           * (#1620: render/attention.js gazeYaw, the fan's reaction delay and seat limit included); the angle is still measured against the drawn ball */
          const dx = q[0] - fans[k], dz = q[2] - fans[k + 2], yaw = gazeYaw('fan', fans[k], fans[k + 2], fans[k + 3], attentionAt(e, ARRIVE + t - ATTN_ROLE.fan.delay).p);
          const a = Math.acos(Math.max(-1, Math.min(1, (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (Math.hypot(dx, dz) || 1)))) * DEG;
          mark('fans_face_ball', a <= FAN_FACE_DEG, () => `${at()}: seat (${fans[k].toFixed(0)}, ${fans[k + 2].toFixed(0)}) is ${a.toFixed(0)} deg off the ball`);
        }
      }
    }
    if (p.res !== 'HR' && !p.groundRule && Array.isArray(PL.stand) && Number.isFinite(PL.catchT)) {
      const D = dropPlan(e), b = D ? dropAt(D, D.pick - 1e-6) : B ? B.at(B.t1) : [p.lx, 0, p.lz];   /* a caught fly comes down at the engine's land point */
      const d = Math.hypot(b[0] - PL.stand[0], b[2] - PL.stand[1]);
      mark('ball_in_body', d >= BODY_R || b[1] >= BODY_H, () => `${at()}: the ball is ${d.toFixed(2)} m from ${PL.fielder}'s axis at y ${b[1].toFixed(2)} m, inside his body`);
      mark('glove_to_ball', d <= GLOVE_REACH_M, () => `${at()}: ${PL.fielder} is ${d.toFixed(2)} m from the ball at the ${PL.hit ? 'pickup' : 'catch'}`);
      if (Array.isArray(PL.start) && PL.fielderAt > 0) {
        const v = Math.hypot(PL.stand[0] - PL.start[0], PL.stand[1] - PL.start[1]) / PL.fielderAt;
        mark('fielder_speed', v <= FIELDER_SPEED_MAX, () => `${at()}: ${PL.fielder} averages ${v.toFixed(1)} m/s to the ball`);
        const sl = stepSlide(v); mark('foot_slide', sl <= FOOT_SLIDE_M, () => `${at()}: ${PL.fielder} at ${v.toFixed(1)} m/s skates ${sl.toFixed(2)} m per step`);
      }
    }
    for (const [from, to, who, tl] of e.moves || []) {
      if (!tl || !Number.isFinite(tl.spd)) continue;
      const dt = tl.arriveT - tl.st0, avg = Number.isFinite(dt) && dt > 0 ? (to - from) * BASE_PATH / dt : 0, v = Math.max(tl.spd, avg);
      mark('runner_speed', v <= RUNNER_SPEED_MAX, () => `${at()}: ${who} ${from}->${to} runs ${v.toFixed(1)} m/s`);
      const sl = stepSlide(tl.spd); mark('foot_slide', sl <= FOOT_SLIDE_M, () => `${at()}: ${who} ${from}->${to} at ${tl.spd.toFixed(1)} m/s skates ${sl.toFixed(2)} m per step`);
    }
  }
}

const rec = parseRecording(readFileSync(new URL('../../league/preseason/opening.json', import.meta.url), 'utf8'));
measure(rec.game.ev, `locked ${rec.seed}`, true, rec.game.stream);
for (let seed = 1; seed <= STUDIO_SEEDS; seed++) { const g = simGame(seed, {}, {}); measure(g.ev, `seed ${seed}`, false, g.stream); }

const broken = [];
/* the walk ruler itself must see a fault: a man who pops 5 m sideways mid-walk, and one who never reaches his spot (else every walk "passes") */
const POP = { who: 'pop', door: null, post: [0, 0], from: 'post', to: 'post', at: u => [u > 1 && u < 2 ? 5 : 0, 0] };
const LATE = { who: 'late', door: [26, -6], post: [0, 0], from: 'door', to: 'post', at: u => [26 - u, -6] };
if (!/jumps/.test(walkFault(POP, 3) || '') || !/not on his spot/.test(walkFault(LATE, 3) || '')) broken.push('walkFault passes a broken walk');
/* the slide ruler must see a jog skate and pass a full-speed stride of the unit gait (2 * .86 * sin(.9) = 1.35 m vs pi / 2.4 = 1.31 m) */
/* the judge itself: the pre-#1681 law (swing min(1, v / 6) RUN_LEG, 2.4 rad per metre) skated at a jog; the shipped one does not, at any speed or gait */
const legacySlide = v => Math.abs(2 * LEG_LEN * Math.sin(Math.min(1, v / 6) * .9) - Math.PI / 2.4);
if (!(legacySlide(2) > FOOT_SLIDE_M) || !(legacySlide(8) <= FOOT_SLIDE_M)) broken.push('the slide judge misses the old jog skate');
for (let v = 0; v <= ANIM_SPEED_CAP; v += .1) for (const g of [{ cadence: 1, leg: 1 }, { cadence: .8, leg: 1.2 }, { cadence: 1.2, leg: .75 }])
  if (stepSlide(v, g) > FOOT_SLIDE_M) { broken.push(`stepSlide ${stepSlide(v, g).toFixed(2)} m at ${v.toFixed(1)} m/s, gait ${JSON.stringify(g)}`); break; }
if (MEASURED.length > REALISM_MAX_RULES) broken.push(`${MEASURED.length} rules: the cap is ${REALISM_MAX_RULES} (#1622)`);
if (new Set(MEASURED.map(r => r.name)).size !== MEASURED.length) broken.push('two rules share a name');
let nPass = 0, nFail = 0;
console.log(`realism_measured (blocking rules fail CI, the rest report): locked game seed ${rec.seed} + studio seeds 1-${STUDIO_SEEDS}`);
for (const r of MEASURED) {
  const t = tally.get(r.name), n = t.pass + t.fail, ok = n > 0 && t.pass / n >= r.min;
  if (!n) broken.push(`rule ${r.name} measured nothing`);
  ok ? nPass++ : nFail++;
  if (!ok && r.blocking) broken.push(`blocking rule ${r.name} fails: ${t.worst}`);
  console.log(`${r.name.padEnd(18)} ${ok ? 'PASS' : 'FAIL'} pass ${t.pass} fail ${t.fail} ${r.unit}${n ? ` (${(100 * t.pass / n).toFixed(1)}%, needs ${(100 * r.min).toFixed(0)}%)` : ''}${t.worst ? `; first: ${t.worst}` : ''}`);
}
console.log(`total: ${nPass} pass / ${nFail} fail / ${MEASURED.length} rules`);
if (broken.length) { console.error('FAIL realism_measured:\n' + broken.join('\n')); process.exit(1); }
console.log('ok realism_measured');
