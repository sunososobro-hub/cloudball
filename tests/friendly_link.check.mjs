/* league/friendly_link.js (#1208 part 4): the 友誼賽 link the browser box builds and the nightly 預測 recompute rebuilds. Fails when
 *   - friendlyLink gives another link than practiceLink / versusLink with the page's arguments (computer opponent, guild opponent, a guild
 *     with no base team = stand-ins of the median, a saved batting order and starter), or a link for a guild opponent missing from opps,
 *   - a guild read from GET /api/guilds/export (exportView) rebuilds another game than the same guild as the page shows it (viewOf shape):
 *     other link, other lineup hash, so the nightly job would void every honest lock,
 *   - a changed lineup keeps the lineup hash (the nightly job could not see the change),
 *   - oppPick misreads 'team:N' / 'guild:<id>' or accepts a malformed id,
 *   - the module touches Math.random, Date, fetch or the DOM.
 * Usage: node tests/friendly_link.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { friendlyLink, exportView, oppPick } from '../league/friendly_link.js';
import { practiceLink, practiceMembers, versusLink } from '../league/practice_guild.js';
import { versusOpponents } from '../league/guild_versus.js';
import { matchupOf } from '../ui/friendly_pick.js';
import { lineupHash } from '../league/odds.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0;
const fail = m => { bad++; console.error('friendly_link.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), commit = 'b'.repeat(40), seed = 0, median = 61;

const mem = (name, kind, pos, ovr, extra = {}) => ({ leader: false, coach: false, player: { name, kind, pos, ovr }, ...extra });
const members = [mem('Ann Tester', 'bat', ROSTERS[1].bat[3].pos, 77, { leader: true }), mem('Cy Tester', 'bat', 'C', 64), mem('Bo Tester', 'pit', 'SP', 70, { coach: true }), mem('Di Tester', 'pit', 'SP', 66)];
const bo = [8, 7, 6, 5, 4, 3, 2, 1, 0];
/* the same guild twice: as the page shows it (viewOf) and as the export carries it */
const view = { id: 'abcdef012345', base: { id: teamIds[1], name: 'x' }, lineup: { batting: bo, sp: 1, saved: true }, members };
const exp = { id: 'abcdef012345', name: 'Testers', base: teamIds[1], settings: null, sp: 1, bo, members };
const noBaseView = { id: '0123456789ab', base: null, lineup: { batting: [0, 1, 2, 3, 4, 5, 6, 7, 8], sp: 0, saved: false }, members };
const noBaseExp = { id: '0123456789ab', name: 'Free', base: '', settings: null, sp: 0, members };

const lock = { guilds: [{ id: 'fedcba987654', name: 'Rivals', base: teamIds[3], sp: 1, bo: [1, 0, 2, 3, 4, 5, 6, 7, 8], members: [mem('Ed Rival', 'bat', 'SS', 72), mem('Flo Rival', 'pit', 'SP', 69)] },
  { id: '111111111111', name: 'Nobase', base: '', sp: 0, members: [mem('Gus Rival', 'bat', 'CF', 58)] }] };
const opps = versusOpponents(lock, view);
if (opps.length !== 2) fail('fixture: versusOpponents gave ' + opps.length);

/* 1. the same link as the page's own arguments */
{
  const r = friendlyLink({ g: view, pick: { kind: 'team', id: 2 }, opps, median, seed, commit, teamIds });
  const want = practiceLink({ members: practiceMembers(view), base: 1, opp: 2, sp: 1, bo, seed, commit, standin: undefined });
  if (!r || r.link !== want.link) fail('computer opponent: ' + (r && r.link) + ' != ' + want.link);
  const n = friendlyLink({ g: noBaseView, pick: { kind: 'team', id: 0 }, opps, median, seed, commit, teamIds });
  const wantN = practiceLink({ members: practiceMembers(noBaseView), base: 1, opp: 0, sp: 0, bo: undefined, seed, commit, standin: median });
  if (!n || n.link !== wantN.link) fail('no base team vs team 0: ' + (n && n.link) + ' != ' + wantN.link);
  const o = opps.find(x => x.id === 'fedcba987654');
  const v = friendlyLink({ g: view, pick: { kind: 'guild', id: o.id }, opps, median, seed, commit, teamIds });
  const wantV = versusLink({ mine: practiceMembers(view), theirs: o.members, baseMine: 1, baseTheirs: 3, spMine: 1, spTheirs: 1, boMine: bo, boTheirs: o.bo, standinMine: undefined, standinTheirs: undefined, seed, commit });
  if (!v || v.link !== wantV.link) fail('guild opponent: ' + (v && v.link) + ' != ' + wantV.link);
  if (friendlyLink({ g: view, pick: { kind: 'guild', id: 'nothere12345' }, opps, median, seed, commit, teamIds }) !== null) fail('a guild opponent missing from opps gave a link');
  if (friendlyLink({ g: view, pick: { kind: 'team', id: 99 }, opps, median, seed, commit, teamIds }) !== null) fail('a team index out of range gave a link');
}

/* 2. export guild = page guild: same link, same lineup hash */
for (const [v, e] of [[view, exp], [noBaseView, noBaseExp]]) {
  const ev = exportView(e);
  for (const pick of [{ kind: 'team', id: 2 }, { kind: 'team', id: 1 }, { kind: 'guild', id: 'fedcba987654' }, { kind: 'guild', id: '111111111111' }]) {
    const a = friendlyLink({ g: v, pick, opps: versusOpponents(lock, v), median, seed, commit, teamIds });
    const b = friendlyLink({ g: ev, pick, opps: versusOpponents(lock, ev), median, seed, commit, teamIds });
    if ((a && a.link) !== (b && b.link)) { fail(`export view of ${e.id} vs ${JSON.stringify(pick)}: other link`); continue; }
    if (!a || !a.link) continue;
    const ma = matchupOf(a.link, ROSTERS), mb = matchupOf(b.link, ROSTERS);
    if (!ma || !mb || lineupHash(ma.rosters[0]) !== lineupHash(mb.rosters[0])) fail(`export view of ${e.id} vs ${JSON.stringify(pick)}: other lineup hash`);
  }
}
{ /* a changed lineup is a different hash */
  const a = matchupOf(friendlyLink({ g: exportView(exp), pick: { kind: 'team', id: 2 }, opps, median, seed, commit, teamIds }).link, ROSTERS);
  const b = matchupOf(friendlyLink({ g: exportView({ ...exp, bo: undefined }), pick: { kind: 'team', id: 2 }, opps, median, seed, commit, teamIds }).link, ROSTERS);
  if (lineupHash(a.rosters[0]) === lineupHash(b.rosters[0])) fail('a changed batting order kept the lineup hash');
}
if (exportView(null) !== null || exportView({}) !== null) fail('exportView of a non-guild');

/* 3. oppPick */
for (const [s, want] of [['team:3', { kind: 'team', id: 3 }], ['guild:fedcba987654', { kind: 'guild', id: 'fedcba987654' }], ['team:x', null], ['nope:1', null], ['', null], [null, null]]) {
  if (JSON.stringify(oppPick(s)) !== JSON.stringify(want)) fail(`oppPick(${s}) = ${JSON.stringify(oppPick(s))}`);
}

/* 4. pure */
const src = readFileSync(path.join(ROOT, 'league/friendly_link.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const w of ['Math.random', 'Date.now', 'new Date', 'fetch(', 'document', 'localStorage', 'crypto']) if (src.includes(w)) fail(`league/friendly_link.js uses ${w}`);

if (bad) process.exit(1);
console.log('friendly_link.check OK');
