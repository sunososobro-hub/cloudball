/* ui/friendly_end.js (#1634 part 4): the result card play.html draws at 終 of a guild 友誼賽.
 * Fails when
 *   - findEntry misses the entry kept at 開始 under any guild's key, returns another link's entry, or throws on blocked / bad storage,
 *   - the end card of a kept game differs from the guild page's cardOf (score, verdict, his line, pick, growth, turns), or carries no opponent,
 *   - a game with no kept entry (another browser) shows growth, turns or a counted-game claim, or a pick line when none was picked,
 *   - the card's link does not go back to guild.html.
 * Usage: node tests/friendly_end.check.mjs */
import * as engine from '../engine/index.js';
import { LOG_KEY, keepGame, cardOf } from '../ui/friendly_log.js';
import { findEntry, endCardOf, endCardNode } from '../ui/friendly_end.js';
import { friendlyResultAt } from '../league/friendly_result.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { myMemberIndex } from '../league/practice_guild.js';
import { pickParam } from '../ui/pick_end.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_end.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), DAY = '2026-12-13', load = async () => engine;
function started(i, pk) {
  const PID = `fa-bat${i}`, pl = { name: `Bea Bat${i}`, kind: 'bat', ovr: 70, pos: 'SS' };
  const pool = teamIds.map((t, k) => ({ kind: 'team', id: k }));
  const opp = opponentForGame({ day: DAY, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
  const view = freeView(PID, pl), me = myMemberIndex({ ...view, members: view.members.map(x => ({ ...x, me: true })) });
  const link = friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], seed: 2000 + i, commit: '', teamIds }).link.replace(/&e=$/, '');
  return { link: `${link}${pk ? `&pk=${pickParam(pk)}` : ''}&me=${me}`, opp: TEAMS[Number(opp.id)].short };
}
const store = o => ({ get length() { return Object.keys(o).length; }, key: i => Object.keys(o)[i] ?? null, getItem: k => (k in o ? o[k] : null) });
const node = tag => { const n = { tag, className: '', textContent: '', kids: [], attrs: {}, setAttribute(k, v) { n.attrs[k] = String(v); }, append(...xs) { n.kids.push(...xs); } }; return n; };
const all = n => [n, ...n.kids.flatMap(all)];

let cards = 0;
for (const [i, pk] of [[0, null], [1, { id: 'win', p: 0.5, label: '勝' }], [2, { id: 'hit', p: 0.62, label: '有安打' }], [3, { id: 'win', p: 0.5, label: '勝' }]]) {
  const s = started(i, pk), r = (await friendlyResultAt(s.link, { load, base: ROSTERS })).result;
  if (!r) { fail(`game ${i} did not play`); continue; }
  const entry = keepGame([], { link: s.link, opp: s.opp, label: pk ? pk.label : '', day: DAY, n: 1, of: 3, lead: false })[0];
  const st = store({ 'other.key': 'x', [LOG_KEY + 'g1']: '[]', [LOG_KEY + 'g2']: JSON.stringify([entry]) });
  const got = findEntry(st, s.link);
  if (!got || got.link !== s.link) { fail(`${s.link}: the kept entry was not found`); continue; }
  if (findEntry(st, s.link + '&x=1')) fail('another link found an entry');
  const want = cardOf(got, r, { today: DAY, left: 2 }), card = endCardOf(got, s.link, r, { today: DAY, left: 2 });
  for (const k of ['score', 'verdict', 'line', 'pick', 'gain', 'turns']) if (card[k] !== want[k]) fail(`${s.link}: ${k} 「${card[k]}」 is not the guild card's 「${want[k]}」`);
  if (!card.title.includes(s.opp)) fail(`${s.link}: no opponent in the title`);
  /* no entry: only the game */
  const bare = endCardOf(null, s.link, r, { today: DAY, left: 2 });
  if (bare.score !== want.score || bare.line !== want.line) fail(`${s.link}: the bare card does not show the game`);
  if (bare.gain || bare.turns || /不算數/.test(JSON.stringify(bare))) fail(`${s.link}: the bare card claims growth, turns or counting: ${JSON.stringify(bare)}`);
  if (!pk && bare.pick) fail(`${s.link}: the bare card has a pick line with no pick: ${bare.pick}`);
  if (pk && !bare.pick.includes('猜中') && !bare.pick.includes('沒猜中') && !bare.pick.includes('判定不了')) fail(`${s.link}: the bare card does not judge the pick: ${bare.pick}`);
  const box = endCardNode({ createElement: node }, card), links = all(box).filter(n => n.tag === 'a');
  if (links.length !== 1 || links[0].attrs.href !== 'guild.html' || links[0].textContent !== '回球團') fail(`${s.link}: the card link is ${JSON.stringify(links.map(n => n.attrs))}`);
  if (!all(box).some(n => n.textContent === card.score)) fail(`${s.link}: the score is not on the card`);
  cards++;
}
for (const bs of [null, {}, { length: 1, key: () => { throw new Error('blocked'); } }, store({ [LOG_KEY + 'g']: '{bad' })]) if (findEntry(bs, 'play.html?x=1') !== null) fail('blocked or bad storage gave an entry');
if (bad) { console.error(`friendly_end.check: ${bad} failure(s)`); process.exit(1); }
console.log(`friendly_end.check OK (${cards} end cards = the guild cards; bare card, link, storage)`);
