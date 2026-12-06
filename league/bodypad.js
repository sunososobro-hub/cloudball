/* #1409 part 1: the 身形 pad. x = weight (0 light .. 1 heavy), y = height (0 short .. 1 tall) of the 外型 step.
 * The pad sets a base spread of the ability points (same budget, same floor and cap as before: the sum never moves, so 綜合 rises
 * by at most OVR_SLACK from the body alone: `tests/bodypad.check.mjs` checks it); the fan then nudges single abilities by at most NUDGE_MAX points,
 * zero-sum (raise one, lower another). Pure functions, no DOM; the server still judges the posted points by league/freeagents.js only. */
import { CREATE } from './freeagents.js';
import { overallOfPoints } from './needs.js';

export const SHIFT_MAX = 6;   /* the most the body moves one ability off the even spread (display points) */
export const OVR_SLACK = 1;   /* 綜合 is convex in the points (any uneven spread of the same sum rounds up a little), so the body / nudges may lift it by this much, no more */
export const NUDGE_MAX = 4;   /* the most the fan moves one ability off the base spread, zero-sum */
/* per ability: how a heavier (w) and a taller (h) body moves it, -1..1. Heavy = power, light = speed, tall = reach (arm, power), short = contact */
export const BODY_PULL = {
  bat: { con: { w: 0, h: -0.6 }, pow: { w: 1, h: 0.6 }, eye: { w: 0, h: 0 }, spd: { w: -1, h: -0.3 }, arm: { w: 0.2, h: 0.8 }, def: { w: -0.5, h: 0 } },
  pit: { stuff: { w: 0.8, h: 0.4 }, ctrl: { w: -1, h: -0.5 }, arm: { w: 0.2, h: 0.1 } },
};
/* the hint under the pad, by the quadrant (light / heavy x short / tall) */
export const QUADRANT_HINT = {
  bat: { '00': '輕又矮：速度快、擊球準', '10': '重又矮：長打強、跑不快', '01': '輕又高：臂力好、速度不差', '11': '重又高：長打和臂力，擊球較不準' },
  pit: { '00': '輕又矮：控球好', '10': '重又矮：球威大、控球普通', '01': '輕又高：臂力好、球威中等', '11': '重又高：球威最大，控球較差' },
};
export const quadrantOf = (w, h) => `${w >= 0.5 ? 1 : 0}${h >= 0.5 ? 1 : 0}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HT = CREATE.htRange.map(h => Math.round(h * 100));
const BODY_HEAVY = 60, BODY_POWER = 40, BODY_SLIM = 70;   /* body mix at the pad's edge; heavy + power <= CREATE.bodyMax */

/* pad position -> the body mix (whole %) and height (metres) the choice posts */
export function bodyOfPad(w, h) {
  const ww = clamp(w, 0, 1), d = Math.abs(ww - 0.5) * 2;
  return { body: { slim: ww < 0.5 ? Math.round(d * BODY_SLIM) : 0, power: ww > 0.5 ? Math.round(d * BODY_POWER) : 0, heavy: ww > 0.5 ? Math.round(d * BODY_HEAVY) : 0 },
    ht: (HT[0] + Math.round(clamp(h, 0, 1) * (HT[1] - HT[0]))) / 100 };
}
/* and back: where a choice sits on the pad (a weight of 0.5 = no body mix) */
export function padOfBody(body, ht) {
  const w = 0.5 + (body.heavy / BODY_HEAVY - body.slim / BODY_SLIM) / 2;
  return { w: clamp(w, 0, 1), h: clamp((Math.round(ht * 100) - HT[0]) / (HT[1] - HT[0]), 0, 1) };
}
/* integer points that add to `total`, each inside [lo, hi], as near the wanted real numbers as the sum allows */
function fitSum(want, total, lo, hi) {
  const keys = Object.keys(want), out = {}; let sum = 0;
  for (const k of keys) { out[k] = clamp(Math.round(want[k]), lo, hi); sum += out[k]; }
  for (let guard = 0; sum !== total && guard < 1000; guard++) {
    const step = sum < total ? 1 : -1, pick = keys.filter(k => out[k] + step >= lo && out[k] + step <= hi).sort((a, b) => step * (want[b] - out[b]) - step * (want[a] - out[a]))[0];
    if (!pick) break; out[pick] += step; sum += step;
  }
  return out;
}
/* the base spread for a pad position: the even spread (the budget over the keys) moved by BODY_PULL, re-centred to the same sum */
export function baseSpread(kind, keys, w, h) {
  const budget = CREATE.budget[kind] + (keys.includes(CREATE.defKey) ? CREATE.defBudget : 0), even = budget / keys.length, cap = CREATE.cap[kind];
  const pull = BODY_PULL[kind], dw = clamp(w, 0, 1) * 2 - 1, dh = clamp(h, 0, 1) * 2 - 1;
  const evenPts = fitSum(Object.fromEntries(keys.map(k => [k, even])), budget, CREATE.floor, cap), ceil = overallOfPoints(kind, evenPts) + OVR_SLACK;
  const raw = Object.fromEntries(keys.map(k => [k, (pull[k] ? SHIFT_MAX * (pull[k].w * dw + pull[k].h * dh) / 2 : 0)]));
  const mean = keys.reduce((t, k) => t + raw[k], 0) / keys.length;
  for (let f = 1; f > 0; f -= 0.1) {   /* the body alone never raises 綜合: shrink the shift until it does not */
    const pts = fitSum(Object.fromEntries(keys.map(k => [k, even + (raw[k] - mean) * f])), budget, CREATE.floor, cap);
    if (overallOfPoints(kind, pts) <= ceil) return pts;
  }
  return evenPts;
}
/* the fan sets ability k to `want`: allowed inside base[k] +- NUDGE_MAX and the floor / cap; the difference is taken from (or given to)
 * the other abilities one point at a time, always the one furthest on the right side, each staying inside its own base +- NUDGE_MAX.
 * Returns the new points (the sum is unchanged, 綜合 at most OVR_SLACK above the base's); when the others have no room it stops where they run out. */
export function nudge(kind, points, base, k, want) {
  const cap = CREATE.cap[kind], lo = x => Math.max(CREATE.floor, base[x] - NUDGE_MAX), hi = x => Math.min(cap, base[x] + NUDGE_MAX), ceil = overallOfPoints(kind, base) + OVR_SLACK;
  const out = { ...points }, others = Object.keys(points).filter(x => x !== k);
  let d = clamp(want, lo(k), hi(k)) - out[k];
  while (d !== 0) {
    const s = d > 0 ? -1 : 1;   /* the other ability moves by s; the one furthest on the right side of its base goes first, and a step that lifts 綜合 over the base's is skipped */
    const ok = x => out[x] + s >= lo(x) && out[x] + s <= hi(x) && overallOfPoints(kind, { ...out, [x]: out[x] + s, [k]: out[k] - s }) <= Math.max(ceil, overallOfPoints(kind, out));
    const pick = others.filter(ok).sort((a, b) => s * (out[b] - base[b]) - s * (out[a] - base[a]))[0];
    if (!pick) break; out[pick] += s; out[k] -= s; d += s;
  }
  return out;
}

/* #1409 part 2: the server's side. A choice that posts a custom body + height must post points inside what the pad allows: each ability within
 * base +- (NUDGE_MAX + PAD_ROUND) of the base spread of the pad position that body and height sit on, and 綜合 at most OVR_SLACK above the base's.
 * PAD_ROUND covers the pad position rounding to whole percents and centimetres. A preset `build` carries no pad, so it is not judged here.
 * Returns the reasons (empty = fine); call it after validateCreate has passed. */
export const PAD_ROUND = 1;
export function validateBodyPoints(c) {
  if (!c || c.body === undefined || c.ht === undefined || !c.points) return [];
  const keys = Object.keys(c.points), { w, h } = padOfBody(c.body, c.ht), base = baseSpread(c.kind, keys, w, h), cap = CREATE.cap[c.kind], out = [];
  for (const k of keys) {
    const lo = Math.max(CREATE.floor, base[k] - NUDGE_MAX - PAD_ROUND), hi = Math.min(cap, base[k] + NUDGE_MAX + PAD_ROUND);
    if (c.points[k] < lo || c.points[k] > hi) out.push(`${k} must be from ${lo} to ${hi} for this body and height`);
  }
  if (!out.length && overallOfPoints(c.kind, c.points) > overallOfPoints(c.kind, base) + OVR_SLACK) out.push('this body and height cannot raise the overall rating');
  return out;
}
