/* render/stand.js: everyone stands on the drawn mound (#1670 part 2). Pure: no three.js, no DOM.
 * The poses in game.js put every figure's feet at y 0 (about 15 places set g.position.y), so the surface is added at draw time,
 * just before the frame is drawn, and taken off right after: no pose, check or probe ever sees the lift (rules 10, 12: display only).
 * `surf(x, z)` is the height of whatever mound is drawn there (0 where none is): today props/mound.js moundY on `max`, 0 on the
 * painted tiers; when the drawn mound becomes the regulation one (render/mound_shape.js regMoundY) everyone follows with no change here.
 * The ball: a ball in the air keeps the engine's height; only a ball lower than the surface (rolling over the mound) is raised onto it. */

/* Raise each visible figure `f.g.position.y` by surf(x, z) under it. Returns the undo (call it after the draw): it takes off exactly
   what was added, so a pose that reads y next frame finds its own number. Figures with no group or hidden ones are left alone, and
   with `root` given only figures whose group hangs straight off it (position = world position) are lifted. */
export function liftFigures(figs, surf, root) {
  const done = [];
  for (const f of figs) {
    const g = f && f.g;
    if (!g || g.visible === false || (root && g.parent !== root)) continue;
    const p = g.position, h = surf(p.x, p.z);
    if (!(h > 0)) continue;
    p.y += h; done.push([p, h]);
  }
  return () => { for (const [p, h] of done) p.y -= h; done.length = 0; };
}

/* The ball's drawn height: never below the surface plus its radius. Returns the lift added (0 for a ball in the air or off the mound). */
export function ballFloor(y, x, z, r, surf) {
  const h = surf(x, z);
  return h > 0 && y < h + r ? h + r - y : 0;
}
