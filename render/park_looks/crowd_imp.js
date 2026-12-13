import { seatHash } from '../crowd_look.js';
/* render/park_looks/crowd_imp.js: the plan for the impostor crowd (#1421 D). Pure (no three.js, no DOM), so a check can run it.
 * A few seated figures in plain clothes are baked (at load, from the same body as the players) into one atlas: a column per view
 * angle around the fan, a row per figure and pose. Each fan in crowd_seats.js becomes one camera-facing card that reads its cell.
 * Far away a crowd is coloured, moving noise (owner bar): sitting most of the time, an occasional stand or wave, more when excited.
 * This file: atlas layout, which view a camera sees, a fan's fixed variant and its pose for an excitement. Wiring into look_b1.js is the next part. */
export const IMP_VIEWS = 8;                         /* views around the fan; view 0 = seen from straight in front */
export const IMP_FIGS = 4;                          /* figure variants (build, clothes cut) */
export const IMP_POSES = ['sit', 'stand', 'wave', 'sit2'];   /* atlas rows per figure; 'sit2' (#1709) = that figure's second seated pose, IMP_SIT2 */
export const IMP_CELL = [64, 112], IMP_CELL_PHONE = [32, 56];  /* cell size in px (w, h); the phone step halves it; aspect = cardSpan() */
/* Part 14 (owner 12-08 08:48: 「他們可以晃動但不要跳來跳去」): at rest nobody changes pose; fans only sway (crowd_cards.js shader,
 * IMP_SWAY m at the head, period IMP_SWAY_T s, own phase). Standing / waving follows excitement only: a fan stands while the eased
 * excitement is above its own threshold, so after a hit the standers rise over ~IMP_EASE s and sit back one by one as it decays.
 * IMP_STAND_EX = excitement below which nobody stands (look_b1's ambient .0-.3 and the decay tail stay seated); at 1, IMP_STAND_HOT stand;
 * IMP_WAVE_SHARE of the standers wave (fixed per fan, never toggled). IMP_VIEW_HOLD: a view only changes once the camera is that share of a
 * view step past the boundary (a drifting or shaking camera no longer flips cards back and forth). */
export const IMP_STAND_EX = .3, IMP_STAND_HOT = .35, IMP_WAVE_SHARE = .4, IMP_EASE = 1, IMP_VIEW_HOLD = .2;
export const IMP_SWAY = .04, IMP_SWAY_T = [3, 6];
/* #1709 (#1674 item 3, owner 12-13: every fan sat upright with his hands on his lap): each figure has a second seated pose, and
 * IMP_SIT2_SHARE of the seats use it, picked by the seat's world position (crowd_look.js seatHash: same park, same crowd, no Math.random).
 * With the 4 figures that is 5 seated poses in a stand ('sit' + IMP_SIT2) and 8 seated silhouettes. One more atlas row per figure (16 rows,
 * 1792 px of the 2048 cap); no per-frame cost: the row is picked with the cell, as before. Standing / waving on excitement is unchanged. */
export const IMP_SIT2 = ['chin', 'lean', 'cross', 'back'];   /* per figure: hand to the mouth, leaning forward on the knees, arms crossed, slouched back */
export const IMP_SIT2_SHARE = .5, IMP_SIT2_ROW = 3, SIT2_HASH_K = 31;
export function seatSit2(x, z) { return seatHash(x, z, SIT2_HASH_K) < IMP_SIT2_SHARE; }
/* name of the seated pose of fan variant v on the seat at (x, z) */
export function seatedPose(v, x, z) { return seatSit2(x, z) ? IMP_SIT2[v.fig] : IMP_POSES[0]; }
/* atlas row pose (index into IMP_POSES) the fan shows: fanPose's stand / wave, else his own seated pose */
export function fanRow(v, x, z, ex = 0) { const p = fanPose(v, ex); return p === 0 && seatSit2(x, z) ? IMP_SIT2_ROW : p; }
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
/* Part 14: viewIndex with hysteresis. prev = the view shown now (-1 = none yet); it stays until the camera is IMP_VIEW_HOLD of a step past
 * the boundary to a neighbour. */
export function viewHold(prev, x, z, yaw, cx, cz) {
  const vi = viewIndex(x, z, yaw, cx, cz);
  if (prev < 0 || vi === prev) return vi;
  const step = TAU / IMP_VIEWS, rel = wrap(Math.atan2(cx - x, cz - z) - yaw - prev * step);
  return Math.abs(rel) > step * (.5 + IMP_VIEW_HOLD) ? vi : prev;
}
/* A fan's fixed variant from its index in the seat list: figure, phase in the cycle, and a rank deciding who stands first. */
export function fanVariant(i, seed = 1421) {
  return { fig: Math.floor(hash(i, seed) * IMP_FIGS), phase: hash(i, seed + 1) * TAU, rank: hash(i, seed + 2), wave: hash(i, seed + 3) < IMP_WAVE_SHARE };
}
/* Pose index from the eased excitement ex (0..1) only, never from the clock: the share standing grows from 0 at IMP_STAND_EX to
 * IMP_STAND_HOT at 1, by rank, so more excitement only adds standers and a steady ex never changes anyone's pose. */
export function fanPose(v, ex = 0) {
  const e = (Math.min(1, Math.max(0, ex)) - IMP_STAND_EX) / (1 - IMP_STAND_EX);
  if (!(v.rank < IMP_STAND_HOT * e)) return 0;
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
const BOX_LEAN = .4, BOX_BACK = .22;                 /* box figures: torso tilt (rad) of the 'lean' and 'back' seated poses */
const SEAT_Y = .35, SKIN_I = [0, 2, 1, 3];          /* seat surface above the row floor (the capsule crowd's torso bottom was .31) */
/* Plain-clothes figure fig in pose p as boxes and balls in the fan's local frame (front = +z, metres, y up from the seat plane).
 * Part: { k: 'box' | 'ball', m: 'shirt' | 'pants' | 'skin' | 'hair' | 'shoe', c: [x, y, z], s: [w, h, d] (ball: s[0] = r), rx: x tilt rad }.
 * The baker turns each into a mesh; 'shirt' is drawn white and also marks the shirt mask (the card tints it per fan). */
export function figureParts(fig, p) {
  const wide = [1, 1.12, .92, 1.25][fig], cap = fig === 1, long = fig === 2, out = [], P = (k, m, c, s, rx = 0) => out.push({ k, m, c, s, rx });
  const sit = p === 0 || p === IMP_SIT2_ROW, alt = p === IMP_SIT2_ROW ? IMP_SIT2[fig] : '', hipY = sit ? SEAT_Y + .08 : .86, tw = .34 * wide, td = .2 * wide, th = .5;
  const tilt = alt === 'lean' ? BOX_LEAN : alt === 'back' ? -BOX_BACK : sit ? -.08 : 0, hz = Math.sin(tilt) * th, neck = hipY + Math.cos(tilt) * th;   /* #1709: the torso tips about the hip; head and shoulders go with it */
  P('box', 'shirt', [0, hipY + Math.cos(tilt) * th / 2, hz / 2 + (sit && !alt ? -.02 : 0)], [tw, th, td], tilt);   /* torso */
  P('ball', 'skin', [0, neck + .14, hz + (sit ? .01 : 0)], [.105]);                                    /* head */
  P('ball', 'hair', [0, neck + .18, hz + (sit ? -.01 : -.02)], [.1]);                                  /* hair cap (behind / over the face) */
  if (cap) P('box', 'shirt', [0, neck + .25, hz + .05], [.2, .05, .22]);                               /* ball cap, in the shirt colour */
  if (long) P('box', 'hair', [0, neck + .06, hz - .07], [.2, .2, .06]);                                /* long hair down the back */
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
    else if (alt === 'cross') { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [s * .04, neck - .24 - s * .03, td / 2 + .05], [tw * .8, .08, .08]); }   /* forearms across the chest */
    else if (alt === 'chin' && s > 0) { P('box', 'shirt', [shX, neck - .14, .04], [.1, .26, .1]); P('box', 'skin', [shX * .5, neck - .04, .12], [.08, .24, .08]); }       /* one forearm up, hand at the mouth */
    else if (alt === 'lean') { P('box', 'shirt', [shX, neck - .14, hz], [.1, .26, .1]); P('box', 'skin', [shX * .8, SEAT_Y + .12, .3], [.08, .08, .2]); }                 /* forearms on the knees */
    else if (sit) { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [shX * .8, SEAT_Y + .16, .14], [.08, .08, .26]); }
    else { P('box', 'shirt', [shX, neck - .14, 0], [.1, .26, .1]); P('box', 'skin', [shX, neck - .4, 0], [.08, .28, .08]); }
  }
  for (const q of out) if (q.m === 'skin' && q.k === 'ball') q.tone = SKIN_I[fig];
  return out;
}
/* The atlas cell a fan shows: view from the camera (held, viewHold), row from its variant and pose. Returns [u0, v0, view]
 * (cell size = 1 / atlasSize cols, rows); pass the view back as prev next time. */
export function fanCell(v, x, z, yaw, cx, cz, ex, prev = -1) {
  const view = viewHold(prev, x, z, yaw, cx, cz), c = atlasCell(v.fig, fanRow(v, x, z, ex), view);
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
  const A = new Float32Array(people.length * 6), hex = new Uint32Array(people.length);
  people.forEach((f, i) => { A.set([f.wx, f.wy, f.wz, f.ry, 0, f.k], i * 6); hex[i] = f.shirt >>> 0; });
  return { A, hex };
}
/* #1465 B item 4 (crowd overdraw): play.html draws a prefix of its fan list per quality tier and when the frame guard sheds crowd cards
 * (60 % / 35 %). The prefix was a uniform random subset; crowdOrder makes it a weighted one, so the far stands (tiny on screen, every card
 * an alphaTest quad over the stand) thin out first and the near stands keep their fans. Weight 1 within FAN_NEAR m of the plate, falling
 * linearly to FAN_FAR_W at FAN_FAR m (outfield stands start at about 111 m, game.js OF_R). Order: exponential race, key = -ln(u) / w
 * ascending (a prefix is a weighted sample without replacement). Every fan is still drawn at density 1; only who goes first changes. */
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
export const SIT_ARM = [-.6, .8], STAND_ARM = [0, 1], WAVE_ARM = [-2.6, .95];   /* [rotation.x, scale.y] */
/* #1709: the second seated poses on the players' body. arms = [-x arm, +x arm], each [rotation.x, scale.y, rotation.z] (z turns the arm across
 * the body: > 0 brings the -x arm inward, < 0 the +x arm); trunk = forward lean of the upper body (rad, < 0 = back); head = the neck's own
 * turn about x, so a fan who leans still looks at the field. */
export const SIT2_BODY = {
  chin: { arms: [SIT_ARM, [-2, .45, -.7]], trunk: .12, head: -.05 },                      /* one hand up at the mouth, the other on the lap */
  lean: { arms: [[-.35, .86, .12], [-.35, .86, -.12]], trunk: .5, head: -.4 },             /* forward, forearms toward the knees */
  cross: { arms: [[-.62, .72, .7], [-.8, .74, -.66]], trunk: -.04, head: 0 },              /* arms folded over the chest, one a little above the other */
  back: { arms: [[-.5, .85, .14], [-.5, .85, -.14]], trunk: -.2, head: .14 },              /* slouched back, hands on the thighs */
};
export function bodyPose(fig, p) {
  const B = BODY, build = IMP_BUILDS[fig], k = IMP_BUILD_H[build] / B.REF_H, alt = p === IMP_SIT2_ROW ? SIT2_BODY[IMP_SIT2[fig]] : null, sit = p === 0 || !!alt;
  const ankle = Math.hypot(B.THIGH, B.SHIN);
  const leg = sit ? [-Math.atan2(B.THIGH, B.SHIN), (ankle + B.FOOT_H) / B.LEG_LEN] : [0, 1];
  const drop = sit ? B.HIP_Y - B.SHIN - B.FOOT_H : 0;      /* body units; the baker moves the figure down by drop * k */
  const arms = alt ? alt.arms : [sit ? SIT_ARM : STAND_ARM, p === 2 ? WAVE_ARM : sit ? SIT_ARM : STAND_ARM];
  return { build, head: IMP_HEADS[fig], k, leg, arms, drop, trunk: alt ? alt.trunk : 0, neck: alt ? alt.head : 0 };
}
/* Highest point of a posed body (m above the row floor): head top, or the raised hand's tip (arm length x scale.y along the arm line). */
export function bodyTop(fig, p) {
  const B = BODY, q = bodyPose(fig, p), [ax, as] = q.arms[1];
  const head = B.HEAD_TOP + (q.head === 'cap' ? .03 : 0), hand = B.SH_Y - Math.cos(ax) * B.ARM_LEN * as;
  return (Math.max(head, hand) - q.drop) * q.k;
}
