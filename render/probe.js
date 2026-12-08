/* #1465 D4: `play.html?probe=1` (dev only) times the real GPU by itself and prints one short table, the owner's 12-08 measurement
 * (issue #1465, "How it was measured") turned into code, so a real-GPU round needs no browser driven from a session.
 *  - glCounter(proto, now): wraps the WebGL2 calls that count (draws, UBO uploads, framebuffer / program / VAO binds) on the context
 *    prototype, counts them and sums the time spent inside them; frame() returns this frame's numbers and starts the next; restore() unwraps.
 *    On the WebGPU backend there is no GL: the caller passes no proto and fills `draws` from the renderer's own info.
 *  - probeRun({skipMs, runMs}): push one record per frame {dt, cb, gl, draws, ubo, fb} (ms / counts); returns null until runMs of frames
 *    after skipMs are in, then the summary (medians; fps from the mean frame interval).
 *  - probeTable(sum, info) / probeField(sum): the overlay text and the compact 🐞 report field.
 * Pure apart from the prototype wrap: no DOM, no clock of its own. */
export const PROBE = {
  SKIP_MS: 1000,   /* frames right after the start are left out (the overlay itself, a camera cut that was building) */
  RUN_MS: 5000,    /* the owner's runs were 5-6 s */
  UNIFORM_BUFFER: 0x8A11,
};
export const GL_DRAW = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'];
export const GL_OTHER = ['bufferData', 'bufferSubData', 'bindBufferBase', 'bindFramebuffer', 'useProgram', 'bindVertexArray'];

export function glCounter(proto, now) {
  const orig = {}, c = { draws: 0, ubo: 0, fb: 0, calls: 0, ms: 0 };
  let depth = 0;
  for (const k of [...GL_DRAW, ...GL_OTHER]) {
    const f = proto && proto[k]; if (typeof f !== 'function') continue;
    orig[k] = f;
    const isDraw = GL_DRAW.includes(k), isBuf = k === 'bufferData' || k === 'bufferSubData', isFb = k === 'bindFramebuffer';
    proto[k] = function (...a) {
      c.calls++; if (isDraw) c.draws++; else if (isBuf && a[0] === PROBE.UNIFORM_BUFFER) c.ubo++; else if (isFb) c.fb++;
      if (depth) return f.apply(this, a);
      depth++; const t0 = now();
      try { return f.apply(this, a); } finally { c.ms += now() - t0; depth--; }
    };
  }
  return {
    frame() { const r = { draws: c.draws, ubo: c.ubo, fb: c.fb, calls: c.calls, gl: c.ms }; c.draws = c.ubo = c.fb = c.calls = 0; c.ms = 0; return r; },
    restore() { for (const k in orig) proto[k] = orig[k]; },
    wrapped: Object.keys(orig).length,
  };
}

const med = a => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const r1 = v => Number.isFinite(v) ? Math.round(v * 10) / 10 : NaN;

export function probeRun({ skipMs = PROBE.SKIP_MS, runMs = PROBE.RUN_MS } = {}) {
  let t = 0, done = null;
  const recs = [];
  return {
    push(rec) {
      if (done) return done;
      t += rec.dt; if (t <= skipMs) return null;
      recs.push(rec); if (t - skipMs < runMs) return null;
      return (done = summarize(recs));
    },
    get progress() { return Math.max(0, Math.min(1, (t - skipMs) / runMs)); },
  };
}

export function summarize(recs) {
  const col = k => recs.map(r => r[k]).filter(v => Number.isFinite(v));
  const dt = col('dt'), mean = dt.reduce((a, b) => a + b, 0) / (dt.length || 1);
  return {
    frames: recs.length, fps: r1(1000 / mean), ftMed: r1(med(dt)),
    cb: r1(med(col('cb'))), gl: r1(med(col('gl'))), draws: Math.round(med(col('draws'))), ubo: Math.round(med(col('ubo'))), fb: Math.round(med(col('fb'))),
  };
}

const show = v => Number.isFinite(v) ? String(v) : '-';
export function probeTable(s, info = {}) {
  const rows = [
    ['fps', show(s.fps)], ['frame ms (median)', show(s.ftMed)], ['JS in rAF callback ms', show(s.cb)], ['of which inside GL ms', show(s.gl)],
    ['draw calls / frame', show(s.draws)], ['UBO uploads / frame', show(s.ubo)], ['bindFramebuffer / frame', show(s.fb)],
    ['canvas', info.canvas || '-'], ['tier', info.tier == null ? '-' : String(info.tier)], ['backend', info.backend || '-'], ['renderer', info.gpu || '-'],
    ['frames', show(s.frames)],
  ];
  const w = Math.max(...rows.map(r => r[0].length));
  return rows.map(([k, v]) => `${k.padEnd(w)}  ${v}`).join('\n');
}

export function probeField(s) {
  return `probe=fps${show(s.fps)},cb${show(s.cb)},gl${show(s.gl)},dr${show(s.draws)},ubo${show(s.ubo)},fb${show(s.fb)}`;
}
