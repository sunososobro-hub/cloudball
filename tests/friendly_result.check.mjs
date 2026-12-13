/* 友誼賽 result from its link alone (#1634 part 2, league/friendly_result.js). Fails when
 *   - the score is not the final score of the game play.html plays for that link (guildPlay + linkChoice + friendlyOpening), or its side is flipped,
 *   - his batting line is not the engine's stats rows under his roster name, or he gets a line with no `me=`,
 *   - a starter's pitching line is not his pst row,
 *   - the pick verdict is not league/pred_hits.js pickHit on the game seen from his side (and his played slot after a band choice),
 *   - the gain is not oddsOf(pay(p)) on a hit, 0 on a miss, GAIN_VOID (= ui/friendly_start.js NO_PICK_GAIN) with no or a void pick,
 *   - the same link (finished or abandoned: nothing but the link) gives other bytes, or a bad link / a failed engine load is not reported.
 * Usage: node tests/friendly_result.check.mjs */
import * as engine from '../engine/index.js';
import { friendlyResultAt, resultOf, pickOf, GAIN_VOID } from '../league/friendly_result.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { guildPlay, memberSeatId, myMemberIndex } from '../league/practice_guild.js';
import { parseFriendly, friendlyOpening } from '../league/friendly.js';
import { linkChoice, choiceParam } from '../league/friendly_choice.js';
import { gameOutcome, pickHit } from '../league/pred_hits.js';
import { pay, oddsOf } from '../league/predict.js';
import { NO_PICK_GAIN } from '../ui/friendly_start.js';
import { pickParam } from '../ui/pick_end.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_result.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), DATE = '2026-12-01', load = async () => engine;
const q = link => new URLSearchParams(link.replace(/^[^?]*\?/, ''));

if (`+${GAIN_VOID.toFixed(1)}` !== NO_PICK_GAIN) fail(`GAIN_VOID ${GAIN_VOID} is not the ask box's ${NO_PICK_GAIN}`);
if (JSON.stringify(pickOf(pickParam({ id: 'runs-over-8.5', p: 0.4321 }))) !== JSON.stringify({ id: 'runs-over-8.5', p: 0.4321 })) fail('pk= does not round-trip');
if (pickOf('win.1') || pickOf('') || pickOf('Win.0.5')) fail('a bad pk= parsed');

/* the game play.html plays for a link, done the long way */
function played(link) {
  const p = q(link), x = p.get('x'), a = parseFriendly(x), gp = guildPlay(x, p.get('m'), ROSTERS, p.get('n'));
  const ch = p.get('c') ? linkChoice(gp.rosters, a, p.get('c')) : null, ros = ch ? ch.rosters : gp.rosters;
  return { a, ros, game: friendlyOpening(x, engine, ros, (ch && ch.agents) || undefined).opening.game };
}

function player(kind, pos, i) {
  const PID = `fa-${kind}${i}`, pl = { name: kind === 'bat' ? `Bea Bat${i}` : `Pip Arm${i}`, kind, ovr: 70, pos };
  const pool = teamIds.map((t, k) => ({ kind: 'team', id: k }));
  const opp = opponentForGame({ day: DATE, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
  const view = freeView(PID, pl), me = myMemberIndex({ ...view, members: view.members.map(x => ({ ...x, me: true })) });
  return { view, me, link: friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], seed: 1000 + i, commit: '', teamIds }).link };
}

let hits = 0, misses = 0, bats = 0;
for (let i = 0; i < 12; i++) {
  const { link: base0, me } = player('bat', 'SS', i);
  const base = base0.replace(/&e=$/, '');
  if (me < 0) { fail(`player ${i} has no member place`); continue; }
  const P = played(base), side = Number(/^([01])~/.exec(q(base).get('m'))[1]), sc = P.game.final.sc;
  for (const pk of [null, { id: 'win', p: 0.5 }, { id: 'hit', p: 0.62 }, { id: 'tb2', p: 0.31 }, { id: 'runs-over-8.5', p: 0.45 }]) {
    const link = `${base}${pk ? `&pk=${pickParam(pk)}` : ''}&me=${me}`;
    const r = await friendlyResultAt(link, { load, base: ROSTERS, turn: { n: 1, of: 3 } });
    if (r.status !== 'ok') { fail(`${link}: ${r.status} ${r.reason}`); continue; }
    const R = r.result;
    if (R.score.mine !== sc[side] || R.score.theirs !== sc[1 - side]) fail(`${link}: score ${JSON.stringify(R.score)}, game ${sc}`);
    if (R.won !== (sc[side] === sc[1 - side] ? null : sc[side] > sc[1 - side])) fail(`${link}: won ${R.won}`);
    if (R.turnsLeft !== 2) fail(`turns left ${R.turnsLeft}`);
    const seat = memberSeatId(q(link).get('x'), q(link).get('m'), String(me)), team = side ? P.a.home : P.a.away;
    const mine = P.ros[team], who = mine.bat.slice(0, 9).findIndex(b => b.id === seat);
    if (who < 0) { fail(`${link}: he is not in the nine`); continue; }
    if (R.name !== mine.bat[who].name) fail(`${link}: name ${R.name}`);
    const rows = P.game.batters[side].map((n, k) => (n === R.name ? P.game.stats[side][k] : null)).filter(Boolean);
    for (const k of ['ab', 'h', 'hr', 'rbi', 'bb', 'k']) if (!R.bat || R.bat[k] !== rows.reduce((s, x) => s + x[k], 0)) fail(`${link}: bat ${k} ${R.bat && R.bat[k]}`);
    if (R.pit) fail(`${link}: a batter has a pitching line`);
    if (!pk) { if (R.pick !== null || R.gain !== GAIN_VOID) fail(`${link}: no pick -> ${JSON.stringify(R.pick)} gain ${R.gain}`); continue; }
    const flip = side === 0 ? P.game : { ...P.game, final: { sc: [sc[1], sc[0]] }, stream: P.game.stream.map(x => ({ ...x, team: 1 - x.team })), pst: [P.game.pst[1], P.game.pst[0]] };
    const want = pickHit(pk.id, gameOutcome(flip), who + 1);
    if (R.pick.hit !== want) fail(`${link}: ${pk.id} judged ${R.pick.hit}, want ${want}`);
    if (pk.id === 'win' && want !== (sc[side] > sc[1 - side])) fail(`${link}: win verdict is not the score`);
    const g = want === true ? oddsOf(pay(pk.p)) : want === false ? 0 : GAIN_VOID;
    if (R.gain !== g) fail(`${link}: gain ${R.gain}, want ${g}`);
    if (want === true) hits++; else if (want === false) misses++;
    bats++;
    /* abandoned = the same link later: the same card, byte for byte */
    const again = await friendlyResultAt(link, { load, base: ROSTERS, turn: { n: 1, of: 3 } });
    if (JSON.stringify(again) !== JSON.stringify(r)) fail(`${link}: the same link gave other bytes`);
  }
  /* no me=: score and pick, no line; a player pick cannot be judged without his seat -> void */
  const r = (await friendlyResultAt(`${base}&pk=${pickParam({ id: 'hit', p: 0.6 })}`, { load, base: ROSTERS })).result;
  if (!r || r.name !== null || r.bat !== null || r.pick.hit !== null || r.gain !== GAIN_VOID || r.turnsLeft !== null) fail(`no me=: ${JSON.stringify(r)}`);
  /* a band choice: judged on the slot he played */
  if (i === 0) {
    const nine = P.ros[side ? P.a.home : P.a.away].bat.slice(0, 9), seat = memberSeatId(q(base).get('x'), q(base).get('m'), String(me)), slot = nine.findIndex(b => b.id === seat) + 1;
    const band = slot <= 2 ? 'low' : 'top', c = choiceParam({ slot, isSP: false }, { band, ap: 'balanced' }), link = `${base}&c=${c}&me=${me}&pk=${pickParam({ id: 'hit', p: 0.6 })}`;
    const Q = played(link), rr = (await friendlyResultAt(link, { load, base: ROSTERS })).result, mine = Q.ros[side ? Q.a.home : Q.a.away];
    const now = mine.bat.slice(0, 9).findIndex(b => b.id === seat) + 1;
    if (now === slot) fail('band choice did not move him');
    const flip = side === 0 ? Q.game : { ...Q.game, final: { sc: [Q.game.final.sc[1], Q.game.final.sc[0]] }, stream: Q.game.stream.map(x => ({ ...x, team: 1 - x.team })), pst: [Q.game.pst[1], Q.game.pst[0]] };
    if (rr.pick.hit !== pickHit('hit', gameOutcome(flip), now)) fail(`band choice: judged ${rr.pick.hit} not on slot ${now}`);
  }
}
if (bats < 40 || !hits || !misses) fail(`too few judged picks: ${bats} (hits ${hits}, misses ${misses})`);

/* a starter: his pitching line */
{
  const { link, me } = player('pit', 'SP', 0), base = link.replace(/&e=$/, ''), P = played(base), side = Number(/^([01])~/.exec(q(base).get('m'))[1]);
  const r = (await friendlyResultAt(`${base}&me=${me}`, { load, base: ROSTERS })).result;
  const i = P.game.staff[side].findIndex(p => p.name === r.name), s = P.game.pst[side][i];
  if (!r.pit || i < 0) fail(`starter: no pitching line ${JSON.stringify(r)}`);
  else for (const k of ['outs', 'h', 'r', 'bb', 'k', 'hr', 'bf']) if (r.pit[k] !== s[k]) fail(`starter: ${k} ${r.pit[k]} vs ${s[k]}`);
}

/* links that are not a guild friendly, a broken one, an engine that does not load */
if ((await friendlyResultAt('play.html?x=0-1-0-0-5', { load, base: ROSTERS })).status !== 'none') fail('no m= is not none');
if ((await friendlyResultAt('play.html?x=0-0-0-0-5&m=1~b.SS.70.A', { load, base: ROSTERS })).status !== 'invalid') fail('a team against itself is not invalid');
{
  const { link } = player('bat', 'SS', 99), pinned = `${link.replace(/&e=$/, '')}&e=${'a'.repeat(40)}`;
  const r = await friendlyResultAt(pinned, { load: async c => { if (c) throw new Error('offline'); return engine; }, base: ROSTERS });
  if (r.status !== 'unavailable' || r.result !== null) fail(`engine load failure: ${r.status}`);
}
try { resultOf(null, { side: 0 }); fail('resultOf took no game'); } catch { /* expected */ }

if (bad) { console.error(`friendly_result.check: ${bad} failure(s)`); process.exit(1); }
console.log(`friendly_result.check OK (${bats} judged picks: ${hits} hit, ${misses} missed; starter line; same link = same bytes)`);
