/* NPC leave rule, pure (#917 part 2): league/npc_leave.js. Runs 50+ windows of real guild_schedule nights (a 5-guild division, so byes,
 * finals and season breaks of 'off' nights) and fails when
 *   - a guild that plays every offered night loses an NPC, or a guild at exactly the demand of its players loses one;
 *   - a dormant (or all-休賽) guild of 9 NPCs loses more than MAX_LEAVES_PER_GUILD_PER_WINDOW in a window, not strongest first (ties by name),
 *     or loses one before LEAVE_AFTER_WINDOWS short windows;
 *   - a real (fan-agent) player leaves; a window with no offered night counts; a leaver can rejoin inside the cooldown;
 *   - destinations do not fill the lowest-id short 系統工會 seat first, then the 自由市場;
 *   - the same history (any member order) gives different bytes.
 * Usage: node tests/npc_leave.check.mjs */
import * as L from '../league/npc_leave.js';
import { nightPlan, seasonNights } from '../league/guild_schedule.js';

const problems = [], bad = m => problems.push(m);
const W = L.WINDOW_NIGHTS, WINDOWS = 50, BREAK = 9;   /* odd break, so seasons and windows never line up */

/* public night history: seasons of a 5-guild division (6 nights: 5 round nights with a bye each + 1 final), BREAK 'off' nights between */
const guilds = ['ga', 'gb', 'gc', 'gd', 'ge'].map((id, i) => ({ id, power: 50 - i }));
const marks = Object.fromEntries(guilds.map(g => [g.id, []]));
const LEN = seasonNights(guilds.length);
for (let night = 0; marks.ga.length < WINDOWS * W;) {
  for (let k = 0; k < LEN; k++, night++) {
    const p = nightPlan({ guilds, night: k });
    for (const g of guilds) marks[g.id].push(L.markOf(p, g.id));
  }
  for (let k = 0; k < BREAK; k++) for (const g of guilds) marks[g.id].push('off');
}
if (!marks.ga.includes('bye') || !marks.ga.includes('off')) bad('the history has no bye or no season break');

const nine = Array.from({ length: 9 }, (_, i) => ({ id: 'n' + i, name: 'N' + 'IHGFEDCBA'[i], npc: true, joined: 0, ovr: [95, 90, 90, 84, 80, 72, 66, 60, 40][i] }));
const fan = { id: 'f1', name: 'Fan', npc: false, joined: 0, ovr: 99 };

/* a guild that plays every offered night loses nobody */
{ const out = L.leaversOf({ members: [...nine, fan], marks: marks.ga });
  if (out.length) bad(`playing every offered night: ${out.length} left`); }

/* a dormant guild: every night offered and lost */
const dormant = marks.ga.map(m => (m === 'off' ? 'off' : 'dormant'));
{ const out = L.leaversOf({ members: [...nine, fan], marks: dormant }), perWin = new Map();
  for (const l of out) perWin.set(l.window, (perWin.get(l.window) || 0) + 1);
  if ([...perWin.values()].some(n => n > L.MAX_LEAVES_PER_GUILD_PER_WINDOW)) bad('dormant: more than the cap left in one window');
  if (out.some(l => l.id === fan.id)) bad('a real player left');
  if (out.length !== nine.length) bad(`dormant over ${WINDOWS} windows: ${out.length} of 9 NPCs left`);
  const order = out.map(l => l.id).join(), want = nine.slice().sort((a, b) => (b.ovr - a.ovr) || (a.name < b.name ? -1 : 1)).map(m => m.id).join();
  if (order !== want) bad(`dormant: leave order ${order}, want strongest first, ties by name ${want}`);
  if (out[0] && out[0].window < L.LEAVE_AFTER_WINDOWS - 1) bad('dormant: left before LEAVE_AFTER_WINDOWS short windows');
  if (out.some(l => l.night !== (l.window + 1) * W)) bad('a leaver must leave at the next window start');
  for (const l of out) {
    if (L.canRejoin(out, l.id, l.night) || L.canRejoin(out, l.id, l.night + L.REJOIN_COOLDOWN_WINDOWS * W - 1)) bad(`${l.id} can rejoin inside the cooldown`);
    if (!L.canRejoin(out, l.id, l.night + L.REJOIN_COOLDOWN_WINDOWS * W)) bad(`${l.id} cannot rejoin after the cooldown`);
  }
  /* 休賽 counts the same as dormant */
  const rest = L.leaversOf({ members: nine, marks: marks.ga.map(m => (m === 'off' ? 'off' : 'rest')) });
  if (JSON.stringify(rest) !== JSON.stringify(out.filter(l => l.id !== fan.id))) bad('休賽 nights do not count like dormant nights');
  /* same history, any member order = same bytes */
  const again = L.leaversOf({ members: [fan, ...nine].reverse(), marks: dormant.slice() });
  if (JSON.stringify(again) !== JSON.stringify(out)) bad('same history gave different bytes'); }

/* at exactly the demand nobody leaves; one game fewer per window and he does */
for (const [min, share] of L.DEMAND_SHARE_BY_OVR) {
  const need = Math.ceil(share * W), m = { id: 'x', name: 'X', npc: true, joined: 0, ovr: min };
  const at = Array.from({ length: WINDOWS * W }, (_, n) => (n % W < need ? 'play' : 'rest'));
  if (L.leaversOf({ members: [m], marks: at }).length) bad(`ovr ${min}: left while playing ${need}/${W} (demand ${share})`);
  const under = Array.from({ length: WINDOWS * W }, (_, n) => (n % W < need - 1 ? 'play' : 'rest'));
  if (L.leaversOf({ members: [m], marks: under }).length !== 1) bad(`ovr ${min}: stayed while playing ${need - 1}/${W}`);
}
if (L.demandOf(-5) !== L.DEMAND_SHARE_BY_OVR.at(-1)[1]) bad('weak players get the floor demand');

/* windows with nothing offered are not judged and do not break a run; a late joiner is judged from his join night */
{ const m = { id: 'y', name: 'Y', npc: true, joined: 0, ovr: 90 };
  const gap = [...Array(W).fill('rest'), ...Array(W).fill('off'), ...Array(W).fill('rest')];
  const out = L.leaversOf({ members: [m], marks: gap });
  if (out.length !== 1 || out[0].window !== 2) bad(`an off window broke or counted the run: ${JSON.stringify(out)}`);
  if (L.leaversOf({ members: [{ ...m, joined: 3 * W }], marks: gap }).length) bad('judged before he joined');
  const ovrAt = (x, night) => (night < W ? 90 : 10);   /* ovr is read at each window start */
  const three = Array.from({ length: 2 * W }, (_, n) => (n % W < 3 ? 'play' : 'rest'));
  if (L.leaversOf({ members: [m], marks: three, ovrAt }).length || L.leaversOf({ members: [m], marks: three }).length !== 1) bad('ovrAt not read per window'); }

/* destinations: lowest-id 系統工會 seat that is short, then the 自由市場 */
{ const d = L.destinations([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ id: 'sys-t2', open: 1 }, { id: 'sys-t1', open: 1 }, { id: 'sys-t0', open: 0 }]);
  if (d.map(x => x.to).join() !== 'sys-t1,sys-t2,free') bad(`destinations ${d.map(x => x.to)}`); }

if (problems.length) { console.error('npc_leave.check: ' + problems.length + ' problem(s)\n  ' + problems.join('\n  ')); process.exit(1); }
console.log('npc_leave.check: ok');
