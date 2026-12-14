/* #1678 part 7 (kit as real shapes): the batting helmet shell. Pure layout, no three.js (checked by tests/helmet_shape.check.mjs).
 * The helmet was the cap's smooth dome, a bit bigger, with the cap's top button on it: from the plate camera it read as a
 * swim cap. A batting helmet is a hard shell with no button, a row of vent openings over the crown, and a back that flares
 * out over the nape. helmetPuff(th, h) is the extra radius (fraction of the shell radius) at angle th (0 = straight ahead,
 * +pi/2 = the ear-flap side) and height h (0 = band, 1 = top), the same frame as cap_panels.js. Vents are shallow recesses
 * (negative), so they spend part of HELMET_GAP; the flare is positive and only at the back, so the brim and the ear flap
 * stay where they were. */
export const HSHELL = {
  /* Vent recesses: centre angle, centre height, half size across (rad) and up (h units); smooth bowl, depth = fraction of radius */
  vents: [
    { th: .42, h: .74, rt: .2, rh: .1 }, { th: -.42, h: .74, rt: .2, rh: .1 },        /* front pair, either side of the centre line */
    { th: 1.35, h: .58, rt: .22, rh: .1 }, { th: -1.35, h: .58, rt: .22, rh: .1 },    /* side vents above the ears */
    { th: 2.55, h: .66, rt: .22, rh: .1 }, { th: -2.55, h: .66, rt: .22, rh: .1 },    /* rear pair */
  ],
  ventDepth: .045,   /* Recess depth at a vent centre, fraction of the shell radius (about 5-6 mm on a 12-13 cm shell) */
  flare: .05,        /* Back flare at the band, fraction of the radius (about 6 mm): the shell kicks out over the nape */
  flareH: .38,       /* ...fading to zero by this height */
  flarePow: 1.5,     /* Exponent on -cos th: the flare is the back only and is zero from the ears forward */
};
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI };
/* One vent's recess (<= 0): a smooth bowl, (1 - d^2)^2 inside the ellipse, zero with zero slope on its edge */
export function ventAt(V, th, h) {
  const a = wrap(th - V.th) / V.rt, b = (h - V.h) / V.rh, d2 = a * a + b * b;
  return d2 >= 1 ? 0 : -HSHELL.ventDepth * (1 - d2) ** 2;
}
export function flareAt(th, h) {
  const back = Math.max(0, -Math.cos(th)), up = Math.max(0, 1 - Math.max(0, h) / HSHELL.flareH);
  return HSHELL.flare * back ** HSHELL.flarePow * up * up;
}
export function helmetPuff(th, h) {
  let p = flareAt(th, h);
  for (const V of HSHELL.vents) p += ventAt(V, th, h);
  return p;
}
