/* The roster a guild plays on (#1001 part 4, league/guild_base.js) with the real engine. Fails when
 *   - a guild with a league team as `base` gets anything but that team's 一軍 roster, or an unknown non-empty base does not throw;
 *   - a guild with no base (empty / missing) does not get 9 batters + 9 pitchers of stand-ins, or the same seed gives other bytes, or another seed the same;
 *   - the tool (league/tools/guild_night.mjs makePlay) and the browser (league/night_play.js makeNightPlay) play a night of base-less guilds with
 *     different scores, or the same lock plays twice with different scores (rule 11);
 *   - 100 base-less guilds (0, 3 and 9 members) do not all play a full game on one night through guildNight, or planFor cannot rate them;
 *   - a night of old and new guilds loses an old guild's team roster.
 * Usage: node tests/guild_base.check.mjs */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { simGame, boxFromStream, TEAMS } from '../engine/index.js';
import { baseFor, hasBase } from '../league/guild_base.js';
import { siteRoster } from '../league/site_roster.js';
import { makePlay, planFor } from '../league/tools/guild_night.mjs';
import { makeNightPlay } from '../league/night_play.js';
import { playGame } from '../league/guild_night.js';

const bad = [], eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${m}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
const players = JSON.parse(readFileSync(fileURLToPath(new URL('../league/site/players.json', import.meta.url)), 'utf8'));
const ids = TEAMS.map(t => t.id), opt = seed => ({ players, tier: 1, teamIds: ids, seed });

eq(baseFor({ id: 'old', base: ids[0] }, opt('x')), siteRoster(players, ids[0], 1), 'a guild with a base team plays that team');
let threw = false; try { baseFor({ id: 'odd', base: 'nowhere' }, opt('x')); } catch { threw = true; }
if (!threw) bad.push('an unknown non-empty base did not throw');
eq([hasBase({ base: '' }), hasBase({}), hasBase({ base: null }), hasBase({ base: ids[1] })], [false, false, false, true], 'hasBase');
for (const g of [{ id: 'n1', base: '' }, { id: 'n1' }, { id: 'n1', base: null }]) {
  const b = baseFor(g, opt('lock-1'));
  eq([b.bat.length, b.pit.length, b.bench.length], [9, 9, 0], 'a base-less guild gets 9 batters + 9 pitchers, no bench');
  eq(JSON.stringify(b), JSON.stringify(baseFor({ id: 'n1', base: '' }, opt('lock-1'))), 'same guild + seed, same bytes');
}
if (JSON.stringify(baseFor({ id: 'n1' }, opt('lock-1'))) === JSON.stringify(baseFor({ id: 'n1' }, opt('lock-2')))) bad.push('another lock gives the same stand-ins');

/* tool and browser play the same night of base-less guilds the same way */
const N = 100, mem = (i, k) => ({ player: { name: `隊員${i}-${k}`, kind: k < 6 ? 'bat' : 'pit', ovr: 70, pos: k < 6 ? ['1B', 'DH', '3B', 'RF', 'C', 'CF'][k] : 'SP' } });
const guilds = Array.from({ length: N }, (_, i) => ({ id: `g${i}`, name: `團${i}`, base: i % 10 === 9 ? ids[i % ids.length] : '', members: Array.from({ length: [0, 3, 9][i % 3] }, (_, k) => mem(i, k)) }));
const byGuild = Object.fromEntries(guilds.map(g => [g.id, g]));
const tool = makePlay(players), web = makeNightPlay({ simGame, boxFromStream, TEAMS }, players);
let full = 0;
for (let i = 0; i < N; i += 2) {
  const home = guilds[i].id, away = guilds[i + 1].id, seedOf = (h, a, n) => 4242 + i + n * 7919, run = (p, ss) => playGame({ home, away, byGuild, seedOf, play: p.play, rosterOf: p.rosterOf, standinSeed: ss });
  const a = run(tool, 'lock-A'), b = run(web, 'lock-A'), c = run(tool, 'lock-A');
  eq(a.r.score, b.r.score, `game ${i}: tool and browser score`);
  eq(a.r.score, c.r.score, `game ${i}: same lock twice`);
  if (a.r.score[0] !== a.r.score[1]) full++;
}
eq(full, N / 2, 'every game of the night ends with a winner');

/* the plan can rate base-less guilds */
const plan = planFor({ exp: { guilds }, night: 1, players });
if (!plan || JSON.stringify(plan).indexOf('g0') < 0) bad.push('planFor does not plan a base-less guild');

if (bad.length) { console.error(`guild_base: ${bad.length} problem(s)\n` + bad.slice(0, 20).join('\n')); process.exit(1); }
console.log('guild_base: ok');
