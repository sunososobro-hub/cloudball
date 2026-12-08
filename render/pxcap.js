/* #1465 B item 3: cap the render pixel ratio by pixel count, not by ratio. Tier 0 allowed ratio 2, so a 4K or HiDPI
 * desktop pushed four times the pixels through post (AO, bloom, FXAA) and the per-pixel ground. Pure: game.js tierRatio
 * passes the tier's ratio (min of devicePixelRatio and the tier's max) and the CSS canvas size; the guard's render
 * scale is applied after this cap, so it still sheds below it. ?off=pxcap = old behaviour. */
export const PX_CAP = 2560 * 1440; // about 1440p worth of drawing-buffer pixels

/* Returns the ratio to use: `want` when w x h x want^2 fits in `cap`, else the ratio that fills `cap` exactly.
 * Never raises the ratio; bad sizes (0, NaN, minimised window) leave it as asked. */
export function capRatio(want, w, h, cap = PX_CAP) {
  if (!(want > 0) || !(w > 0) || !(h > 0) || !(cap > 0)) return want;
  if (w * h * want * want <= cap) return want;
  return Math.sqrt(cap / (w * h));
}
