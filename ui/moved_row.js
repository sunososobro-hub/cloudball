/* #1299 part e: the 友誼賽 box's "what moved" row: 汗水 bar, his 球團賽 lineup spot (or bench), his 一軍 queue badge. Icons first (#1296).
 * Pure: no DOM, network, clock or randomness. Display only (rules 10, W16): it words what the server and the site data already say.
 *
 *   mySpot(seats, order, sp, name)   where the viewer's member plays in the guild game: { bat: N } (batting order, 1-based), { sp: true }
 *                                    (today's starter), { rot: K } (another rotation slot) or { bench: true }; null without seats or name.
 *                                    seats = league/guild_lineup_view.js lineupSeats; order = lineup.batting (seat numbers in batting
 *                                    order); sp = the starter's rotation slot; name = his player name (unique, #1063).
 *   movedItems({ sweat, full, spot, callup })  [{ key, ico, text, label, on }] for 汗水 (always), 球團賽 (spot given) and 一軍
 *                                    (callup = ui/site/train.js callupOf result, given). `on` = the item is in a good state (a bar full,
 *                                    a starting spot, 一軍). */
import { STATUS } from '../league/callup.js';
export const ICONS = { sweat: '💧', spot: '🧢', bench: '🪑', callup: '⬆' };
const named = (m, name) => !!(m && m.member && m.member.name === name);

export function mySpot(seats, order, sp, name) {
  if (!seats || !Array.isArray(seats.bat) || !Array.isArray(seats.sp) || typeof name !== 'string' || !name) return null;
  const bo = Array.isArray(order) ? order : seats.bat.map((_, k) => k);
  const i = bo.findIndex(slot => named(seats.bat[slot], name));
  if (i >= 0) return { bat: i + 1 };
  const k = seats.sp.findIndex(s => named(s, name));
  if (k >= 0) return k === sp ? { sp: true } : { rot: k + 1 };
  return { bench: true };
}

export function movedItems({ sweat = 0, full, spot = null, callup = null } = {}) {
  const n = Math.max(0, Math.min(full, Math.floor(sweat)));
  const out = [{ key: 'sweat', ico: ICONS.sweat, text: `${n}／${full}`, label: '汗水', on: n >= full, bar: { value: n, max: full } }];
  if (spot) {
    const text = spot.bat ? `第${spot.bat}棒` : spot.sp ? '先發' : spot.rot ? `輪值${spot.rot}` : '替補';
    out.push({ key: 'spot', ico: spot.bench ? ICONS.bench : ICONS.spot, text, label: '球團賽', on: !spot.bench });
  }
  if (callup && callup.status) {
    const up = callup.status === STATUS.up, text = up ? STATUS.up : Number.isInteger(callup.queue) ? `#${callup.queue}` : STATUS.farm;
    out.push({ key: 'callup', ico: ICONS.callup, text, label: '一軍排隊', on: up });
  }
  return out;
}
