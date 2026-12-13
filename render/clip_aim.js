/* #1673 part 1: which way a throwing clip throws, and the turn that puts that on the figure's own forward (+z). Pure: no three.js, no DOM,
 * no clock (tests/clip_aim.check.mjs runs it on the real clip).
 * Why: the performer of the pitch clip (CMU 124_01) strides and throws about 24 deg to his glove side of the clip's own forward (+z). Played
 * as it was, the pitcher's stride, release and follow-through all pointed 24 deg off the plate: on the rig his chest was 63 deg past the
 * plate line at the release and 90 deg in the follow-through (he bowed toward the base line, the owner's "throw behind the back" frame of #1673).
 * The clip is a decoded cloudball-mocap/1 clip (render/players.js decodeClip): { fps, n, names, nj, parent, rest, rot, pos, release }.
 * Clip space: +z forward, +x the performer's left, positions in hip heights. Angles are about +y, 0 = +z, positive toward +x.
 *   clipFK(c, frame)                -> name => [x, y, z] of a joint at an integer frame (forward kinematics on the clip's own skeleton)
 *   clipStrideLine(c, t0)           -> rad: bearing of the line from the pivot ankle at the set (clip time t0) to the stride ankle at the release frame
 *   clipAimYaw(c, t0, mirror)       -> rad: turn about +y that puts the stride line on +z (mirror = the clip is played x-mirrored)
 *   turnXZ(x, z, yaw)               -> [x, z] turned by yaw about +y (same sense as a three.js rotation.y)
 *   clipFacing(c, frame, yaw)       -> { hips, chest } rad: where the hip line and the shoulder line face at that frame, after the turn
 *   clipHandBearing(c, frame, yaw)  -> rad: horizontal direction the throwing hand moves from frame to frame + 1, after the turn */
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qrot = (q, v) => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const sideOf = hand => hand === 'left' ? 'Left' : 'Right', otherSide = s => s === 'Left' ? 'Right' : 'Left';
const frameOf = (c, f) => Math.max(0, Math.min(c.n - 1, Math.round(f)));

export function clipFK(c, frame) {
  const f = frameOf(c, frame), W = [], P = [];
  for (let j = 0; j < c.nj; j++) {   /* clip joints come parent first */
    const a = (f * c.nj + j) * 4, n = Math.hypot(c.rot[a], c.rot[a + 1], c.rot[a + 2], c.rot[a + 3]) || 1,
      q = [c.rot[a] / n, c.rot[a + 1] / n, c.rot[a + 2] / n, c.rot[a + 3] / n], pj = c.parent[j];
    if (pj < 0) { W[j] = q; P[j] = [c.pos[f * 3], c.pos[f * 3 + 1], c.pos[f * 3 + 2]] }
    else { W[j] = qmul(W[pj], q); const o = qrot(W[pj], c.rest[j]); P[j] = [P[pj][0] + o[0], P[pj][1] + o[1], P[pj][2] + o[2]] }
  }
  return name => P[c.names.indexOf(name)];
}
export function clipStrideLine(c, t0 = 0) {
  const s = sideOf(c.release && c.release.hand), piv = clipFK(c, t0 * c.fps)('foot' + s), lead = clipFK(c, c.release.frame)('foot' + otherSide(s));
  return Math.atan2(lead[0] - piv[0], lead[2] - piv[2]);
}
export function clipAimYaw(c, t0 = 0, mirror = false) {
  if (!c || !c.release || !(c.release.frame >= 0)) return 0;
  const a = clipStrideLine(c, t0);
  return Number.isFinite(a) ? (mirror ? a : -a) : 0;   /* the mirror flips x, so the line and its fix flip with it */
}
export const turnXZ = (x, z, yaw) => { const s = Math.sin(yaw), k = Math.cos(yaw); return [x * k + z * s, z * k - x * s] };
const facing = (L, R, yaw) => { const [fx, fz] = turnXZ(-(L[2] - R[2]), L[0] - R[0], yaw); return Math.atan2(fx, fz) };   /* L - R = +x at rest -> faces +z */
export function clipFacing(c, frame, yaw = 0) {
  const J = clipFK(c, frame);
  return { hips: facing(J('thighLeft'), J('thighRight'), yaw), chest: facing(J('upperArmLeft'), J('upperArmRight'), yaw) };
}
export function clipHandBearing(c, frame, yaw = 0) {
  const n = 'hand' + sideOf(c.release && c.release.hand), a = clipFK(c, frame)(n), b = clipFK(c, frame + 1)(n), [x, z] = turnXZ(b[0] - a[0], b[2] - a[2], yaw);
  return Math.atan2(x, z);
}
