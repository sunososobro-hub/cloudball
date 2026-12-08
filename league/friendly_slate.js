/* #1216 part 1: the 友誼賽 opponent is drawn, never chosen. Each day every 球團 gets FRIENDLY_SLATE opponents from a public seed (day + guild id);
   game 1/2/3 of the day meets slate 1/2/3 (the odds table prices exactly those); game 4+ draws again, no prediction. Pure: no DOM, no clock, no Math.random. */
const MS_PER_DAY = 86400000;

/** Whole days since 1970-01-01 of a 'YYYY-MM-DD' key. */
export function dayCount(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export const FRIENDLY_SLATE = 3;

/** FNV-1a 32-bit hash of a string. */
function hash32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** mulberry32 from a 32-bit seed: [0, 1) floats. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The seeded order of today's opponents for one 球團.
 * pool = [{ kind: 'team'|'guild', id }] (computer teams + locked 球團); `self` (guild id) and `exclude` (keys like 'team:2', e.g. the own base team) never appear.
 * Input order does not matter (the pool is sorted first). Same day + guildId + pool = same order.
 */
export function drawOrder({ pool, day, guildId, exclude = [] }) {
  const skip = new Set([`guild:${guildId}`, ...exclude]);
  const items = pool
    .map((o) => ({ kind: o.kind, id: String(o.id), key: `${o.kind}:${o.id}` }))
    .filter((o) => !skip.has(o.key))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const rand = rng(hash32(`friendly:${dayCount(day)}:${guildId}`));
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items.map(({ kind, id }) => ({ kind, id }));
}

/** Today's slate: the first FRIENDLY_SLATE opponents (fewer when the pool is smaller). */
export function friendlySlate(args) {
  return drawOrder(args).slice(0, FRIENDLY_SLATE);
}

/** Opponent of game number `n` (1-based) today: 1..3 = slate, 4+ = a fresh draw from the whole pool (no prediction, `predicted: false`). */
export function opponentForGame(args, n) {
  const order = drawOrder(args);
  if (!order.length) return null;
  if (n <= FRIENDLY_SLATE && n <= order.length) return { ...order[n - 1], predicted: true };
  const rand = rng(hash32(`friendly:${dayCount(args.day)}:${args.guildId}:${n}`));
  return { ...order[Math.floor(rand() * order.length)], predicted: false };
}
