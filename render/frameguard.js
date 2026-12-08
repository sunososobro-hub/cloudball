/* #1465 part 1: the auto-quality guard as a pure function (no DOM, no clock: game.js feeds frame dt and now, in ms).
 * Old guard: mean of 90 frames > 19 ms -> one tier down, down only, saved for two days. A few long frames (a late shader, a GC pause)
 * were enough, and the answer was always a whole tier (on a desktop that meant losing the real grass).
 * New guard:
 *  - judges sustained load: the Q quantile (p75) of every frame over WIN_MS, so a handful of hitches never count;
 *    hold(now) skips HOLD_MS after a warm-up, a tier change or a scale change;
 *  - sheds in small steps first: render scale SCALES[1], SCALES[2] of the tier's pixel ratio; a tier drop only below the last scale;
 *  - comes back up: OK_MS or better for RECOVER_MS -> one step up (scale, then a tier the guard itself dropped);
 *    a step up that is followed by a drop within RECOVER_MS doubles the wait (up to RECOVER_MAX_MS), so it never flip-flops.
 * push(dt, now, canTierUp) returns null or {act:'scale', scale, q} / {act:'tier', dir:+1|-1, q} (dir +1 = cheaper tier). */
export const GUARD = {
  BUDGET_MS: 19,        /* sustained p75 above this sheds (60 Hz = 16.7 ms; the old mean threshold) */
  OK_MS: 18,            /* p75 at or below this counts as headroom (a 60 Hz vsync display never shows less than 16.7) */
  Q: 0.75,
  WIN_MS: 3000,
  MIN_FRAMES: 45,       /* a window of fewer frames (a hidden tab, a stall) is not judged */
  HOLD_MS: 1500,
  SCALES: [1, 0.85, 0.7],
  RECOVER_MS: 20000,
  RECOVER_MAX_MS: 160000,
};

export function quantile(a, q) {
  if (!a.length) return NaN;
  const s = a.slice().sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(s.length * q) - 1))];
}

export function frameGuard(opt = {}) {
  const c = { ...GUARD, ...opt };
  let buf = [], t0 = null, holdTo = -Infinity, si = 0, okSince = null, wait = c.RECOVER_MS, lastUp = -Infinity, last = NaN;
  const out = (o, now) => { buf = []; t0 = null; holdTo = now + c.HOLD_MS; return o; };
  return {
    get scale() { return c.SCALES[si]; },
    get last() { return last; },
    get wait() { return wait; },
    hold(now) { buf = []; t0 = null; okSince = null; holdTo = now + c.HOLD_MS; },
    /* the tier changed from outside (the 畫面 button, a ?q= force): back to full scale, no pending recovery */
    reset(now) { si = 0; this.hold(now); },
    push(dt, now, canTierUp = false) {
      if (now < holdTo) return null;
      if (t0 === null) t0 = now;
      buf.push(dt);
      if (now - t0 < c.WIN_MS) return null;
      if (buf.length < c.MIN_FRAMES) { buf = []; t0 = null; return null; }
      const q = last = Math.round(quantile(buf, c.Q) * 10) / 10;
      buf = []; t0 = null;
      if (q > c.BUDGET_MS) {
        okSince = null;
        if (now - lastUp < wait + c.WIN_MS) wait = Math.min(wait * 2, c.RECOVER_MAX_MS);
        lastUp = -Infinity;
        if (si < c.SCALES.length - 1) { si++; return out({ act: 'scale', scale: c.SCALES[si], q }, now); }
        si = 0; return out({ act: 'tier', dir: 1, q }, now);
      }
      if (q > c.OK_MS) { okSince = null; return null; }
      if (okSince === null) okSince = now - c.WIN_MS;
      if (now - okSince < wait) return null;
      if (si > 0) { si--; okSince = null; lastUp = now; return out({ act: 'scale', scale: c.SCALES[si], q }, now); }
      if (!canTierUp) return null;
      okSince = null; lastUp = now; si = c.SCALES.length - 1;
      return out({ act: 'tier', dir: -1, q }, now);
    },
  };
}

/* A stored tier ("tier@ms@build") is used only for keepMs and only on the build that stored it; '' build = unknown, expiry alone. */
export function savedTier(str, now, build, keepMs, floor, max) {
  const [a, b, bd = ''] = String(str || '').split('@'), t = +a, at = +b;
  if (!at || !(now - at < keepMs) || !(t > floor) || !(t <= max) || !Number.isInteger(t)) return floor;
  if (build && bd && build !== bd) return floor;
  return t;
}
