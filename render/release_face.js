/* #1673 part 2: a fielder who throws is facing the target at the release. Pure: no three.js, no DOM, no clock (tests/release_face.check.mjs).
 * Why: the throw sites in game.js (rundown 1B/SS, pickoff back-throws, catcher, pitcher) set the body yaw from the walk or the catch, then run
 * `throwPose`, which only moves the arms and the chest (THR_YAW, -14 deg at the release). A thrower still facing his walk released
 * the ball sideways or behind him. `throwPose` now turns the body from the yaw it was given onto the target during the transfer (plant, turn,
 * throw), so the release is always on the target line; the engine's event time does not move (rules 10, 12).
 *   relYaw(from, to)        -> rad about +y, 0 = +z (a three.js rotation.y that faces `to` from `from`, both [x, z])
 *   turnArc(cur, want, k)   -> rad: cur turned the short way toward want by k (0..1)
 *   faceErr(yaw, want)      -> rad, 0..PI: angle between two yaws
 *   REL_TURN_END            -> share of the transfer by which the turn is finished (the hands still swap, the feet are set before the arm comes up)
 *   REL_FACE_TOL            -> rad: allowed angle between the hips and the first ball direction at the release */
export const REL_TURN_END = .8, REL_FACE_TOL = 12 * Math.PI / 180;
const TAU = 2 * Math.PI;
export const relYaw = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]);
export const faceErr = (a, b) => Math.abs(((a - b) % TAU + 3 * Math.PI) % TAU - Math.PI);
export const turnArc = (cur, want, k) => cur + (((want - cur) % TAU + 3 * Math.PI) % TAU - Math.PI) * Math.min(1, Math.max(0, k));
