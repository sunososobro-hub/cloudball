/* Pitch shot composed for a portrait phone (#1457 part 1, item a). Pure: no three.js, no DOM, no clock.
 * The broadcast seat (auto) is a 5.5 deg centre-field lens 112 m out, framed for a wide telecast; cropped on an upright phone the batter is
 * about 14 % of the screen height. On a portrait screen the auto seat becomes a low camera behind the umpire looking out at the mound:
 * the batter-catcher-umpire group fills the middle band of the frame (at least PORTRAIT_GROUP_MIN of its height), the pitcher stands
 * above them, and the ball's flight runs between the two. Camera only: no event timing, no pose, no engine input (rules 10 and 12).
 * Landscape (part 4): the same centre-field telecast seat on a tighter lens, aimed lower so the pitcher and the plate group sit in the
 * middle of the frame instead of its lower half (batter about 24 % of the height, was 17 %), all of them above the player bar and the scorebug. render/game.js loads this by dynamic import;
 * `?off=portraitcam` keeps the old portrait shot, `?off=widecam` the old landscape lens. */
export const PORTRAIT_MAX_ASPECT = 1;                        /* width / height below this is a portrait screen */
export const PORTRAIT_CAM = [0, 3.4, 11.5];                  /* m: behind the umpire (2.6 m back), in front of the backstop net (20 m) */
export const PORTRAIT_AIM = [0, -2.6, -12];                  /* m: a look-down direction (below the dirt on purpose) that puts the plate
                                                                group in the middle band, clear of the HUD on the bottom edge */
export const PORTRAIT_FOV = 38;                              /* deg, vertical; a 390 x 844 screen sees about 18 deg across */
export const PORTRAIT_GROUP_MIN = 1 / 3;                     /* the plate group's share of the frame height the owner asked for */
export const PORTRAIT_FLOOR = -.4;                           /* screen y (-1 bottom): figures stay above the lower 30 %, where the HUD sits */
export const LANDSCAPE_FOV = 4;                              /* deg, vertical; the telecast seat had 5.5 */
export const LANDSCAPE_AIM_Y = -.8;                          /* m at the plate: below the dirt on purpose, lifts the pitcher's feet clear of the bottom HUD */
export const LANDSCAPE_FLOOR = -.55;                         /* screen y: the player bar and the scorebug fill the band under this on an 844 x 390 screen */
export const LANDSCAPE_TOP = .8;                             /* screen y: the corner buttons sit above this */
const SHOT = Object.freeze({ x: PORTRAIT_CAM[0], y: PORTRAIT_CAM[1], z: PORTRAIT_CAM[2], tx: PORTRAIT_AIM[0], ty: PORTRAIT_AIM[1], tz: PORTRAIT_AIM[2],
  fov: PORTRAIT_FOV, cam: true, auto: true, portrait: true });
export const isPortrait = aspect => typeof aspect === 'number' && aspect > 0 && aspect < PORTRAIT_MAX_ASPECT;
const WIDE = new WeakMap();
const wideOf = seat => { let w = WIDE.get(seat); if (!w) { w = Object.freeze({ ...seat, ty: LANDSCAPE_AIM_Y, fov: LANDSCAPE_FOV, wide: true }); WIDE.set(seat, w); } return w; };
/* The seat to draw: for the auto broadcast seat the portrait shot on an upright screen, the tighter telecast lens on a landscape one
 * (unless `wide` is false); any other seat, or no usable aspect, is `seat` itself. The same seat object comes back every frame. */
export function pitchSeat(seat, aspect, wide = true) {
  if (!seat || !seat.auto || !(aspect > 0)) return seat;
  return isPortrait(aspect) ? SHOT : wide && !seat.portrait ? wideOf(seat) : seat;
}
/* Where a world point lands on screen for a seat (pinhole camera, level horizon, vertical fov): [x, y] in -1..1 when on screen, null behind.
 * For checks and probes; game.js aims the real camera with the same eye, target and fov. */
export function project(seat, aspect, p) {
  const c = [seat.x, seat.y, seat.z], f = [seat.tx - c[0], seat.ty - c[1], seat.tz - c[2]], n = Math.hypot(...f);
  for (let i = 0; i < 3; i++) f[i] /= n;
  const rn = Math.hypot(f[0], f[2]), r = [-f[2] / rn, 0, f[0] / rn], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  if (!(z > 0)) return null;
  const T = Math.tan(seat.fov * Math.PI / 360);
  return [(d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / z / (T * aspect), (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / z / T];
}

/* During the walk-up, dolly back behind the plate and slide part way towards the
 * incoming hitter. Anchor the pitch at the same height over home. The on-deck
 * model and the live batter share one signed weight at their hand-off. */
const ramp = x => { const t = Math.min(1, Math.max(0, x)); return t*t*(3-2*t); };
export function entryWeight(boxX, metresLeft) {
  return Math.sign(boxX) * (1 - ramp((metresLeft - 4.6) / 4.5));
}
export function portraitEntry(aspect, weight, z) {
  if (!weight || !isPortrait(aspect)) return null;
  const w = Math.abs(weight);
  /* The detour behind the umpire (z=4.2) needs the full pullback.
   * Follow him in to the hand-off (z=1), then use the last stride to
   * settle. Even at the narrowest aspect the eye stays inside the net. */
  const detour = ramp((z - 1) / 3.2);
  const near = Math.max(1, Math.min(5, 6.7/aspect - 11.1));
  const far = Math.min(8, Math.max(4, 3.05/aspect + 1.2));
  const back = w * (near + (far-near)*detour);
  const pan = weight * (1.16 + .27*detour);
  const slope = (SHOT.y - SHOT.ty) / (SHOT.z - SHOT.tz);
  return { x: pan, z: SHOT.z + back, tx: pan, ty: SHOT.ty - slope * back * SHOT.tz / (SHOT.z + back) };
}
