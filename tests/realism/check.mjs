/* Baseball realism checker (plain Node): simulates GAMES headless games (default 40), turns each in-play event into a `play`,
 * runs every rule of tests/realism/rules.mjs on it and fails on any violation. Usage: node tests/realism/check.mjs  (GAMES=n SEED=n) */
import { simGame, fielderStart, FIELDER_KEYS } from '../../engine/index.js';
import { RULES } from './rules.mjs';
const GAMES = Number(process.env.GAMES || 40), SEED = Number(process.env.SEED || 7000);
const OF = ['LF', 'CF', 'RF'], INF = ['1B', '2B', '3B', 'SS', 'P', 'C'];
const bad = new Map(); let plays = 0;
for (let n = 0; n < GAMES; n++) {
  const seed = SEED + n, g = simGame(seed, {});
  g.ev.forEach((e, i) => {
    if (e.k !== 'P' || e.r !== 'inplay' || !e.plan) return; plays++;
    const bases = e.s0.b, outs = e.s0.outs, fielders = Object.fromEntries(FIELDER_KEYS.map(k => [k, fielderStart(k, bases, outs)]));
    const pl = { seed, i, p: e.play, plan: e.plan, actions: e.plan.actions, fielders, bases, outs, OF, INF, outsMade: (e.outs || []).length };
    for (const [name, rule] of RULES) { const m = rule(pl); if (m) { const r = bad.get(name) || { n: 0, ex: [] }; r.n++; if (r.ex.length < 3) r.ex.push(`seed ${seed} ev ${i}: ${m}`); bad.set(name, r); } }
  });
}
console.log(`realism: ${GAMES} games, ${plays} balls in play, ${RULES.length} rules`);
for (const [name] of RULES) { const r = bad.get(name); console.log(r ? `FAIL ${name} x${r.n}\n   ${r.ex.join('\n   ')}` : `ok   ${name}`); }
if (bad.size) { console.log(`${bad.size} realism rule(s) broken`); process.exit(1); }
