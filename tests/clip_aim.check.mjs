/* #1673 part 1: the pitch clip throws at the plate. Plain Node; the module is run on the real clip (assets/mocap/pitch_124_01.json), not read.
 * The clip's performer strides and throws ~24 deg off the clip's own forward; render/clip_aim.js measures that and game.js turns the clip by it.
 * Checked here, after the turn: the stride line is on the plate line, the throwing hand moves at the plate when it is fastest, hips and chest
 * face the plate within PITCH_FACE_TOL at the release frame; and the same numbers without the turn fail (the bug of the owner's frame). */
import { readFileSync } from 'node:fs';
import { clipFK, clipStrideLine, clipAimYaw, turnXZ, clipFacing, clipHandBearing } from '../render/clip_aim.js';
const bad = [], deg = r => r * 180 / Math.PI, f1 = r => deg(r).toFixed(1);
const PM_START = 1.2;            /* render/game.js PM_START: clip time of the set, where the pitcher stands on the rubber */
const PITCH_FACE_TOL = 45;       /* deg: hips and chest within this of the plate line when the ball leaves the hand */
const STRIDE_TOL = .5;           /* deg: the stride line after the turn */
const HAND_TOL = 15;             /* deg: the throwing hand's horizontal direction at its fastest frame (30 fps clip: one frame is ~10 deg of arc) */
const COIL_MAX = 100;            /* deg: from the set to the release he is closed (side on) at most this far: never his back to the batter */
const decode = d => {            /* same fields as render/players.js decodeClip (cloudball-mocap/1) */
  const i16 = s => { const b = Buffer.from(s, 'base64'); return new Int16Array(b.buffer, b.byteOffset, b.length / 2) }, names = d.joints.map(j => j.name);
  return { fps: d.fps, n: d.frames, names, nj: names.length, parent: d.joints.map(j => names.indexOf(j.parent)), rest: d.joints.map(j => j.rest),
    rot: Float32Array.from(i16(d.rot), v => v / d.rotQ), pos: Float32Array.from(i16(d.pos), v => v / d.posQ), release: d.release };
};
const c = decode(JSON.parse(readFileSync(new URL('../assets/mocap/pitch_124_01.json', import.meta.url), 'utf8'))), rf = c.release.frame;

/* the maths: turnXZ is a turn about +y in the three.js sense, FK keeps bone lengths */
{ const [x, z] = turnXZ(0, 1, Math.PI / 2); if (Math.abs(x - 1) > 1e-9 || Math.abs(z) > 1e-9) bad.push('turnXZ(0,1,90deg) should be +x');
  const A = clipFK(c, 40), B = clipFK(c, rf), len = J => Math.hypot(...J('shinLeft').map((v, i) => v - J('footLeft')[i]));
  if (Math.abs(len(A) - len(B)) > 1e-4) bad.push(`FK changes the shin length: ${len(A)} vs ${len(B)}`); }

const raw = clipStrideLine(c, PM_START), yaw = clipAimYaw(c, PM_START, false), yawM = clipAimYaw(c, PM_START, true);
if (!(Math.abs(deg(raw)) > 10 && Math.abs(deg(raw)) < 40)) bad.push(`the clip's stride line is ${f1(raw)} deg off its forward; expected the known 10-40 (new clip? re-measure)`);
if (Math.abs(yaw + raw) > 1e-12) bad.push('clipAimYaw must undo the stride line');
if (Math.abs(yaw + yawM) > 1e-12) bad.push('a mirrored clip needs the opposite turn');
if (clipAimYaw(null) !== 0 || clipAimYaw({ release: null }) !== 0) bad.push('no clip / no release mark -> no turn');

/* stride line after the turn */
{ const piv = clipFK(c, PM_START * c.fps)('footRight'), lead = clipFK(c, rf)('footLeft'), [x, z] = turnXZ(lead[0] - piv[0], lead[2] - piv[2], yaw), a = Math.atan2(x, z);
  if (c.release.hand !== 'right') bad.push('this check names the feet of a right-handed performer');
  if (Math.abs(deg(a)) > STRIDE_TOL) bad.push(`stride line after the turn ${f1(a)} deg (> ${STRIDE_TOL})`);
  if (!(z > .8)) bad.push(`stride ${z.toFixed(2)} hip heights toward the plate (want > .8)`); }

/* the hand at its fastest frame goes at the plate */
{ let best = rf, top = 0; for (let f = rf - 4; f <= rf; f++) { const a = clipFK(c, f)('handRight'), b = clipFK(c, f + 1)('handRight'), v = Math.hypot(b[0] - a[0], b[2] - a[2]); if (v > top) { top = v; best = f } }
  const a = clipHandBearing(c, best, yaw), a0 = clipHandBearing(c, best, 0);
  if (Math.abs(deg(a)) > HAND_TOL) bad.push(`throwing hand at its fastest (frame ${best}) moves ${f1(a)} deg off the plate line (> ${HAND_TOL})`);
  if (!(Math.abs(deg(a0)) > HAND_TOL)) bad.push(`without the turn the hand was already on line (${f1(a0)}): the turn is not needed?`); }

/* hips and chest at the release */
const F = clipFacing(c, rf, yaw), F0 = clipFacing(c, rf, 0);
for (const k of ['hips', 'chest']) if (Math.abs(deg(F[k])) > PITCH_FACE_TOL) bad.push(`${k} at the release ${f1(F[k])} deg off the plate line (> ${PITCH_FACE_TOL})`);
if (!(Math.abs(deg(F0.chest)) > PITCH_FACE_TOL)) bad.push(`the unturned clip's chest at the release is ${f1(F0.chest)} deg: the check no longer sees the bug`);
/* set -> release: side on at most (the coil at the leg lift); the follow-through: the chest never turns its back on the plate */
{ let coil = 0, at = 0; for (let f = Math.round(PM_START * c.fps); f < rf; f++) { const S = clipFacing(c, f, yaw), m = Math.max(Math.abs(deg(S.hips)), Math.abs(deg(S.chest))); if (m > coil) { coil = m; at = f } }
  if (coil > COIL_MAX) bad.push(`frame ${at}: closed ${coil.toFixed(1)} deg before the release (> ${COIL_MAX})`);
  let worst = 0; for (let f = rf; f < c.n; f++) worst = Math.max(worst, Math.abs(deg(clipFacing(c, f, yaw).chest)));
  if (worst > 90) bad.push(`follow-through: chest ${worst.toFixed(1)} deg past the plate line (> 90: back to the batter)`); }

if (bad.length) { console.error('clip_aim.check FAILED\n' + bad.join('\n')); process.exit(1) }
console.log(`clip_aim.check OK: stride line ${f1(raw)} -> 0, turn ${f1(yaw)} deg; at the release hips ${f1(F0.hips)} -> ${f1(F.hips)}, chest ${f1(F0.chest)} -> ${f1(F.chest)} (tol ${PITCH_FACE_TOL})`);
