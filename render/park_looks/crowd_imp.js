/* render/park_looks/crowd_imp.js: the plan for the impostor crowd (#1421 D). Pure (no three.js, no DOM), so a check can run it.
 * A few seated figures in plain clothes are baked (at load, from the same body as the players) into one atlas: a column per view
 * angle around the fan, a row per figure and pose. Each fan in crowd_seats.js becomes one camera-facing card that reads its cell.
 * Far away a crowd is coloured, moving noise (owner bar): sitting most of the time, an occasional stand or wave, more when excited.
 * This file: atlas layout, which view a camera sees, a fan's fixed variant and its pose at a time. Wiring into look_b1.js is the next part. */
export const IMP_VIEWS = 8;                         /* views around the fan; view 0 = seen from straight in front */
export const IMP_FIGS = 4;                          /* figure variants (build, clothes cut) */
export const IMP_POSES = ['sit', 'stand', 'wave'];
export const IMP_CELL = [64, 112], IMP_CELL_PHONE = [32, 56];  /* cell size in px (w, h); the phone step halves it; aspect = cardSpan() */
/* Pose timing: every fan gets one slot per IMP_CYCLE s at its own phase; at excitement 0 it stands IMP_STAND_BASE of the time,
 * at excitement 1 IMP_STAND_HOT; a share IMP_WAVE_SHARE of the standing time is a wave. Durations in s. */
export const IMP_CYCLE = 40, IMP_STAND_BASE = .03, IMP_STAND_HOT = .35, IMP_WAVE_SHARE = .4;
const TAU = Math.PI * 2;
const hash = (i, s) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(s, 0xc2b2ae35); h = Math.imul(h ^ h >>> 13, 0x27d4eb2f); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);

/* Atlas: IMP_VIEWS columns, IMP_FIGS * poses rows. Returns { w, h, cols, rows } in px for a cell size. */
export function atlasSize(cell = IMP_CELL) {
  const cols = IMP_VIEWS, rows = IMP_FIGS * IMP_POSES.length;
  return { w: cols * cell[0], h: rows * cell[1], cols, rows };
}
/* UV rectangle [u0, v0, u1, v1] of one cell (v up, row 0 at the top as baked). */
export function atlasCell(fig, pose, view) {
  const { cols, rows } = atlasSize(), r = fig * IMP_POSES.length + pose;
  return [view / cols, 1 - (r + 1) / rows, (view + 1) / cols, 1 - r / rows];
}
/* Which view a camera at (cx, cz) sees of a fan at (x, z) with yaw (look_b1.js turns the body by yaw about +y, the body's front is local +z,
 * so the fan faces (sin yaw, cos yaw); crowd_seats.js's "-z" is the stand's local frame). */
export function viewIndex(x, z, yaw, cx, cz) {
  const camYaw = Math.atan2(cx - x, cz - z);         /* yaw that would face the camera */
  const rel = wrap(camYaw - yaw);
  return ((Math.round(rel / (TAU / IMP_VIEWS)) % IMP_VIEWS) + IMP_VIEWS) % IMP_VIEWS;
}
/* A fan's fixed variant from its index in the seat list: figure, phase in the cycle, and a rank deciding who stands first. */
export function fanVariant(i, seed = 1421) {
  return { fig: Math.floor(hash(i, seed) * IMP_FIGS), phase: hash(i, seed + 1) * IMP_CYCLE, rank: hash(i, seed + 2) };
}
/* Pose index at time t (s) and excitement ex (0..1). A fan stands during a window at the start of its cycle whose length grows with ex,
 * so at the same t a louder moment only adds standers: nobody standing sits down because the crowd got louder. */
export function fanPose(v, t, ex = 0) {
  const e = Math.min(1, Math.max(0, ex)), share = IMP_STAND_BASE + (IMP_STAND_HOT - IMP_STAND_BASE) * e;
  const u = ((t + v.phase) % IMP_CYCLE + IMP_CYCLE) % IMP_CYCLE / IMP_CYCLE;
  const len = share * (.5 + v.rank);                 /* 0.5x..1.5x the share: some fans stand longer than others */
  if (u >= len) return 0;
  return u < len * IMP_WAVE_SHARE ? 2 : 1;
}

/* Part 7: the card and the figures baked into it. A card is IMP_CARD [w, h] m, its bottom on the fan's seat plane (crowd_seats.js y),
 * centred on the seat; the cell's pixels map onto it 1:1 (same aspect as IMP_CELL). */
export const IMP_CARD = [1.4, 2.1];   /* part 9: tall enough for the players' body (1.78-1.88 m) waving; part 7 was 1.3 x 1.95 */
/* Part 11 (owner phone report 12-08: stands read as flat squares with dark bars above): the atlas has no gutter, so once a phone
 * card is a few px tall the mip filter pulls the shoes of the cell above into the top of every cell (the dark bar). Each cell now
 * also covers IMP_FOOT m below the floor (empty, and hidden by the step under the card), so feet and the next row's top are at
 * least bleedPx() apart; a card spans cardSpan() and its bottom is IMP_FOOT below the fan's floor. */
export const IMP_FOOT = .35, IMP_BLEED_MIN_PX = 8;   /* 8 px: still apart at mip 3 (a phone cell 4 x 7 px) */
export function cardSpan() { return [IMP_CARD[0], IMP_CARD[1] + IMP_FOOT]; }
/* Empty px between any body (every figure and pose) and the cell below / above in an atlas of cell size cell. */
export function bleedPx(cell = IMP_CELL) {
  let top = 0; for (let f = 0; f < IMP_FIGS; f++) for (let p = 0; p < IMP_POSES.length; p++) top = Math.max(top, bodyTop(f, p));
  return (IMP_FOOT + IMP_CARD[1] - top) * cell[1] / cardSpan()[1];
}
const SEAT_Y = .35, SKIN_I = [0, 2, 1, 3];          /* seat surface above the row floor (the capsule crowd's torso bottom was .31) */
/* Plain-clothes figure fig in pose p as boxes and balls in the fan's local frame (front = +z, metres, y up from the seat plane).
 * Part: { k: 'box' | 'ball', m: 'shirt' | 'pants' | 'skin' | 'hair' | 'shoe', c: [x, y, z], s: [w, h, d] (ball: s[0] = r), rx: x tilt rad }.
 * The baker turns each into a mesh; 'shirt' is drawn white and also marks the shirt mask (the card tints it per fan). */
export function figureParts(fig, p) {
  const wide = [1, 1.12, .92, 1.25][fig], cap = fig === 1, long = fig === 2, out = [], P = (k, m, c, s, rx = 0) => out.push({ k, m, c, s, rx });
  const sit = p === 0, hipY = sit ? SEAT_Y + .08 : .86, tw = .34 * wide, td = .2 * wide, th = .5, neck = hipY + th;
  P('box', 'shirt', [0, hipY + th / 2, sit ? -.02 : 0], [tw, th, td], sit ? -.08 : 0);                 /* torso */
  P('ball', 'skin', [0, neck + .14, sit ? .01 : 0], [.105]);                                           /* head */
  P('ball', 'hair', [0, neck + .18, sit ? -.01 : -.02], [.1]);                                         /* hair cap (behind / over the face) */
  if (cap) P('box', 'shirt', [0, neck + .25, .05], [.2, .05, .22]);                                    /* ball cap, in the shirt colour */
  if (long) P('box', 'hair', [0, neck + .06, -.07], [.2, .2, .06]);                                    /* long hair down the back */
  for (const s of [-1, 1]) {
    const lx = s * .1 * wide;
    if (sit) {
      P('box', 'pants', [lx, SEAT_Y, .2], [.14 * wide, .14, .44]);                                     /* thigh, forward on the seat */
      P('box', 'pants', [lx, SEAT_Y / 2, .4], [.12 * wide, SEAT_Y, .12]);                              /* shin down to the floor */
      P('box', 'shoe', [lx, .04, .45], [.11, .08, .22]);
    } else {
      P('box', 'pants', [lx, hipY / 2 + .04, 0], [.14 * wide, hipY - .08, .15]);
      P('box', 'shoe', [lx, .04, .04], [.11, .08, .24]);
    }
    const shX = s * (tw / 2 + .05), wave = p === 2 && s > 0;     /* wave: the right arm up */
    if (wave) { P('box', 'shirt', [shX, neck + .12, 0], [.1, .26, .1]); P('box', 'skin', [shX + s * .02, neck + .38, 0], [.08, .26, .08]); }
    else if (sit) { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [shX * .8, SEAT_Y + .16, .14], [.08, .08, .26]); }
    else { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [shX, neck - .4, 0], [.08, .28, .08]); }
  }
  for (const q of out) if (q.m === 'skin' && q.k === 'ball') q.tone = SKIN_I[fig];
  return out;
}
/* The atlas cell a fan shows: view from the camera, row from its variant and pose. Returns [u0, v0] (cell size = 1 / atlasSize cols, rows). */
export function fanCell(v, x, z, yaw, cx, cz, t, ex) {
  const c = atlasCell(v.fig, fanPose(v, t, ex), viewIndex(x, z, yaw, cx, cz));
  return [c[0], c[1]];
}

/* Part 8: the same cards in play.html. game.js keeps its own fan list (people: world wx, wy, wz = row floor under the seat, ry = body yaw with the
 * front on local +z as viewIndex, k = scale, shirt = sRGB hex). gameFans turns it into crowd_seats.js's layout (x, y, z, yaw, shirt slot, scale)
 * plus the shirt hex per fan (cardCrowd's `hex` option), in the same order, so a tier's prefix of people is a prefix of cards. */
export function gameFans(people) {
  const A = new Float32Array(people.length * 6), hex = new Uint32Array(people.length);
  people.forEach((f, i) => { A.set([f.wx, f.wy, f.wz, f.ry, 0, f.k], i * 6); hex[i] = f.shirt >>> 0; });
  return { A, hex };
}
/* Cards are unlit (lighting baked into the atlas under a day key), so play.html scales them with its sky: key + fill of the sky setting over
 * CARD_LIGHT_REF = the afternoon sky's key 2.7 + fill .55 (game.js SKY.afternoon), never above 1, never below CARD_LIGHT_MIN (towers light
 * the stands at night). */
export const CARD_LIGHT_REF = 3.25, CARD_LIGHT_MIN = .3;
export function cardGain(S) {
  const g = ((S && S.key) || 0) + ((S && S.fill) || 0);
  return Math.min(1, Math.max(CARD_LIGHT_MIN, g / CARD_LIGHT_REF));
}

/* Part 9: the atlas bakes the players' own body (players.js makePlayer) in plain clothes instead of boxes. bodyPose(fig, p) is how the baker
 * builds and poses figure fig in pose p through makePlayer's old proxy interface (f.legs / f.arms: rotation.x < 0 raises forward, scale.y < 1
 * bends the knee / elbow so the foot / hand comes closer). Body numbers below are players.js DIMS / REF_H (copied: this file stays pure).
 * Sitting: the thigh lies forward on the seat and the shin hangs down, so the hip-to-ankle line is atan(THIGH / SHIN) from down at length
 * hypot(THIGH, SHIN); the body drops so the soles stay on the row floor. Wave: the +x arm up and forward, kept under the card's top. */
export const BODY = { REF_H: 1.86, HIP_Y: .86, THIGH: .40, SHIN: .38, LEG_LEN: .86, FOOT_H: .08, SH_Y: 1.52, ARM_LEN: .6, HEAD_TOP: 1.875 };
export const IMP_BUILDS = ['normal', 'power', 'slim', 'heavy'], IMP_BUILD_H = { normal: 1.82, power: 1.88, slim: 1.78, heavy: 1.85 };
export const IMP_HEADS = ['none', 'cap', 'none', 'none'];   /* figure 1 wears a ball cap (shirt colour), as the box figure */
export const SIT_ARM = [-.6, .8], STAND_ARM = [0, 1], WAVE_ARM = [-2.6, .95];   /* [rotation.x, scale.y] */
export function bodyPose(fig, p) {
  const B = BODY, build = IMP_BUILDS[fig], k = IMP_BUILD_H[build] / B.REF_H, sit = p === 0;
  const ankle = Math.hypot(B.THIGH, B.SHIN);
  const leg = sit ? [-Math.atan2(B.THIGH, B.SHIN), (ankle + B.FOOT_H) / B.LEG_LEN] : [0, 1];
  const drop = sit ? B.HIP_Y - B.SHIN - B.FOOT_H : 0;      /* body units; the baker moves the figure down by drop * k */
  const arms = [sit ? SIT_ARM : STAND_ARM, p === 2 ? WAVE_ARM : sit ? SIT_ARM : STAND_ARM];
  return { build, head: IMP_HEADS[fig], k, leg, arms, drop };
}
/* Highest point of a posed body (m above the row floor): head top, or the raised hand's tip (arm length x scale.y along the arm line). */
export function bodyTop(fig, p) {
  const B = BODY, q = bodyPose(fig, p), [ax, as] = q.arms[1];
  const head = B.HEAD_TOP + (q.head === 'cap' ? .03 : 0), hand = B.SH_Y - Math.cos(ax) * B.ARM_LEN * as;
  return (Math.max(head, hand) - q.drop) * q.k;
}
