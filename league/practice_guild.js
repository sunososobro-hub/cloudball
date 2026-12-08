/* 友誼賽 with a guild lineup (#800 part 7, #810). Pure: no clock, no randomness, no DOM, no network, no storage, no engine import (rules 10, 11).
 * Never official (rule 24): nothing here reads or writes the ledger, standings, line shards or any player's stats.
 *
 * The guild plays as its `base` team (league/guild_roster.js: each member takes a seat of that team's 一軍) against an NPC team. The members are
 * frozen into the share link, so a friend needs no account and no server row, and the same link plays the same game (rule 11):
 *   play.html?x=<away>-<home>-<awaySP>-<homeSP>-<seed>&e=<engine commit>&m=<side>~<member>~<member>...
 *   side    which side the guild is: 0 away, 1 home (the base team index is that side's team of `x`)
 *   member  <kind>.<pos>.<ovr>.<name>   kind b|p, pos 1B..DH or SP|RP|CL (#1049: CL = the closer; up to MEMBERS_MAX = 26 members, starters first, then bench, relievers, closer; a link of up to 9 is the old one), ovr 1..100 (display), name 1..12 plain characters
 *   order   optional last item `o.<nine digits>` (#918 part 12): the saved batting order, lineup spots 0..8 each once (league/guild_roster.js `batting`);
 *           only written when it is not the base order 012345678, so a link without a saved order stays byte for byte
 *   stand-in optional first item after the side `s.<median>` (#1001 part 7): the guild has no base team; its side plays on generated stand-ins
 *           (league/guild_standin.js, guild id `practice-<team index>`, seed = the seed of `x`, overall around <median> 1..100) and its members take
 *           their seats; the team index of `x` then only names the side. With it the guild may carry 0 members (every seat a stand-in).
 *
 *   MEMBERS_MAX                       members one link may carry
 *   memberParam(list) / parseMembers(s)   text <-> { side, members: [{ player: { name, kind, ovr, pos } }], batting? } (null when it does not fit)
 *   guildProblem(g)                   named reason why a guild side is not playable, or null
 *   guildRosters(g, a, base)          `base` (the engine's ROSTERS) with the guild's side swapped for guildRoster(...); other teams are the same objects
 *   guildShare(a, g, commit, base)    the 友誼賽 share link (league/friendly.js) + `m=`
 *   practiceMembers(view)             the members of a guild page view ({ player } rows) as link members: only his own players, pitchers other than SP are RP, at most MEMBERS_MAX
 *   myMemberIndex(view) / memberSeatId(x, m, me)   #1299 part c: the viewer's member place, and his engine id in a guild link's game (for the clip link)
 *   practiceLink({ members, base, opp, sp, bo, seed, commit, page })   the link of a guild's practice game: the guild is the HOME side on team index `base`, `opp` is the NPC team, `sp` the guild's starter place 0..4, `bo` its saved batting order (optional); { link } or { problem }
 *   guildPlay(x, m, base, n)          for play.html: { status: 'none' (no m) | 'invalid' | 'ok', reason, rosters, team, teams } (rosters = guildRosters; team = the side's team index to patch into the viewer's ENGINE.ROSTERS; n = the other guild's members, optional, teams = every patched team index)
 *   versusLink({ mine, theirs, baseMine, baseTheirs, spMine, spTheirs, boMine, boTheirs, seed, commit, page })   #918 part 9: the link of 友誼賽, a guild against another guild's published members: mine = HOME on team `baseMine` (m=), theirs = AWAY on `baseTheirs` (n=); two guilds on one base team cannot meet; #1001 part 9: `standinMine` / `standinTheirs` for a guild with no base team
 *   guildOpening(s, m, engine, base)  friendlyOpening with the guild's rosters: { status, reason, opening, names } (names = members who found a seat) */
import { friendlyShare, friendlyProblem, parseFriendly, friendlyOpening } from './friendly.js';
import { guildRoster, isOrder } from './guild_roster.js';
import { standinBase } from './guild_standin.js';
import { GUILD_SEATS } from './guild_seats.js';

export const LEGACY_MEMBERS = 9;      /* the old link: a lineup of nine, seated as before */
export const MEMBERS_MAX = GUILD_SEATS;   /* #1049: the whole 26-man roster: 9 batters, 4 bench, 5 SP, 7 relievers, 1 closer */
export const BAT_SLOTS = 9;   /* lineup spots of a team, as guild_versus.js / guild_night.js */
const ORDER_RE = /^o\.([0-8]{9})$/, STANDIN_RE = /^s\.([0-9]{1,3})$/;
const isMedian = n => Number.isInteger(n) && n >= 1 && n <= 100;
const IDENTITY = Array.from({ length: BAT_SLOTS }, (_, i) => i).join('');
/* the order item of a link, or '' (no order, a bad one or the base order) */
const orderItem = bo => (isOrder(bo, BAT_SLOTS) && bo.join('') !== IDENTITY ? `o.${bo.join('')}` : '');
const NAME_RE = /^[^.~\u0000-\u001f<>&"'\\]{1,12}$/u;
const POS_BAT = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'], POS_PIT = ['SP', 'RP', 'CL'];

export function guildProblem(g) {
  if (!g || typeof g !== 'object') return 'no guild';
  if (g.side !== 0 && g.side !== 1) return 'guild side is not 0 or 1';
  if (g.standin !== undefined && !isMedian(g.standin)) return 'stand-in overall is not 1..100';
  const least = g.standin === undefined ? 1 : 0;
  if (!Array.isArray(g.members) || g.members.length < least || g.members.length > MEMBERS_MAX) return `guild has not ${least}..${MEMBERS_MAX} members`;
  for (const m of g.members) {
    const p = m && m.player;
    if (!p) return 'member has no player';
    if (p.kind !== 'bat' && p.kind !== 'pit') return 'member kind is not bat or pit';
    if (!(p.kind === 'pit' ? POS_PIT : POS_BAT).includes(p.pos)) return `member position ${p.pos} does not fit his kind`;
    if (!Number.isInteger(p.ovr) || p.ovr < 1 || p.ovr > 100) return 'member overall is not 1..100';
    if (typeof p.name !== 'string' || !NAME_RE.test(p.name)) return 'member name is not 1..12 plain characters';
  }
  return null;
}

export function memberParam(g) {
  const why = guildProblem(g);
  if (why) throw new Error(why);
  const o = orderItem(g.batting);
  return [g.side, ...(g.standin === undefined ? [] : [`s.${g.standin}`]), ...g.members.map(m => `${m.player.kind === 'pit' ? 'p' : 'b'}.${m.player.pos}.${m.player.ovr}.${m.player.name}`), ...(o ? [o] : [])].join('~');
}

export function parseMembers(s) {
  if (typeof s !== 'string') return null;
  const f = s.split('~'), om = f.length > 2 ? ORDER_RE.exec(f[f.length - 1]) : null;
  if (om) f.pop();
  const sm = f.length > 1 ? STANDIN_RE.exec(f[1]) : null;
  if (sm) f.splice(1, 1);
  if (!/^[01]$/.test(f[0]) || f.length < (sm ? 1 : 2) || f.length > MEMBERS_MAX + 1) return null;
  const members = [];
  for (const t of f.slice(1)) {
    const m = /^([bp])\.([A-Z0-9]{1,2})\.([0-9]{1,3})\.(.+)$/u.exec(t);
    if (!m) return null;
    members.push({ player: { name: m[4], kind: m[1] === 'p' ? 'pit' : 'bat', pos: m[2], ovr: Number(m[3]) } });
  }
  const g = { side: Number(f[0]), members };
  if (sm) g.standin = Number(sm[1]);
  if (om) { const bo = [...om[1]].map(Number); if (!isOrder(bo, BAT_SLOTS)) return null; g.batting = bo; }
  return guildProblem(g) ? null : g;
}

/* #1049: members in seating order: the best batter of each position (the lineup), SP by overall, relievers by overall, the closer, then the other batters (bench) by overall */
function seatOrder(view) {
  const all = [];
  for (const m of (view && view.members) || []) {
    const p = m && m.player;
    if (!p) continue;
    const pos = p.kind === 'pit' ? (p.pos === 'SP' || p.pos === 'CL' ? p.pos : 'RP') : p.pos;
    const one = { player: { name: p.name, kind: p.kind, pos, ovr: p.ovr } };
    if (!guildProblem({ side: 1, members: [one] })) all.push({ one, me: m.me === true });
  }
  const byOvr = (a, b) => b.one.player.ovr - a.one.player.ovr, bats = all.filter(m => m.one.player.kind === 'bat').sort(byOvr), pits = all.filter(m => m.one.player.kind === 'pit');
  const seen = new Set(), starters = bats.filter(m => !seen.has(m.one.player.pos) && seen.add(m.one.player.pos)), bench = bats.filter(m => !starters.includes(m));
  const pen = pos => pits.filter(m => m.one.player.pos === pos).sort(byOvr);
  return [...starters, ...pen('SP'), ...pen('RP'), ...pen('CL'), ...bench].slice(0, MEMBERS_MAX);
}
export const practiceMembers = view => seatOrder(view).map(m => m.one);
/* #1299 part c: the viewer's own member (the view row with `me: true`) as his place in practiceMembers, or -1 (not a member, no player, over MEMBERS_MAX) */
export const myMemberIndex = view => seatOrder(view).findIndex(m => m.me);
/* #1299 part c: his engine id in a guild link's game (guildRosters seats member n as `practice-<team>:<n>`); `me` = myMemberIndex, carried as play.html `me=`
 * (display only: the clip link). null when m= or me does not parse. Whether he found a seat is the clip's question (no seat = no segments). */
export function memberSeatId(x, m, me) {
  const a = parseFriendly(x), g = /^([01])~/.exec(String(m || '')), n = Number(me);
  if (!a || !g || !/^\d{1,2}$/.test(String(me ?? '')) || n >= MEMBERS_MAX) return null;
  return `practice-${guildTeam({ side: Number(g[1]) }, a)}:${n}`;
}

/* `standin` (optional, #1001 part 7): the median overall of a guild with no base team; `base` is then only the team index that names the home side */
export function practiceLink({ members, base, opp, sp = 0, bo, seed, commit, page = 'play.html', standin }) {
  const a = { away: opp, home: base, sp: [0, sp], seed }, g = { side: 1, members, batting: bo };
  if (standin !== undefined) g.standin = standin;
  const why = friendlyProblem(a) || guildProblem(g);
  if (why) return { problem: why };
  return { link: guildShare(a, g, commit, page) };
}

export const guildTeam = (g, a) => (g.side === 0 ? a.away : a.home);

export function guildRosters(g, a, base) {
  const t = guildTeam(g, a);
  if (!base[t]) throw new Error(`no team ${t}`);
  const on = g.standin === undefined ? base[t] : standinBase({ guildId: `practice-${t}`, seed: String(a.seed), median: g.standin });
  const { roster, names } = guildRoster({ id: `practice-${t}`, members: g.members, batting: g.batting, full: g.members.length > LEGACY_MEMBERS }, on);
  const out = base.map((r, i) => (i === t ? roster : r));
  out.names = names;
  return out;
}

export function guildShare(a, g, commit, base = 'play.html') {
  if (a.own) throw new Error('a guild game carries no single own player');
  return `${friendlyShare(a, commit, base)}&m=${encodeURIComponent(memberParam(g))}`;
}

export function guildOpening(s, m, engine, base) {
  const a = parseFriendly(s), g = parseMembers(m);
  if (!a) return { status: 'invalid', reason: 'x is not <away>-<home>-<awaySP>-<homeSP>-<seed>', opening: null, names: [] };
  const why = friendlyProblem(a) || (g ? null : 'm is not <side>~<member>...');
  if (why) return { status: 'invalid', reason: why, opening: null, names: [] };
  let rosters;
  try { rosters = guildRosters(g, a, base); } catch (e) { return { status: 'invalid', reason: (e && e.message) || String(e), opening: null, names: [] }; }
  const r = friendlyOpening(s, engine, rosters);
  return { status: r.status, reason: r.reason, opening: r.opening, names: rosters.names };
}

export function guildPlay(x, m, base, n) {
  const noN = n === null || n === undefined || n === '';
  if ((m === null || m === undefined || m === '') && noN) return { status: 'none', reason: null, rosters: undefined, team: -1, teams: [] };
  const a = parseFriendly(x), g = parseMembers(m), h = noN ? null : parseMembers(n);
  const bad = r => ({ status: 'invalid', reason: r, rosters: undefined, team: -1, teams: [] });
  if (!a) return bad('x is not <away>-<home>-<awaySP>-<homeSP>-<seed>');
  if (a.own) return bad('a guild game carries no single own player');
  const why = friendlyProblem(a) || (g ? null : 'm is not <side>~<member>...') || (noN || h ? null : 'n is not <side>~<member>...') || (h && h.side === g.side ? 'n is the same side as m' : null);
  if (why) return bad(why);
  try {
    let rosters = guildRosters(g, a, base);
    const teams = [guildTeam(g, a)];
    if (h) { rosters = guildRosters(h, a, rosters); teams.push(guildTeam(h, a)); }
    return { status: 'ok', reason: null, rosters, team: teams[0], teams };
  } catch (e) { return bad((e && e.message) || String(e)); }
}

/* #918 part 9: 友誼賽, my guild (home, the saved starter) against another guild's published members (away, starter 1). Both sides are frozen into the link: m= mine, n= theirs. */
/* #1001 part 9: `standinMine` / `standinTheirs` (optional, 1..100) = that guild has no base team and plays on stand-ins around that overall (guild may carry 0 members; its team index only names the side) */
export function versusLink({ mine, theirs, baseMine, baseTheirs, spMine = 0, spTheirs = 0, boMine, boTheirs, standinMine, standinTheirs, seed, commit, page = 'play.html' }) {
  const a = { away: baseTheirs, home: baseMine, sp: [spTheirs, spMine], seed }, g = { side: 1, members: mine, batting: boMine }, h = { side: 0, members: theirs, batting: boTheirs };
  if (standinMine !== undefined) g.standin = standinMine;
  if (standinTheirs !== undefined) h.standin = standinTheirs;
  const why = friendlyProblem(a) || guildProblem(g) || guildProblem(h);
  if (why) return { problem: why };
  return { link: `${guildShare(a, g, commit, page)}&n=${encodeURIComponent(memberParam(h))}` };
}
