/* #1678 part 6 (kit as real shapes): the fielding glove. Pure layout, no three.js (checked by tests/glove_shape.check.mjs).
 * The old glove was one stretched sphere plus a thumb blob: from any shot it read as a mitten-shaped lump. A fielder's glove is
 * a dished palm (the pocket), four finger stalls fanned out past the palm, a thumb stall, and a laced web between the thumb and
 * the first finger. Frame = the hand socket the glove hangs on (as before): -y runs from the wrist to the finger tips, +x is the
 * pocket side (the catching face), +z is the thumb side. Every part is an ellipsoid (closed, so no holes from any camera);
 * gloveParts() returns plain arrays: leather = palm + stalls (one merged geometry, one draw), web = its own part. */
export const GLOVE = {
  seg: 10, ring: 7,                                  /* Ellipsoid resolution per stall (segments around, rings along) */
  palm: { c: [0, -.072, -.006], r: [.034, .078, .068], seg: 14, ring: 10 },  /* Palm + back of the hand (m) */
  lip: .022,                                         /* Catching face is cut down to this height over the palm centre plane (m): the pocket rim */
  pocket: .024,                                      /* ...and dished a further this much at the centre (m), so the face is a bowl */
  /* Finger stalls, pinky (-z) -> index (+z): base on the palm's far edge, tip curled toward the pocket (+x); r = [thickness x, width z] */
  fingers: [
    { b: [-.004, -.118, -.052], t: [.012, -.218, -.062], r: [.016, .015] },
    { b: [-.004, -.124, -.022], t: [.014, -.235, -.026], r: [.017, .016] },
    { b: [-.004, -.124, .008], t: [.014, -.238, .01], r: [.017, .016] },
    { b: [-.004, -.118, .036], t: [.012, -.226, .044], r: [.017, .016] },
  ],
  thumb: { b: [.004, -.03, .058], t: [.02, -.142, .094], r: [.016, .018] },
  /* Web: a flat laced panel filling the gap between the thumb tip and the first finger; r = [thickness, length, width] */
  web: { r: [.006, .052, .026] },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => mul(a, 1 / len(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/* Closed ellipsoid around centre c: half-length h along the unit axis a, radius rx along u (the axis frame's pocket-side
 * direction) and rz along w; seg x ring grid plus a vertex at each pole. warp(p) may move a vertex (the pocket dish). */
function ellipsoid(c, a, h, rx, rz, seg, ring, warp) {
  let u = sub([1, 0, 0], mul(a, a[0])); u = len(u) < 1e-6 ? [0, 0, 1] : unit(u);
  const w = cross(a, u), pos = [], idx = [], put = p => { const q = warp ? warp(p) : p; pos.push(q[0], q[1], q[2]) };
  put(add(c, mul(a, h)));
  for (let i = 1; i < ring; i++) {
    const ph = i / ring * Math.PI, ca = Math.cos(ph), sa = Math.sin(ph);
    for (let j = 0; j < seg; j++) { const th = j / seg * 2 * Math.PI; put(add(add(c, mul(a, h * ca)), add(mul(u, rx * sa * Math.cos(th)), mul(w, rz * sa * Math.sin(th))))) }
  }
  put(add(c, mul(a, -h)));
  const last = 1 + (ring - 1) * seg, at = (i, j) => 1 + (i - 1) * seg + (j % seg);
  for (let j = 0; j < seg; j++) idx.push(0, at(1, j), at(1, j + 1));
  for (let i = 1; i < ring - 1; i++) for (let j = 0; j < seg; j++) idx.push(at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1));
  for (let j = 0; j < seg; j++) idx.push(last, at(ring - 1, j + 1), at(ring - 1, j));
  return { pos, idx };
}

/* Pocket dish: the catching face (+x) is capped at lip - pocketDepth over the palm centre plane, so it is a bowl deepest at the
 * centre and the rim stands up around it; vertices only move toward the back and never past the centre plane's far side. */
export function pocketDepth(y, z) {
  const P = GLOVE.palm, dy = (y - P.c[1]) / P.r[1], dz = (z - P.c[2]) / P.r[2], k = 1 - dy * dy - dz * dz;
  return k > 0 ? GLOVE.pocket * k : 0;
}
const stall = (s, seg, ring) => { const d = sub(s.t, s.b); return ellipsoid(mul(add(s.b, s.t), .5), unit(d), len(d) / 2, s.r[0], s.r[1], seg, ring) };

/* The web's corners: the thumb tip and the first finger's point level with the thumb tip (its centre sits between them) */
export function webCentre() {
  const T = GLOVE.thumb.t, F = GLOVE.fingers[GLOVE.fingers.length - 1], k = (T[1] - F.b[1]) / (F.t[1] - F.b[1]);
  const fp = add(F.b, mul(sub(F.t, F.b), Math.max(0, Math.min(1, k))));
  return { c: mul(add(T, fp), .5), thumbTip: T, fingerPoint: fp };
}

export function gloveParts() {
  const P = GLOVE.palm, warp = p => p[0] > P.c[0] ? [Math.max(P.c[0] - GLOVE.lip / 2, Math.min(p[0], P.c[0] + GLOVE.lip - pocketDepth(p[1], p[2]))), p[1], p[2]] : p;
  const palm = ellipsoid(P.c, [0, 1, 0], P.r[1], P.r[0], P.r[2], P.seg, P.ring, warp);
  const leather = [palm, ...GLOVE.fingers.map(s => stall(s, GLOVE.seg, GLOVE.ring)), stall(GLOVE.thumb, GLOVE.seg, GLOVE.ring)];
  const W = webCentre(), Wr = GLOVE.web.r;
  const web = ellipsoid(W.c, [0, -1, 0], Wr[1], Wr[0], Wr[2], 8, 6);
  return { leather, web };
}
