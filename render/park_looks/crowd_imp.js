/* render/park_looks/crowd_imp.js: the plan for the impostor crowd (#1421 D). Pure (no three.js, no DOM), so a check can run it.
 * A few seated figures in plain clothes are baked (at load, from the same body as the players) into one atlas: a column per view
 * angle around the fan, a row per figure and pose. Each fan in crowd_seats.js becomes one camera-facing card that reads its cell.
 * Far away a crowd is coloured, moving noise (owner bar): sitting most of the time, an occasional stand or wave, more when excited.
 * This file: atlas layout, which view a camera sees, a fan's fixed variant and its pose at a time. Wiring into look_b1.js is the next part. */
export const IMP_VIEWS = 8;                         /* views around the fan; view 0 = seen from straight in front */
export const IMP_FIGS = 4;                          /* figure variants (build, clothes cut) */
export const IMP_POSES = ['sit', 'stand', 'wave'];
export const IMP_CELL = [64, 96], IMP_CELL_PHONE = [32, 48];   /* cell size in px (w, h); the phone step halves it */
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
