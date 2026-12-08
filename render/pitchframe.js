/* Pitch shot composed for a portrait phone (#1457 part 1, item a). Pure: no three.js, no DOM, no clock.
 * The broadcast seat (auto) is a 5.5 deg centre-field lens 112 m out, framed for a wide telecast; cropped on an upright phone the batter is
 * about 14 % of the screen height. On a portrait screen the auto seat becomes a low camera behind the umpire looking out at the mound:
 * the batter-catcher-umpire group fills the middle band of the frame (at least PORTRAIT_GROUP_MIN of its height), the pitcher stands
 * above them, and the ball's flight runs between the two. Camera only: no event timing, no pose, no engine input (rules 10 and 12).
 * Landscape keeps the seat it was given. render/game.js loads this by dynamic import; `?off=portraitcam` keeps the old shot. */
export const PORTRAIT_MAX_ASPECT = 1;                        /* width / height below this is a portrait screen */
export const PORTRAIT_CAM = [0, 3.4, 11.5];                  /* m: behind the umpire (2.6 m back), in front of the backstop net (20 m) */
export const PORTRAIT_AIM = [0, -2.6, -12];                  /* m: a look-down direction (below the dirt on purpose) that puts the plate
                                                                group in the middle band, clear of the HUD on the bottom edge */
export const PORTRAIT_FOV = 38;                              /* deg, vertical; a 390 x 844 screen sees about 18 deg across */
export const PORTRAIT_GROUP_MIN = 1 / 3;                     /* the plate group's share of the frame height the owner asked for */
export const PORTRAIT_FLOOR = -.4;                           /* screen y (-1 bottom): figures stay above the lower 30 %, where the HUD sits */
const SHOT = Object.freeze({ x: PORTRAIT_CAM[0], y: PORTRAIT_CAM[1], z: PORTRAIT_CAM[2], tx: PORTRAIT_AIM[0], ty: PORTRAIT_AIM[1], tz: PORTRAIT_AIM[2],
  fov: PORTRAIT_FOV, cam: true, auto: true, portrait: true });
export const isPortrait = aspect => typeof aspect === 'number' && aspect > 0 && aspect < PORTRAIT_MAX_ASPECT;
/* The seat to draw: the portrait shot when `seat` is the auto broadcast seat and the screen is upright, else `seat` itself. */
export function pitchSeat(seat, aspect) { return seat && seat.auto && isPortrait(aspect) ? SHOT : seat; }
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
