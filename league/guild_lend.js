/* Guild empty seats are lent 自由市場 players for one game (#1001 part 1, owner 2026-11-29). Pure: no DOM, network, clock, storage or engine;
 * randomness only from the given seed (rules 10, 11). Never official (rule 24).
 * A new guild has no base team: every seat starts empty and the only players of a guild are its real members. At the lock the empty seats are
 * filled with 自由市場 players who are lent for that game only: not members, no career carry, never one player in two guilds (so never on both
 * sides of one game). The rule:
 *   - seats per guild: LEND_BAT_SEATS batters and LEND_PIT_SEATS pitchers; a real member of a kind takes one seat of that kind;
 *   - guilds are served in id order; a guild takes the pool players of the kind in the order of fnv(seed + guild id + player id), so the pick is
 *     fixed by the seed and the pool, the same input gives the same bytes;
 *   - a player who is a real member of any guild (by id or by name) is never lent, and nobody is lent twice;
 *   - the pool too small for every empty seat of every guild = `ok: false` with the numbers (`need`, `have`, per kind): the caller must stop and
 *     report them (issue #1001 item 3); nothing is invented.
 * lendSeats({ guilds, pool, seed }) -> { ok, lent: { <guild id>: [row, ...] }, need: { bat, pit }, have: { bat, pit } }
 *   guilds = [{ id, members: [{ player: { id?, name, kind } | null }] }], pool = [{ id, name, kind: 'bat' | 'pit', ovr, pos }] (bad rows skipped). */
export const LEND_BAT_SEATS = 9;
export const LEND_PIT_SEATS = 5;

const fnv = s => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const good = r => r && typeof r === 'object' && typeof r.name === 'string' && r.name && (r.kind === 'bat' || r.kind === 'pit') && r.id != null;

export function lendSeats({ guilds, pool, seed }) {
  const gs = (Array.isArray(guilds) ? guilds : []).filter(g => g && typeof g.id === 'string').slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const members = new Set();
  for (const g of gs) for (const m of g.members || []) if (m && m.player) { if (m.player.id != null) members.add('i' + m.player.id); if (m.player.name) members.add('n' + m.player.name); }
  const rows = (Array.isArray(pool) ? pool : []).filter(good).filter(r => !members.has('i' + r.id) && !members.has('n' + r.name));
  const free = { bat: rows.filter(r => r.kind === 'bat'), pit: rows.filter(r => r.kind === 'pit') };
  const used = new Set(), lent = {}, need = { bat: 0, pit: 0 };
  for (const g of gs) {
    const own = { bat: 0, pit: 0 };
    for (const m of g.members || []) if (m && m.player && (m.player.kind === 'bat' || m.player.kind === 'pit')) own[m.player.kind]++;
    const want = { bat: Math.max(0, LEND_BAT_SEATS - own.bat), pit: Math.max(0, LEND_PIT_SEATS - own.pit) };
    need.bat += want.bat; need.pit += want.pit;
    lent[g.id] = [];
    for (const kind of ['bat', 'pit']) {
      const order = free[kind].filter(r => !used.has(String(r.id))).map(r => ({ r, h: fnv(`${seed}|${g.id}|${r.id}`) })).sort((a, b) => a.h - b.h || (String(a.r.id) < String(b.r.id) ? -1 : 1));
      for (const { r } of order.slice(0, want[kind])) { used.add(String(r.id)); lent[g.id].push(r); }
    }
  }
  const have = { bat: free.bat.length, pit: free.pit.length };
  return { ok: have.bat >= need.bat && have.pit >= need.pit, lent, need, have };
}
