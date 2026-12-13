/* #1678 part 3 (kit as real shapes): six-panel cap crown. Pure layout, no three.js (checked by tests/cap_panels.check.mjs).
 * A ball cap is six cloth panels sewn along seams that run from the band to the button; the cloth puffs out between the seams,
 * so the crown reads as panels, not one smooth dome. capPanelPuff(th, h) is the extra radius (as a fraction of the shell radius)
 * at angle th (0 = straight ahead, seams at multiples of 60 deg, so the front seam sits under the logo as on a structured cap)
 * and height h (0 = band, 1 = button). Zero on every seam, at the band (the brim and the band stay where they were) and at the
 * button; never negative (the shell only grows, so the cap never clips the head). */
export const PANEL = {
  n: 6,          /* Panels around the crown */
  puff: .022,    /* Peak outward bulge of a panel centre, fraction of the shell radius (about 2 mm on a 9-10 cm head radius) */
  sharp: .55,    /* Exponent on |sin|: < 1 gives a V crease at the seam and a round panel between */
  hPow: .8,      /* Height profile sin(pi h)^hPow: zero at the band and at the button, fullest around mid-crown */
};
/* Shell segments must be a multiple of PANEL.n so every seam lands on a vertex column (a crease needs a vertex on it) */
export const capSegOk = seg => seg % PANEL.n === 0 && seg >= PANEL.n * 4;
export function capPanelPuff(th, h) {
  if (!(h > 0 && h < 1)) return 0;
  const across = Math.abs(Math.sin(th * PANEL.n / 2)) ** PANEL.sharp, up = Math.sin(Math.PI * h) ** PANEL.hPow;
  return PANEL.puff * across * up;
}
