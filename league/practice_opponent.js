/* #1122: the 練習賽 opponent is drawn for the player, not chosen. Seeded by the day count + guild id, so a reload on the same day gives the same team. Pure: no DOM, no clock. */
const MS_PER_DAY = 86400000;

/** Whole days since 1970-01-01 of a 'YYYY-MM-DD' key. */
export function dayCount(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/** FNV-1a 32-bit hash of a string. */
function hash32(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** Index of today's opponent among `teamCount` teams, never `base` (pass -1 when the guild has no base team). */
export function pickOpponent({ teamCount, base = -1, day, guildId }) {
  const pool = [];
  for (let i = 0; i < teamCount; i++) if (i !== base) pool.push(i);
  if (!pool.length) return -1;
  return pool[hash32(`${dayCount(day)}:${guildId}`) % pool.length];
}
