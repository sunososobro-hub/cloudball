/* ui/friendly_end.js (#1634 part 4): the result card on play.html at 終. Fails when
 *   - a link that is not a guild 友誼賽 (no `x=` or no `m=`) gets an entry,
 *   - a game kept at 開始 is not found again from `location.search` of its own link, in any of the stored lists, or a stored game of another link is taken,
 *   - the card of a kept game differs from the guild page's card (ui/friendly_log.js cardOf: same score, verdict, line, pick, growth, turns),
 *   - a link the browser did not keep (another device, cleared storage) shows a growth number or a turns line (the page cannot know it counted),
 *     or loses the score, verdict, his line or the pick's verdict,
 *   - bad stored text throws.
 * Usage: node tests/friendly_end.check.mjs */
import * as engine from '../engine/index.js';
import { LOG_KEY, keepGame, cardOf, resultCard } from '../ui/friendly_log.js';
import { endEntry, endCard } from '../ui/friendly_end.js';
import { friendlyResultAt } from '../league/friendly_result.js';
import { friendlyLink } from '../league/friendly_link.js';
import { freeGuildId, freeView } from '../league/friendly_free.js';
import { opponentForGame } from '../league/friendly_slate.js';
import { guildPlay, myMemberIndex } from '../league/practice_guild.js';
import { parseFriendly, friendlyOpening } from '../league/friendly.js';
import { pay, oddsOf } from '../league/predict.js';
import { NO_PICK_GAIN } from '../ui/friendly_start.js';
import { pickParam } from '../ui/pick_end.js';
import { ROSTERS } from '../league/players.js';
import { TEAMS } from '../league/teams.js';

let bad = 0;
const fail = m => { bad++; console.error('friendly_end.check FAIL: ' + m); };
const teamIds = TEAMS.map(t => t.id), DAY = '2026-12-13', load = async () => engine, OF = 3;
const q = link => new URLSearchParams(link.replace(/^[^?]*\?/, ''));

function started(kind, pos, i, pk) {
  const PID = `fa-${kind}${i}`, pl = { name: kind === 'bat' ? `Bea Bat${i}` : `Pip Arm${i}`, kind, ovr: 70, pos };
  const pool = teamIds.map((t, k) => ({ kind: 'team', id: k }));
  const opp = opponentForGame({ day: DAY, guildId: freeGuildId(PID), pool, exclude: [] }, 1);
  const view = freeView(PID, pl), me = myMemberIndex({ ...view, members: view.members.map(x => ({ ...x, me: true })) });
  const link = friendlyLink({ g: view, pick: { kind: 'team', id: Number(opp.id) }, opps: [], seed: 2000 + i, commit: '', teamIds }).link.replace(/&e=$/, '');
  return { link: `${link}${pk ? `&pk=${pickParam(pk)}` : ''}&me=${me}`, opp: TEAMS[Number(opp.id)].short, name: pl.name };
}
/* the game play.html plays for the link, to the end */
function finished(link) {
  const p = q(link), x = p.get('x'), a = parseFriendly(x), gp = guildPlay(x, p.get('m'), ROSTERS, p.get('n'));
  const side = Number(/^([01])~/.exec(p.get('m'))[1]), game = friendlyOpening(x, engine, gp.rosters).opening.game;
  return { side, game, sc: game.final.sc };
}
const read = async link => { const r = await friendlyResultAt(link, { load, base: ROSTERS }); if (r.status !== 'ok') throw new Error(`${link}: ${r.status} ${r.reason}`); return r.result; };


const DAYK = DAY;
let cards = 0;
for (let i = 0; i < 6; i++) {
  const pk = i % 2 ? { id: 'win', p: 0.5, label: '勝' } : null, s = started('bat', 'SS', i, pk), search = s.link.replace(/^play\.html/, '');
  const kept = JSON.stringify(keepGame([], { link: s.link, opp: s.opp, label: pk ? pk.label : '', day: DAYK, n: 1, of: OF, lead: false }));
  const other = JSON.stringify(keepGame([], { link: started('bat', 'SS', i + 50, null).link, opp: 'x', day: DAYK, n: 1, of: OF }));
  const e = endEntry(search, [other, 'not json', kept]), r = (await friendlyResultAt(s.link, { load, base: ROSTERS })).result;
  if (!e || !e.known || e.link !== s.link || e.opp !== s.opp) { fail(`${s.link}: the kept game was not found: ${JSON.stringify(e)}`); continue; }
  const want = cardOf(e, r, { today: DAYK, left: 2 }), got = endCard(e, r, { today: DAYK, left: 2 });
  for (const k of ['score', 'verdict', 'line', 'pick', 'gain', 'turns']) if (got[k] !== want[k]) fail(`${s.link}: card ${k} differs from the guild page's: ${got[k]} / ${want[k]}`);
  if (!got.title.includes(s.opp)) fail(`${s.link}: the card does not name the opponent`);
  const u = endEntry(search, [other]), bare = endCard(u, r, { today: DAYK, left: 2 });
  if (!u || u.known || u.link !== s.link) fail(`${s.link}: an unkept game must give a bare entry`);
  if (bare.gain || bare.turns || /成長 \+/.test(JSON.stringify(bare))) fail(`${s.link}: an unkept game shows growth or turns: ${JSON.stringify(bare)}`);
  if (bare.score !== want.score || bare.verdict !== want.verdict || bare.line !== want.line) fail(`${s.link}: an unkept game lost score, verdict or line`);
  if (pk && !bare.pick.includes('「')) { /* label unknown: the pick id stands in */ }
  if (pk && !/猜中了|沒猜中|判定不了/.test(bare.pick)) fail(`${s.link}: an unkept game lost the pick's verdict: ${bare.pick}`);
  if (!pk && bare.pick) fail(`${s.link}: an unkept no-pick game claims a pick line: ${bare.pick}`);
  const node = tag => { const n = { tag, className: '', textContent: '', kids: [], attrs: {}, setAttribute(k, v) { n.attrs[k] = String(v); }, append(...xs) { n.kids.push(...xs); } }; return n; };
  const all = n => [n, ...n.kids.flatMap(all)], box = resultCard({ createElement: node }, got, s.link);
  if (!all(box).some(n => n.tag === 'a' && n.attrs.href === s.link)) fail('the card does not link the game');
  cards++;
}
for (const bad_ of ['', '?x=1-2', '?m=0~a', '?o=own']) if (endEntry(bad_, []) !== null) fail(`not a guild 友誼賽: ${bad_}`);
if (endEntry('?x=1-2-3&m=0~a', null).known !== false) fail('null stored list must give a bare entry');
if (!LOG_KEY.startsWith('cloudball.')) fail('LOG_KEY');
if (bad) { console.error(`friendly_end.check: ${bad} failure(s)`); process.exit(1); }
console.log(`friendly_end.check OK (${cards} kept games found and drawn like the guild page; unkept links show no growth or turns; non-guild links give none)`);
