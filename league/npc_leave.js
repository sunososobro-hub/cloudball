/* NPC players leave a guild that plays too few guild games (#917 part 2, #800 part 6, owner 2026-11-29, rule B of the Opus review on #917).
 * Pure: no DOM, network, clock, randomness, storage or engine; never official (rule 24). Same inputs = same bytes (rule 11).
 * Nothing is stored: membership at read time = stored members minus leaversOf(...) over the public night history (the offline run writes no D1).
 * Real (fan-agent) players are never touched here: only members with `npc: true` are read; their seat is freed by the 30-day INACTIVE_DAYS rule.
 *
 *   marks = [mark, ...] one per night of the guild night index (0, 1, 2, ...; a season break is a run of 'off'):
 *     'play' a game, 'rest' 休賽, 'dormant' skipped as dormant  -> offered (rest and dormant count against the guild, kept on purpose)
 *     'bye', 'off' (season break / off-season), anything else    -> not offered (byes and finals the guild is not in count for nobody)
 *   markOf(plan, id)               the mark of guild `id` in a guild_schedule.nightPlan result
 *   demandOf(ovr)                  share of offered nights a player of that overall wants played (DEMAND_SHARE_BY_OVR, floor for weak players)
 *   leaversOf({ members, marks, ovrAt? })
 *     members = [{ id, name, npc, joined, ovr }]   joined = first night index he was a member; ovr = overall (ovrAt(m, night) wins when given,
 *                                                   read at the start of each window)
 *     -> [{ id, name, window, night }] in leave order: at the end of a short window, members with LEAVE_AFTER_WINDOWS short windows in a row
 *        (windows with no offered night since he joined neither count nor break the run) leave from `night` = the next window's first night;
 *        at most MAX_LEAVES_PER_GUILD_PER_WINDOW a window, strongest first (ovr, then name, then id); the others wait and stay due.
 *     Only whole windows (WINDOW_NIGHTS nights, fixed: window w = nights [w*WINDOW_NIGHTS, (w+1)*WINDOW_NIGHTS)) are judged.
 *   canRejoin(leaves, id, night)   false while `night` is inside the REJOIN_COOLDOWN_WINDOWS windows after he left (leaves = this guild's leaversOf)
 *   destinations(leaves, seats)    each leaver (in the given order) takes the open 系統工會 seat of the lowest id (seats = [{ id, open }]),
 *                                  else 'free' (自由市場): [{ id, to }]; a leave with `from` (the guild he left) never takes a seat in that same guild. Fill-in NPCs at lock (#798) are not members: never pass them in.
 *
 * #917 part 7 (wiring into the nightly run):
 *   marksFrom(nights, id, upTo)    the guild's marks of nights 0..upTo-1 from the published night files of one season (guild_night.js `marks`);
 *                                  a night with no file, or a file without that guild, is 'off' (not offered: never held against the guild)
 *   stayingMembers(guild, nights, night)   an export guild with the NPC members who have left by `night` taken out (members whose `player.npc === true`
 *                                  and `player.joined` = the night index he joined; id = his name); fans and members without those fields always stay */

export const WINDOW_NIGHTS = 7;                  /* one window = one week of guild nights */
export const DEMAND_SHARE_BY_OVR = [             /* [min overall, share of offered nights he wants played]; first guess, the owner can change it */
  [85, 0.8],                                     /* stars: about 6 of 7 nights */
  [75, 0.65],
  [65, 0.5],
  [0, 0.3],                                      /* floor: even a weak NPC wants about 2 of 7 */
];
export const LEAVE_AFTER_WINDOWS = 2;            /* short this many judged windows in a row -> leaves */
export const MAX_LEAVES_PER_GUILD_PER_WINDOW = 1;
export const REJOIN_COOLDOWN_WINDOWS = 2;

const OFFERED = new Set(['play', 'rest', 'dormant']);

export function markOf(plan, id) {
  for (const d of plan.divisions || []) if (d.games.some(g => g.home === id || g.away === id)) return 'play';
  if ((plan.npcGames || []).some(g => g.guild === id)) return 'play';   /* #1308: a game against a computer team is a game played */
  if ((plan.rest || []).includes(id)) return 'rest';
  if ((plan.dormant || []).includes(id)) return 'dormant';
  return (plan.divisions || []).some(d => d.ids.includes(id)) ? 'bye' : 'off';
}

export function demandOf(ovr) {
  for (const [min, share] of DEMAND_SHARE_BY_OVR) if (ovr >= min) return share;
  return DEMAND_SHARE_BY_OVR[DEMAND_SHARE_BY_OVR.length - 1][1];
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function leaversOf({ members, marks, ovrAt }) {
  const npcs = members.filter(m => m && m.npc === true && Number.isInteger(m.joined) && m.joined >= 0);
  const ovr = (m, night) => (ovrAt ? ovrAt(m, night) : m.ovr);
  const left = new Set(), run = new Map(), out = [];
  const windows = Math.floor(marks.length / WINDOW_NIGHTS);
  for (let w = 0; w < windows; w++) {
    const start = w * WINDOW_NIGHTS, end = start + WINDOW_NIGHTS, due = [];
    for (const m of npcs) {
      if (left.has(m.id) || m.joined >= end) continue;
      let offered = 0, played = 0;
      for (let n = Math.max(start, m.joined); n < end; n++) if (OFFERED.has(marks[n])) { offered++; if (marks[n] === 'play') played++; }
      if (!offered) continue;                    /* nothing offered: the window is not judged, the run stays as it was */
      const o = ovr(m, start), short = played < demandOf(o) * offered;
      const r = short ? (run.get(m.id) || 0) + 1 : 0;
      run.set(m.id, r);
      if (r >= LEAVE_AFTER_WINDOWS) due.push({ m, o });
    }
    due.sort((a, b) => (b.o - a.o) || cmp(a.m.name, b.m.name) || cmp(a.m.id, b.m.id));
    for (const { m } of due.slice(0, MAX_LEAVES_PER_GUILD_PER_WINDOW)) {
      left.add(m.id);
      out.push({ id: m.id, name: m.name, window: w, night: end });
    }
  }
  return out;
}

export function canRejoin(leaves, id, night) {
  return !leaves.some(l => l.id === id && night >= l.night && night < l.night + REJOIN_COOLDOWN_WINDOWS * WINDOW_NIGHTS);
}

export function destinations(leaves, seats) {
  const open = (seats || []).map(s => ({ id: s.id, open: s.open })).sort((a, b) => cmp(a.id, b.id));
  return leaves.map(l => {
    const s = open.find(x => x.open > 0 && x.id !== l.from && !(l.avoid || []).includes(x.id));   /* `avoid` = guilds he left less than the cooldown ago (canRejoin, earlier nights) */   /* the guild he just left is in his cooldown (canRejoin): no bounce back into it (#978) */
    if (s) s.open--;
    return { id: l.id, to: s ? s.id : 'free' };
  });
}

export function marksFrom(nights, id, upTo) {
  const at = new Map();
  for (const f of nights || []) if (f && Number.isInteger(f.night) && f.marks && typeof f.marks[id] === 'string') at.set(f.night, f.marks[id]);
  return Array.from({ length: Math.max(0, upTo | 0) }, (_, n) => at.get(n) || 'off');
}

/* #978 part 5: the moves the night files recorded (`moves`: { guild, id, to, night, player? }) before night `upTo`, night order */
export function movesFrom(nights, upTo) {
  return (nights || []).filter(f => f && Number.isInteger(f.night) && f.night < upTo && Array.isArray(f.moves))
    .sort((a, b) => a.night - b.night).flatMap(f => f.moves.filter(m => m && typeof m.guild === 'string' && typeof m.id === 'string').map(m => ({ ...m, night: f.night })));
}

/* guilds `id` may not be sent to at `night`: every guild he left with a cooldown still running (canRejoin over the recorded moves) */
export function avoidFor(history, id, night) {
  return [...new Set(history.filter(m => m.id === id && !canRejoin([{ id, night: m.night }], id, night)).map(m => m.guild))].sort(cmp);
}

/* the export with the earlier moves applied: a leaver who went to a 系統工會 sits in its members (his `player` snapshot, no `joined`, so the leave rule
 * leaves him alone), once; a move to 'free' or without a snapshot only leaves the origin (stayingMembers does that from the marks) */
export function seatMoved(exp, history) {
  const seat = new Map();
  for (const m of history) if (/^sys-/.test(m.to || '') && m.player) seat.set(m.id, m);
  const has = new Set(exp.guilds.flatMap(g => (g.members || []).filter(x => x && x.player && x.player.npc === true).map(x => g.id + '/' + x.player.name)));
  const add = new Map();
  for (const m of seat.values()) {
    if (has.has(m.to + '/' + m.id)) continue;
    (add.get(m.to) || add.set(m.to, []).get(m.to)).push({ leader: false, coach: false, player: { ...m.player, name: m.id, npc: true, joined: undefined } });
  }
  return add.size ? { ...exp, guilds: exp.guilds.map(g => (add.has(g.id) ? { ...g, members: (g.members || []).concat(add.get(g.id)) } : g)) } : exp;
}

export function stayingMembers(guild, nights, night) {
  const members = (guild.members || []).flatMap(m => (m && m.player && m.player.npc === true && Number.isInteger(m.player.joined)
    ? [{ id: m.player.name, name: m.player.name, npc: true, joined: m.player.joined, ovr: m.player.ovr }] : []));
  if (!members.length) return guild;
  const gone = new Set(leaversOf({ members, marks: marksFrom(nights, guild.id, night) }).filter(l => l.night <= night).map(l => l.id));
  return gone.size ? { ...guild, members: guild.members.filter(m => !(m && m.player && m.player.npc === true && gone.has(m.player.name))) } : guild;
}

/* #978 part 6: the 自由市場 listing of leavers. history = movesFrom(...) (night order); a leaver whose LATEST recorded move went to 'free' and carries a
 * `player` snapshot is listed once: { id, name, kind, ovr, pos, from, night }, newest night first, then name. A later move into a 系統工會 takes him off. */
export function freeLeavers(history) {
  const last = new Map();
  for (const m of history || []) if (m && typeof m.id === 'string') last.set(m.id, m);
  return [...last.values()].filter(m => m.to === 'free' && m.player && typeof m.player === 'object')
    .map(m => ({ id: m.id, name: m.id, kind: m.player.kind === 'pit' ? 'pit' : 'bat', ovr: Number.isFinite(m.player.ovr) ? m.player.ovr : null, pos: typeof m.player.pos === 'string' ? m.player.pos : '', from: m.guild, night: m.night }))
    .sort((a, b) => (b.night - a.night) || cmp(a.name, b.name));
}
