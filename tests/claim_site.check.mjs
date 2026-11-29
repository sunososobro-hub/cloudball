/* #627 part 8: the site export reads a claimed snapshot player's seat (`player.replaces`). Fails when
 *   - placeClaims with no claims changes the players, or changes its input;
 *   - a claimed 自由市場 player is not on his team's 二軍 (tier 2, no system flag), keeps a 系統 flag, or the filler he `replaces` is still there;
 *   - any other row changes;
 *   - an unknown team, an id not in the snapshot, a 一軍 player, or a `replaces` that is not a 系統 二軍 filler of that team is not an error;
 *   - siteFiles with a claim (seat chosen by league/claim.js claimPlayer, as the server does) is not the committed players.json moved by placeClaims.
 * Usage: node tests/claim_site.check.mjs */
import { readFileSync } from 'node:fs';
import { placeClaims, siteFiles, TIER } from '../league/tools/site.mjs';
import { claimPlayer } from '../league/claim.js';

const problems = [], bad = m => problems.push(m);
const SNAP = JSON.parse(readFileSync(new URL('../league/site/players.json', import.meta.url), 'utf8')), frozen = JSON.stringify(SNAP);
const ids = Object.keys(SNAP).sort(), teams = [...new Set(ids.map(i => SNAP[i].team).filter(Boolean))].sort();
const free = ids.filter(i => SNAP[i].tier === TIER.FREE && !SNAP[i].system && claimPlayer(SNAP, { fan: 'f1', playerId: i, team: teams[0] }).reason === null);
if (!free.length) bad('the snapshot has no claimable 自由市場 player for a team');

if (JSON.stringify(placeClaims(SNAP)) !== frozen) bad('placeClaims with no claims must change nothing');

/* a claim whose seat replaces a filler, and (when there is one) a claim into an open seat */
let withGone = null, open = null;
for (const t of teams) for (const i of free) {
  const r = claimPlayer(SNAP, { fan: 'f1', playerId: i, team: t });
  if (r.reason) continue;
  if (r.replaced && !withGone) withGone = { team: t, id: i, replaces: r.replaced };
  if (!r.replaced && !open) open = { team: t, id: i };
}
if (!withGone) bad('no claim in the snapshot replaces a 系統 filler (the check has nothing to test)');
else {
  const out = placeClaims(SNAP, [{ team: withGone.team, player: { id: withGone.id, replaces: withGone.replaces } }]);
  const p = out[withGone.id];
  if (!p || p.team !== withGone.team || p.tier !== TIER.SECOND || 'system' in p) bad(`claimed ${withGone.id} is not on ${withGone.team}'s 二軍 without a system flag`);
  if (Object.hasOwn(out, withGone.replaces)) bad(`the replaced filler ${withGone.replaces} is still in players`);
  if (Object.keys(out).length !== ids.length - 1) bad('a claim that replaces a filler must leave one row fewer');
  for (const i of ids) if (i !== withGone.id && i !== withGone.replaces && JSON.stringify(out[i]) !== JSON.stringify(SNAP[i])) bad(`row ${i} changed`);
  const want = claimPlayer(SNAP, { fan: 'f1', playerId: withGone.id, team: withGone.team }).players;
  const seatOf = ps => Object.keys(ps).filter(i => ps[i].team === withGone.team && ps[i].tier === TIER.SECOND).sort().join();
  if (seatOf(out) !== seatOf(want)) bad('the exported 二軍 differs from claimPlayer\'s');
  /* end to end: the export with this fan = the committed snapshot moved by placeClaims */
  const files = siteFiles(undefined, [{ team: withGone.team, player: { id: withGone.id, place: 'second', team: withGone.team, replaces: withGone.replaces } }], SNAP);
  if (files['players.json'] !== JSON.stringify(out, null, 2) + '\n') bad('siteFiles with a claim is not players.json moved by placeClaims');
}
if (open) {
  const out = placeClaims(SNAP, [{ team: open.team, player: { id: open.id } }]);
  if (out[open.id].tier !== TIER.SECOND || out[open.id].team !== open.team || Object.keys(out).length !== ids.length) bad('an open-seat claim must move the row and drop nobody');
}

/* refusals */
const throws = (why, claims) => { let t = false; try { placeClaims(SNAP, claims); } catch { t = true; } if (!t) bad(`${why} must be an error`); };
const anyFree = free[0], first = ids.find(i => SNAP[i].tier === TIER.FIRST);
const fan2 = ids.find(i => SNAP[i].tier === TIER.SECOND && !SNAP[i].system), sysOther = ids.find(i => SNAP[i].system && SNAP[i].tier === TIER.SECOND && SNAP[i].team !== teams[0]);
throws('an unknown team', [{ team: 'nope', player: { id: anyFree } }]);
throws('an id not in the snapshot', [{ team: teams[0], player: { id: 'fa-not-there' } }]);
throws('a 一軍 player', [{ team: teams[0], player: { id: first } }]);
if (sysOther) throws('replacing another team\'s filler', [{ team: teams[0], player: { id: anyFree, replaces: sysOther } }]);
if (fan2 && SNAP[fan2].team === teams[0]) throws('replacing a non-系統 player', [{ team: teams[0], player: { id: anyFree, replaces: fan2 } }]);
throws('replacing a missing row', [{ team: teams[0], player: { id: anyFree, replaces: 'fa-not-there' } }]);
if (JSON.stringify(SNAP) !== frozen) bad('placeClaims changed its input');

if (problems.length) { console.error('claim_site check FAILED:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`claim_site check: ok (replace ${withGone && withGone.id} -> ${withGone && withGone.team}, open seat ${open ? open.id : 'none'})`);
