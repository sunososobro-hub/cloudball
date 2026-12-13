/* ui/friendly_end.js (#1634 part 4): the result card play.html shows at 終 of a guild 友誼賽.
 * Fails when
 *   - the card data play.html makes from the game it played (rosters put in the page's ROSTERS as its friendly loader does) is not
 *     friendlyResultAt(link) of the same link (the guild page's card on return), for picks and no pick, batter and starter,
 *   - the entry kept at 開始 is not found for its own link (or is found for another game), or a thrown Storage breaks it,
 *   - with the entry the card is not the guild page's cardOf, or without it the card guesses an opponent, a label, a count or turns,
 *   - a link with own player `o=` or no guild side gets a card, or the card drawn on play.html carries a 看重播 link.
 * Usage: node tests/friendly_end.check.mjs */
import * as engine from '../engine/index.js';
import { endResult, logPairs, findEntry, endCard } from '../ui/friendly_end.js';
import { LOG_KEY, keepGame, cardOf, resultCard } from '../ui/friendly_log.js';
import { friendlyResultAt } from '../league/friendly_result.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { guildPlay, myMemberIndex } from '../league/practice_guild.js';
import { parseFriendly, friendlyOpening } from '../league/friendly.js';
import { pickParam } from '../ui/pick_end.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0, cards = 0;
const fail = m => { bad++; console.error('friendly_end.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), DAY = '2026-12-13', load = async () => engine;
const q = link => new URLSearchParams(link.replace(/^[^?]*\?/, ''));

function started(kind, pos, i, pk) {
  const PID = `fa-${kind}${i}`, pl = { name: kind === 'bat' ? `Bea Bat${i}` : `Pip Arm${i}`, kind, ovr: 70, pos };
  const pool = teamIds.map((t, k) => ({ kind: 'team', id: k }));
  const opp = opponentForGame({ day: DAY, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
  const view = freeView(PID, pl), me = myMemberIndex({ ...view, members: view.members.map(x => ({ ...x, me: true })) });
  const link = friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], seed: 3000 + i, commit: '', teamIds }).link.replace(/&e=$/, '');
  return { link: `${link}${pk ? `&pk=${pickParam(pk)}` : ''}&me=${me}`, opp: TEAMS[Number(opp.id)].short };
}
/* what play.html holds at 終: the played game and its ROSTERS with the guild teams put in (play.html friendly loader) */
function played(link) {
  const p = q(link), x = p.get('x'), gp = guildPlay(x, p.get('m'), ROSTERS, p.get('n'));
  const page = ROSTERS.map(r => r);
  for (const t of gp.teams) page[t] = gp.rosters[t];
  return { game: friendlyOpening(x, engine, gp.rosters).opening.game, rosters: page, search: '?' + link.replace(/^[^?]*\?/, '') };
}
const storage = map => ({ get length() { return Object.keys(map).length; }, key: i => Object.keys(map)[i] ?? null, getItem: k => map[k] ?? null });

const node = tag => { const n = { tag, className: '', textContent: '', kids: [], attrs: {}, setAttribute(k, v) { n.attrs[k] = String(v); }, append(...xs) { n.kids.push(...xs); } }; return n; };
const all = n => [n, ...n.kids.flatMap(all)];

for (let i = 0; i < 6; i++) {
  for (const [kind, pos] of [['bat', 'SS'], ['pit', 'SP']]) {
    for (const pk of [null, { id: 'win', p: 0.5, label: '勝' }, { id: 'hit', p: 0.62, label: '有安打' }]) {
      const s = started(kind, pos, i, pk), P = played(s.link);
      const r = endResult(P.game, { search: P.search, rosters: P.rosters }), want = (await friendlyResultAt(s.link, { load, base: ROSTERS })).result;
      if (!r) { fail(`${s.link}: no card data`); continue; }
      if (JSON.stringify(r) !== JSON.stringify(want)) fail(`${s.link}: play.html card data ${JSON.stringify(r)} is not the guild page's ${JSON.stringify(want)}`);
      cards++;
      /* the entry kept at 開始, in its guild's list next to another guild's list */
      const entry = keepGame([], { link: s.link, opp: s.opp, label: pk ? pk.label : '', day: DAY, n: 2, of: 3, lead: false })[0];
      const other = started(kind, pos, i + 10, pk), map = { [LOG_KEY + 'g1']: JSON.stringify(keepGame([], { link: other.link, opp: 'x', day: DAY, n: 1, of: 3 })), [LOG_KEY + 'g2']: JSON.stringify([entry]), 'cloudball.other': '[]' };
      const found = findEntry(logPairs(storage(map)), P.search);
      if (!found || found.link !== s.link) fail(`${s.link}: the kept entry was not found`);
      const c = endCard(found, r, DAY);
      if (JSON.stringify(c) !== JSON.stringify(cardOf(entry, want, { today: DAY, left: null }))) fail(`${s.link}: the card is not the guild page's card`);
      if (c.turns !== '今天還有 1 場算數' || !c.title.includes(s.opp)) fail(`${s.link}: card ${JSON.stringify(c)}`);
      if (findEntry(logPairs(storage({ [LOG_KEY + 'g1']: map[LOG_KEY + 'g1'] })), P.search)) fail(`${s.link}: another game's entry was taken for this one`);
      /* no entry: no guesses */
      const n = endCard(null, r, DAY);
      if (n.turns !== '' || /對 /.test(n.title) || /「/.test(n.pick) || !n.gain.includes(`+${r.gain.toFixed(1)}`) || /不算數/.test(n.gain)) fail(`${s.link}: card without entry guesses: ${JSON.stringify(n)}`);
      if (n.score !== c.score || n.verdict !== c.verdict || n.line !== c.line) fail(`${s.link}: card without entry shows another game`);
      if (pk && !n.pick.includes(r.pick.hit === true ? '猜中了' : r.pick.hit === false ? '沒猜中' : '判定不了')) fail(`${s.link}: pick ${n.pick}`);
      const box = resultCard({ createElement: node }, c, null);
      if (all(box).some(x => x.tag === 'a')) fail('the play.html card links a replay');
    }
  }
}

/* not a guild 友誼賽: no card */
{
  const s = started('bat', 'SS', 1, null), P = played(s.link);
  if (endResult(P.game, { search: P.search + '&o=x', rosters: P.rosters })) fail('an own-player link got a card');
  if (endResult(P.game, { search: P.search.replace(/&m=[^&]*/, ''), rosters: P.rosters })) fail('a link with no guild side got a card');
  if (endResult(null, { search: P.search, rosters: P.rosters })) fail('no game got a card');
  if (findEntry([], '?t=2026-12-13-0') !== null) fail('a non-friendly link found an entry');
  const thrower = { get length() { throw new Error('SecurityError'); } };
  if (logPairs(thrower).length || logPairs(null).length) fail('a blocked storage gave pairs');
  if (findEntry([[LOG_KEY + 'g', '{bad']], P.search) !== null) fail('bad stored text gave an entry');
}

if (bad) { console.error(`friendly_end.check: ${bad} failure(s)`); process.exit(1); }
console.log(`friendly_end.check OK (${cards} play.html cards = the guild page's card data; entry found, no guesses without it, no replay link)`);
