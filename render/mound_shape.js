/* render/mound_shape.js: the regulation pitcher's mound as a pure height function (#1670 part 1). No three.js, no DOM: the max
 * mound prop (props/mound.js), the bullpen mounds (props/bullpens.js) and, from part 2 on, whatever stands on the game mound
 * (pitcher, visit, a fielder crossing, the rolling ball) read the same numbers from here. Display only (rules 10, 12).
 * Rule book shape (OBR 2.01 / diagram 2), in metres:
 *   rubber 10 in above home plate; mound = 18 ft circle whose centre is 18 in in front of the rubber's front edge;
 *   a level table 5 ft wide and 34 in deep round the rubber (6 in in front of it, 18 in to each side, 22 in behind it);
 *   from 6 in in front of the rubber the surface falls 1 in per ft toward home, which reaches the infield level exactly at the
 *   front of the circle (9 ft + 18 in - 6 in = 10 ft of slope = 10 in). The back and the sides are not ruled: they blend down.
 * Frame: world, home plate at the origin, pitcher toward -z (the rubber's front edge is its +z edge). */
const IN = .0254, FT = .3048;
const RUBBER = [-.3, .3, -18.5, -18.35];          /* x0, x1, z0, z1 of the game's rubber (24 in x 6 in); props/mound.js cuts it out */
export const MOUND_REG = {
  H: 10 * IN,                                      /* crown: the rubber's height above home plate, .254 m. The one mound height */
  R: 9 * FT,                                       /* 18 ft circle */
  SLOPE: IN / FT,                                  /* front fall: 1 in per ft */
  RUBBER,
  C: [0, RUBBER[3] + 18 * IN],                     /* centre (x, z): 18 in in front of the rubber's front edge */
  SLOPE_Z: RUBBER[3] + 6 * IN,                     /* the front slope starts 6 in in front of the rubber */
  TABLE: [RUBBER[0] - 18 * IN, RUBBER[1] + 18 * IN, RUBBER[2] - 22 * IN, RUBBER[3] + 6 * IN],   /* level table: x0, x1, z0, z1 */
  RIM: .25,                                        /* the last metres inside the circle ease onto the infield (the ruled front is already < 1 in there) */
};

const sat = x => x < 0 ? 0 : x > 1 ? 1 : x, smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* Height of the regulation mound above the infield at world (x, z), metres: H on the table, the ruled 1 in / ft plane toward home
   (exact across the table width until RIM from the circle), smooth falls to 0 at the circle on the sides and the back, 0 outside the circle. */
export function regMoundY(x, z) {
  const M = MOUND_REG, dx = x - M.C[0], dz = z - M.C[1], r2 = dx * dx + dz * dz;
  if (r2 >= M.R * M.R) return 0;
  const [tx0, tx1, tz0] = M.TABLE, hw = (tx1 - tx0) / 2, ax = Math.abs(x - (tx0 + tx1) / 2);
  const front = sat(1 - Math.max(0, z - M.SLOPE_Z) * M.SLOPE / M.H);                 /* the ruled plane, a function of z only */
  const dT = Math.hypot(Math.max(0, ax - hw), Math.max(0, tz0 - z)), dE = M.R - Math.sqrt(r2);   /* m outside the table's strip (table + everything in front of it), m inside the circle */
  const fall = 1 - smooth(0, 1, dT / (dT + dE));                                     /* sides and back: 1 on the strip, 0 at the circle */
  return M.H * front * fall * smooth(0, M.RIM, dE);
}

/* Steepest fall of the surface at (x, z), rise over run, by central differences over `e` metres (for checks and for feet). */
export function regMoundSlope(x, z, e = .01) {
  return Math.hypot(regMoundY(x + e, z) - regMoundY(x - e, z), regMoundY(x, z + e) - regMoundY(x, z - e)) / (2 * e);
}
