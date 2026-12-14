/* Mobile mound (#1670). Keep the regulation height samples used by stand.js.
 * Clip the boundary triangles to the grass line instead of painting whole
 * 25 cm cells outside the circle. Coordinates are in metres, +z toward home. */
import { MOUND_REG, regMoundY } from './mound_shape.js';
export const LITE_MOUND = { STEP: .25, LIFT: .002, COLOR: 0x825c35, PX: 256 };

export function liteMound(step = LITE_MOUND.STEP) {
  const [cx, cz] = MOUND_REG.C, R = MOUND_REG.R, n = Math.ceil(2 * R / step), x0 = cx - R, z0 = cz - R, N = n + 1;
  const pos = [], uv = [], idx = [], inside = [], rim = new Map();
  function point(x, z) {
    const k = pos.length / 3;
    pos.push(x, regMoundY(x, z) + LITE_MOUND.LIFT, z);
    uv.push((x - x0) / (2 * R), 1 - (z - z0) / (2 * R));
    return k;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    inside[point(x, z)] = Math.hypot(x - cx, z - cz) < R;
  }
  /* Intersect each shared edge once, always from inside to outside. */
  function edge(a, b) {
    const key = a * N * N + b;
    if (rim.has(key)) return rim.get(key);
    const x = pos[3*a], z = pos[3*a+2], dx = pos[3*b] - x, dz = pos[3*b+2] - z;
    const u = (x-cx)*dx + (z-cz)*dz, v = dx*dx + dz*dz, d = R*R - (x-cx)**2 - (z-cz)**2;
    const t = (Math.sqrt(u*u + v*d) - u) / v;
    const k = point(x + t*dx, z + t*dz);
    rim.set(key, k);
    return k;
  }
  function triangle(a,b,c) {
    const verts = [a,b,c], poly = [];
    for (let i=0; i<3; i++) {
      const p = verts[i], q = verts[(i+1)%3];
      if (inside[p]) poly.push(p);
      if (inside[p] !== inside[q]) poly.push(inside[p] ? edge(p,q) : edge(q,p));
    }
    for (let i=2; i<poly.length; i++) idx.push(poly[0],poly[i-1],poly[i]);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    triangle(a,c,b); triangle(b,c,d);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint16Array(idx), nx: N, nz: N, x0, z0 };
}

/* One small albedo baked at load. A dry collar, compacted push-off and
 * landing marks, cleat scratches and a dusty rubber survive the long lens.
 * No extra mesh, per-frame paint or network fetch. */
export function moundPaint(doc) {
  const { C, R, RUBBER: [x0,x1,z0,z1] } = MOUND_REG;
  const c = doc.createElement('canvas'), n = LITE_MOUND.PX, scale = n / (2*R);
  c.width = c.height = n;
  const g = c.getContext('2d');
  let seed = 1670;
  const rand = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
  g.setTransform(scale,0,0,scale,n/2-C[0]*scale,n/2-C[1]*scale);
  g.fillStyle = '#' + LITE_MOUND.COLOR.toString(16); g.fillRect(C[0]-R,C[1]-R,2*R,2*R);
  function dab(x,z,w,h,color) {
    g.save(); g.translate(x,z); g.scale(w,h);
    const paint = g.createRadialGradient(0,0,0,0,0,1);
    paint.addColorStop(0,color); paint.addColorStop(1,'transparent');
    g.fillStyle = paint; g.fillRect(-1,-1,2,2); g.restore();
  }
  dab(0,C[1],R,R,'#ba815382');
  for (let i=0; i<200; i++) dab((rand()-.5)*2*R,C[1]+(rand()-.5)*2*R,.12+rand()*.4,.07+rand()*.23,i%2?'#4c2d151c':'#efc08a14');
  for (const [x,z,w,h] of [[0,z1+.09,.67,.34],[.07,z1+1.55,.5,.58]]) {
    dab(x,z,w,h,'#412211cc');
    for (let i=0; i<64; i++) {
      g.fillStyle = i%3 ? '#39210f59' : '#f6cc9a66';
      g.fillRect(x+(rand()-.5)*w*1.45,z+(rand()-.5)*h*1.6,.02+rand()*.07,.02);
    }
  }
  g.fillStyle = '#54321c'; g.fillRect(x0-.03,z0-.04,x1-x0+.06,z1-z0+.08);
  g.fillStyle = '#ded1b6'; g.fillRect(x0,z0,x1-x0,z1-z0);
  const im = g.getImageData(0,0,n,n), p = im.data;
  for (let k=0; k<p.length; k+=4) {
    const grain = (rand()+rand()-1)*39;
    p[k]+=grain; p[k+1]+=grain*.83; p[k+2]+=grain*.62;
  }
  g.putImageData(im,0,0);
  return c;
}
