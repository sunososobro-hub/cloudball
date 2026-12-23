/* render/park_looks/crowd_imp.js: the plan for the impostor crowd (#1421 D). Pure (no three.js, no DOM), so a check can run it.
 * A few seated figures in plain clothes are baked (at load, from the same body as the players) into one atlas: a column per view
 * angle around the fan, a row per figure and pose. Each fan in crowd_seats.js becomes one camera-facing card that reads its cell.
 * Far away a crowd is coloured, moving noise (owner bar): sitting most of the time, an occasional stand or wave, more when excited.
 * This file: atlas layout, which view a camera sees, a fan's fixed variant and its pose for an excitement. Wiring into look_b1.js is the next part. */
export const IMP_VIEWS = 8;                         /* views around the fan; view 0 = seen from straight in front */
export const IMP_FIGS = 4;                          /* figure variants (build, clothes cut) */
export const IMP_POSES = ['sit', 'stand', 'wave', 'lean', 'cross', 'mouth', 'drink', 'phone'];
/* #1674 part 3 (owner 12-13: every fan sits the same upright way): a second seated pose, 'lean' (elbows on the knees, trunk pitched forward). Seated =
 * sit or lean, fixed per fan by hash (IMP_LEAN_SHARE of fans lean); standing = stand or wave, from excitement only. The atlas holds IMP_FIGS * 4 rows
 * x 112 px = 1792 px of the 2048 px height cap, so the next poses needed a two-column atlas first.
 * #1674 part 4: that atlas. Poses sit side by side in IMP_POSE_COLS column groups of IMP_VIEWS views (pose p: group p % 2, row p >> 1 of its figure), so six
 * poses cost IMP_FIGS * 3 rows (1344 px) and 2 * IMP_VIEWS columns (1024 px). Two more seated poses, 'cross' (arms crossed) and 'mouth' (a hand to the
 * mouth), by hash: of the fans who do not lean, IMP_CROSS_SHARE cross their arms and IMP_MOUTH_SHARE hold a hand to the mouth, the rest sit as before.
 * #1674 part 6: two seated poses with a prop, 'drink' (a paper cup at the mouth) and 'phone' (head down over a phone in both hands), taken from
 * the plain sitters only (IMP_DRINK_SHARE / IMP_PHONE_SHARE of the non-leaners), so no fan of parts 3-4 changes pose. Eight poses: IMP_FIGS * 4
 * rows x 112 px = 1792 px, still under the 2048 px cap. The prop hangs on the hand socket (crowd_cards.js); bodyPose names it. */
export const IMP_SEATED = [0, 3, 4, 5, 6, 7], IMP_DRINK_SHARE = .08, IMP_PHONE_SHARE = .1, IMP_PHONE_RAD = .22, IMP_LEAN_SHARE = .3, IMP_LEAN_RAD = .5, IMP_CROSS_SHARE = .25, IMP_MOUTH_SHARE = .15, IMP_POSE_COLS = 2;
export const isStanding = p => p === 1 || p === 2;
export const IMP_CELL = [64, 112], IMP_CELL_PHONE = [32, 56];  /* cell size in px (w, h); the phone step halves it; aspect = cardSpan() */
/* Part 14 (owner 12-08 08:48: 「他們可以晃動但不要跳來跳去」): at rest nobody changes pose; fans only sway (crowd_cards.js shader,
 * IMP_SWAY m at the head, period IMP_SWAY_T s, own phase). Standing / waving follows excitement only: a fan stands while the eased
 * excitement is above its own threshold, so after a hit the standers rise over ~IMP_EASE s and sit back one by one as it decays.
 * IMP_STAND_EX = excitement below which nobody stands (look_b1's ambient .0-.3 and the decay tail stay seated); at 1, IMP_STAND_HOT stand;
 * IMP_WAVE_SHARE of the standers wave (fixed per fan, never toggled). IMP_VIEW_HOLD: a view only changes once the camera is that share of a
 * view step past the boundary (a drifting or shaking camera no longer flips cards back and forth). */
export const IMP_STAND_EX = .3, IMP_STAND_HOT = .35, IMP_WAVE_SHARE = .4, IMP_EASE = 1, IMP_VIEW_HOLD = .2;
export const IMP_SWAY = .04, IMP_SWAY_T = [3, 6];
const TAU = Math.PI * 2;
const hash = (i, s) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(s, 0xc2b2ae35); h = Math.imul(h ^ h >>> 13, 0x27d4eb2f); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);

/* Atlas: IMP_VIEWS columns, IMP_FIGS * poses rows. Returns { w, h, cols, rows } in px for a cell size. */
export function atlasSize(cell = IMP_CELL) {
  const cols = IMP_VIEWS * IMP_POSE_COLS, rows = IMP_FIGS * Math.ceil(IMP_POSES.length / IMP_POSE_COLS);
  return { w: cols * cell[0], h: rows * cell[1], cols, rows };
}
/* Where figure fig in pose p is baked: its atlas row (0 at the top) and the column of its view 0. */
export function atlasSlot(fig, pose) {
  const per = Math.ceil(IMP_POSES.length / IMP_POSE_COLS);
  return { row: fig * per + Math.floor(pose / IMP_POSE_COLS), col0: (pose % IMP_POSE_COLS) * IMP_VIEWS };
}
/* UV rectangle [u0, v0, u1, v1] of one cell (v up, row 0 at the top as baked). */
export function atlasCell(fig, pose, view) {
  const { cols, rows } = atlasSize(), { row, col0 } = atlasSlot(fig, pose), c = col0 + view;
  return [c / cols, 1 - (row + 1) / rows, (c + 1) / cols, 1 - row / rows];
}
/* Which view a camera at (cx, cz) sees of a fan at (x, z) with yaw (look_b1.js turns the body by yaw about +y, the body's front is local +z,
 * so the fan faces (sin yaw, cos yaw); crowd_seats.js's "-z" is the stand's local frame). */
export function viewIndex(x, z, yaw, cx, cz) {
  const camYaw = Math.atan2(cx - x, cz - z);         /* yaw that would face the camera */
  const rel = wrap(camYaw - yaw);
  return ((Math.round(rel / (TAU / IMP_VIEWS)) % IMP_VIEWS) + IMP_VIEWS) % IMP_VIEWS;
}
/* Part 14: viewIndex with hysteresis. prev = the view shown now (-1 = none yet); it stays until the camera is IMP_VIEW_HOLD of a step past
 * the boundary to a neighbour. */
export function viewHold(prev, x, z, yaw, cx, cz) {
  const vi = viewIndex(x, z, yaw, cx, cz);
  if (prev < 0 || vi === prev) return vi;
  const step = TAU / IMP_VIEWS, rel = wrap(Math.atan2(cx - x, cz - z) - yaw - prev * step);
  return Math.abs(rel) > step * (.5 + IMP_VIEW_HOLD) ? vi : prev;
}
/* A fan's fixed variant from its index in the seat list: figure, phase in the cycle, and a rank deciding who stands first. */
/* His own seated pose from two hashes: u < IMP_LEAN_SHARE leans (as part 3); else w picks cross, mouth or the plain sit. */
const seatedPose = (u, w, M = IMP_CROSS_SHARE + IMP_MOUTH_SHARE) => u < IMP_LEAN_SHARE ? 3 : w < IMP_CROSS_SHARE ? 4 : w < M ? 5 : w < M + IMP_DRINK_SHARE ? 6 : w < M + IMP_DRINK_SHARE + IMP_PHONE_SHARE ? 7 : 0;
export function fanVariant(i, seed = 1421) {
  return { fig: Math.floor(hash(i, seed) * IMP_FIGS), phase: hash(i, seed + 1) * TAU, rank: hash(i, seed + 2), wave: hash(i, seed + 3) < IMP_WAVE_SHARE, lean: hash(i, seed + 4) < IMP_LEAN_SHARE, seat: seatedPose(hash(i, seed + 4), hash(i, seed + 5)) };
}
/* Pose index from the eased excitement ex (0..1) only, never from the clock: the share standing grows from 0 at IMP_STAND_EX to
 * IMP_STAND_HOT at 1, by rank, so more excitement only adds standers and a steady ex never changes anyone's pose. */
export function fanPose(v, ex = 0) {
  const e = (Math.min(1, Math.max(0, ex)) - IMP_STAND_EX) / (1 - IMP_STAND_EX);
  if (!(v.rank < IMP_STAND_HOT * e)) return v.seat;   /* seated: his own pose, never changed by excitement */
  return v.wave ? 2 : 1;
}
/* The excitement the cards follow: moves toward ex at most dt / IMP_EASE per update, so a roar (ex jumps to .6 or 1) brings the
 * standers up over about IMP_EASE s instead of in one frame. */
export function easeExcite(prev, ex, dt) {
  const k = Math.max(0, dt) / IMP_EASE;
  return prev + Math.max(-k, Math.min(k, ex - prev));
}
/* Sway of a fan at time t (s): lateral offset of the head in m (the card leans, the feet stay). Same formula as crowd_cards.js's shader. */
export function swayPeriod(v) { return IMP_SWAY_T[0] + (IMP_SWAY_T[1] - IMP_SWAY_T[0]) * v.rank; }
export function fanSway(v, t) { return IMP_SWAY * Math.sin(t * TAU / swayPeriod(v) + v.phase); }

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
  const lean = p === 3, cross = p === 4, mouth = p === 5, drink = p === 6, phone = p === 7, sit = p === 0 || p >= 3, hipY = sit ? SEAT_Y + .08 : .86, tw = .34 * wide, td = .2 * wide, th = .5;
  const ck = lean ? Math.cos(IMP_LEAN_RAD) : 1, sk = lean ? Math.sin(IMP_LEAN_RAD) : 0, neck = hipY + th * ck, nz = th * sk;   /* the pitched trunk moves the neck forward and down */
  P('box', 'shirt', [0, hipY + th / 2 * ck, (sit ? -.02 : 0) + nz / 2], [tw, th, td], lean ? IMP_LEAN_RAD : sit ? -.08 : 0);   /* torso */
  const hz = phone ? .05 : 0, hy = phone ? -.03 : 0;                                                  /* phone: the head bowed over the hands */
  P('ball', 'skin', [0, neck + .14 + hy, (sit ? .01 : 0) + nz + hz], [.105]);                          /* head */
  P('ball', 'hair', [0, neck + .18 + hy, (sit ? -.01 : -.02) + nz + hz], [.1]);                                  /* hair cap (behind / over the face) */
  if (cap) P('box', 'shirt', [0, neck + .25, .05 + nz], [.2, .05, .22]);                               /* ball cap, in the shirt colour */
  if (long) P('box', 'hair', [0, neck + .06, -.07 + nz], [.2, .2, .06]);                               /* long hair down the back */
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
    else if (lean) { P('box', 'shirt', [shX, neck - .1, nz * .8], [.1, .26, .1], .9); P('box', 'skin', [shX * .8, SEAT_Y + .3, .24], [.08, .08, .26]); }   /* forearm on the knee */
    else if (cross) { P('box', 'shirt', [shX, neck - .14, .02], [.1, .26, .1], -.3); P('box', 'skin', [-s * .04, neck - .2, .12], [.22, .07, .07]); }   /* forearms folded across the chest */
    else if (drink && s > 0) { P('box', 'shirt', [shX, neck - .08, .04], [.1, .26, .1], -.6); P('box', 'skin', [shX * .6, neck - .02, .14], [.07, .2, .07]); P('box', 'cup', [shX * .4, neck + .06, .18], [.07, .1, .07]); }   /* right hand holds a cup at the mouth */
    else if (phone) { P('box', 'shirt', [shX, neck - .14, .02], [.1, .26, .1], -.2); P('box', 'skin', [s * .06, SEAT_Y + .26, .24], [.08, .08, .2]); if (s > 0) P('box', 'phone', [0, SEAT_Y + .3, .32], [.08, .02, .14]); }   /* both hands hold a phone over the lap */
    else if (mouth && s > 0) { P('box', 'shirt', [shX, neck - .08, .04], [.1, .26, .1], -.6); P('box', 'skin', [shX * .5, neck + .02, .12], [.07, .2, .07]); }   /* right hand up to the mouth */
    else if (sit) { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [shX * .8, SEAT_Y + .16, .14], [.08, .08, .26]); }
    else { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [shX, neck - .4, 0], [.08, .28, .08]); }
  }
  for (const q of out) if (q.m === 'skin' && q.k === 'ball') q.tone = SKIN_I[fig];
  return out;
}
/* The atlas cell a fan shows: view from the camera (held, viewHold), row from its variant and pose. Returns [u0, v0, view]
 * (cell size = 1 / atlasSize cols, rows); pass the view back as prev next time. */
export function fanCell(v, x, z, yaw, cx, cz, ex, prev = -1) {
  const view = viewHold(prev, x, z, yaw, cx, cz), c = atlasCell(v.fig, fanPose(v, ex), view);
  return [c[0], c[1], view];
}
/* Part 14 (owner 12-08: the crowd was upside down): three r186 samples a render-target texture with v = 0 at the top of the rendered
 * image on both backends (TextureNode flips v on WebGL to match WebGPU), while atlasCell's v runs up. rtV maps atlasCell v to the
 * render target's v. Seen on swiftshader WebGL and WebGPU: render/tools/crowd_flip_probe.py. */
export function rtV(v) { return 1 - v; }

/* Part 8: the same cards in play.html. game.js keeps its own fan list (people: world wx, wy, wz = row floor under the seat, ry = body yaw with the
 * front on local +z as viewIndex, k = scale, shirt = sRGB hex). gameFans turns it into crowd_seats.js's layout (x, y, z, yaw, shirt slot, scale)
 * plus the shirt hex per fan (cardCrowd's `hex` option), in the same order, so a tier's prefix of people is a prefix of cards. */
export function gameFans(people) {
  const A = new Float32Array(people.length * 6), hex = new Uint32Array(people.length), side = new Uint8Array(people.length);
  people.forEach((f, i) => { A.set([f.wx, f.wy, f.wz, f.ry, 0, f.k], i * 6); hex[i] = f.shirt >>> 0; side[i] = f.team === 1 ? 1 : 0; });
  return { A, hex, side };
}
/* #1465 B item 4 (crowd overdraw): play.html draws a prefix of its fan list per quality tier and when the frame guard sheds crowd cards
 * (60 % / 35 %). The prefix was a uniform random subset; crowdOrder makes it a weighted one, so the far stands (tiny on screen, every card
 * an alphaTest quad over the stand) thin out first and the near stands keep their fans. Weight 1 within FAN_NEAR m of the plate, falling
 * linearly to FAN_FAR_W at FAN_FAR m (outfield stands start at about 111 m, game.js OF_R). Order: exponential race, key = -ln(u) / w
 * ascending (a prefix is a weighted sample without replacement). Every fan is still drawn at density 1; only who goes first changes. */
/* #479: the card corners (crn, 8 numbers per card) with the cards of `hidden` fans shrunk to a point; null = all shown. The list, its order and a tier's
 * prefix stay, so nobody else changes. */
export function hideCards(crn, hidden) {
  const out = Float32Array.from(crn);
  if (hidden) for (let i = 0; i < hidden.length; i++) if (hidden[i]) out.fill(0, i * 8, i * 8 + 8);
  return out;
}
export const FAN_NEAR = 60, FAN_FAR = 115, FAN_FAR_W = .3;
export function fanWeight(x, z) {
  const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - FAN_NEAR) / (FAN_FAR - FAN_NEAR)));
  return 1 + (FAN_FAR_W - 1) * t;
}
export function crowdOrder(xz, rnd = Math.random) {
  const n = xz.length / 2, key = new Float64Array(n), ix = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n; i++) key[i] = -Math.log(1 - rnd()) / fanWeight(xz[i * 2], xz[i * 2 + 1]);
  return ix.sort((a, b) => key[a] - key[b]);
}
/* Cards are unlit (lighting baked into the atlas under a day key), so play.html scales them with its sky: key + fill of the sky setting over
 * CARD_LIGHT_REF = the afternoon sky's key 2.7 + fill .55 (game.js SKY.afternoon), never above 1, never below CARD_LIGHT_MIN (towers light
 * the stands at night). */
/* #1565 part 2: the cards cast the park key light's shadow, cut to the figure (alpha >= CARD_CUT, same as the card's alphaTest).
 * Only on CROWD_SHADOW_TIERS (desktop tier 0): the phone tier keeps players + stand roof (issue acceptance) and its frame budget. */
export const CARD_CUT = .5, CROWD_SHADOW_TIERS = [0];
export function crowdCastsShadow(tier, shadowsOn) { return !!shadowsOn && CROWD_SHADOW_TIERS.includes(tier); }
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
export const SIT_ARM = [-.6, .8], STAND_ARM = [0, 1], WAVE_ARM = [-2.6, .95], LEAN_ARM = [-1.2, .75], CROSS_ARM = [-1.3, .55], MOUTH_ARM = [-2.1, .5], DRINK_ARM = [-2.0, .5], PHONE_ARM = [-.95, .6];   /* [rotation.x, scale.y] */
export function bodyPose(fig, p) {
  const B = BODY, build = IMP_BUILDS[fig], k = IMP_BUILD_H[build] / B.REF_H, sit = p === 0 || p >= 3, lean = p === 3 ? IMP_LEAN_RAD : p === 7 ? IMP_PHONE_RAD : 0;
  const ankle = Math.hypot(B.THIGH, B.SHIN);
  const leg = sit ? [-Math.atan2(B.THIGH, B.SHIN), (ankle + B.FOOT_H) / B.LEG_LEN] : [0, 1];
  const drop = sit ? B.HIP_Y - B.SHIN - B.FOOT_H : 0;      /* body units; the baker moves the figure down by drop * k */
  const arms = p === 3 ? [LEAN_ARM, LEAN_ARM] : p === 4 ? [CROSS_ARM, CROSS_ARM] : p === 5 ? [SIT_ARM, MOUTH_ARM] : p === 6 ? [SIT_ARM, DRINK_ARM] : p === 7 ? [PHONE_ARM, PHONE_ARM] : [sit ? SIT_ARM : STAND_ARM, p === 2 ? WAVE_ARM : sit ? SIT_ARM : STAND_ARM];
  return { build, head: IMP_HEADS[fig], k, leg, arms, drop, lean, prop: p === 6 ? 'cup' : p === 7 ? 'phone' : null };   /* lean = the trunk's forward pitch (rig.up.rotation.x): pose 3, a little for 7; prop on arms[1]'s hand */
}
/* Highest point of a posed body (m above the row floor): head top, or the raised hand's tip (arm length x scale.y along the arm line). */
export function bodyTop(fig, p) {
  const B = BODY, q = bodyPose(fig, p), [ax, as] = q.arms[1];
  const head = B.HEAD_TOP - (B.HEAD_TOP - B.HIP_Y) * (1 - Math.cos(q.lean)) + (q.head === 'cap' ? .03 : 0), hand = B.SH_Y - Math.cos(ax) * B.ARM_LEN * as;
  return (Math.max(head, hand) - q.drop) * q.k;
}
