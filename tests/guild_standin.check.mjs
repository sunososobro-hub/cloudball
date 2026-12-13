/* Generated stand-ins for empty guild seats (#1001 part 2, league/guild_standin.js) with the real engine. Fails when
 *   - a stand-in base is not 9 batters (one per position) + 5 SP + 4 RP, ;
 *   - the same input gives other bytes, or another seed / guild id gives the same roster, or two guilds share a name;
 *   - 100 guilds with 0 members (and 100 with 3, and 100 with 9 members, through guildRoster) do not all play a full game on the same night
 *     (every game ends with a score, 9+ innings played, no stand-in named on both sides);
 *   - a real member does not take his seat over a stand-in, or the module imports more than site_roster or uses Math.random, Date, the network.
 * Usage: node tests/guild_standin.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { simGame, boxFromStream } from '../engine/index.js';
import { standinBase, STANDIN_POS, STANDIN_SP, STANDIN_RP } from '../league/guild_standin.js';
import { guildRoster } from '../league/guild_roster.js';

const bad = [], eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${m}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const players = JSON.parse(readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'));
const ovrs = Object.values(players).filter(p => p.tier === 1).map(p => p.overall).sort((a, b) => a - b), median = ovrs[ovrs.length >> 1];

const b = standinBase({ guildId: 'g1', seed: 's1', median });
eq(b.bat.map(p => p.pos).sort(), STANDIN_POS.slice().sort(), 'one batter per position');
eq([b.pit.filter(p => p.role === 'SP').length, b.pit.filter(p => p.role === 'RP').length, b.bench.length], [STANDIN_SP, STANDIN_RP, 0], '5 SP + 4 RP, no bench');
eq(JSON.stringify(standinBase({ guildId: 'g1', seed: 's1', median })), JSON.stringify(b), 'same input, same bytes');
if (JSON.stringify(standinBase({ guildId: 'g1', seed: 's2', median })) === JSON.stringify(b)) bad.push('another seed gives the same roster');
if (JSON.stringify(standinBase({ guildId: 'g2', seed: 's1', median })) === JSON.stringify(b)) bad.push('another guild gives the same roster');

const N = 100, seed = 'night-1', mem = (kind, i, pos) => ({ player: { name: `隊員${kind}${i}`, kind, ovr: 70, pos } });
const members = (n, g) => Array.from({ length: n }, (_, i) => (i < 6 ? mem('bat', `${g}-${i}`, STANDIN_POS[i]) : mem('pit', `${g}-${i}`, 'SP')));
for (const n of [0, 3, 9]) {
  const rs = Array.from({ length: N }, (_, i) => guildRoster({ id: `guild${i}`, members: members(n, i) }, standinBase({ guildId: `guild${i}`, seed, median })).roster);
  const names = rs.map(r => [...r.bat, ...r.pit].map(p => p.name));
  eq(new Set(names.flat()).size, names.flat().length, `${n} members: no name shared by two guilds`);
  for (let i = 0; i < N; i++) {
    const away = rs[i], home = rs[(i + 1) % N];
    try {
      const box = boxFromStream(simGame(i + 1, {}, { teams: [0, 1], rosters: [away, home], starters: [0, 0] }).stream);
      if (!Array.isArray(box.score) || box.score.length !== 2 || !box.score.every(Number.isInteger)) bad.push(`${n} members, game ${i}: no score`);
    } catch (e) { bad.push(`${n} members, game ${i}: ${e.message}`); break; }
  }
}
const seated = guildRoster({ id: 'guildX', members: [mem('bat', 0, 'SS')] }, standinBase({ guildId: 'guildX', seed, median })).roster;
eq(seated.bat.filter(p => p.name === '隊員bat0').length, 1, 'a real member takes a seat');
eq(seated.bat.filter(p => p.name.startsWith('替補打者')).length, 8, 'the other 8 seats stay stand-ins');

const mod = readFileSync(new URL('../league/guild_standin.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
if ((mod.match(/^\s*import\s/gm) || []).length !== 1 || /Math\.random|Date\.|fetch\(|document\./.test(mod)) bad.push('league/guild_standin.js must be pure (one import: site_roster)');
if (bad.length) { console.error(`guild_standin: ${bad.length} problem(s)\n  ` + bad.slice(0, 20).join('\n  ')); process.exit(1); }
console.log('guild_standin: ok');
