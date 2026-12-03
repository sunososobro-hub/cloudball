/* Season-end growth of the published roster (#1295 part 5, league/tools/site.mjs rollSeason). Fails when a roll is not deterministic, leaves
 * teams.json and players.json out of step, does not age everyone who stays, or leaves the NPCs frozen. Usage: node tests/site_roll.check.mjs */
import { readFileSync } from 'node:fs';
import { rollSeason, validateSite } from '../league/tools/site.mjs';

const read = f => JSON.parse(readFileSync(new URL(`../league/site/${f}`, import.meta.url), 'utf8'));
const site = { teams: read('teams.json'), players: read('players.json'), games: [] };
const problems = [], bad = m => problems.push(m);
const a = rollSeason(site, 2), b = rollSeason(site, 2), c = rollSeason(site, 3);
if (JSON.stringify(a) !== JSON.stringify(b)) bad('rollSeason is not deterministic');
if (JSON.stringify(a.players) === JSON.stringify(c.players)) bad('another seed gave the same league');
for (const m of validateSite({ ...a, games: [] }).filter(x => !/game|record/.test(x))) bad(`rolled site: ${m}`);
if (JSON.stringify(site.players) !== JSON.stringify(read('players.json'))) bad('rollSeason changed its input');
let stayed = 0, aged = 0, grew = 0, young = 0;
for (const [id, p] of Object.entries(site.players)) {
  const q = a.players[id]; if (!q) continue;
  stayed++; if (q.age === p.age + 1) aged++;
  if (p.age <= 24 && p.overall < p.abilities.pot - 2) { young++; if (q.overall > p.overall) grew++; }
}
if (!stayed || aged !== stayed) bad(`${aged} of ${stayed} players who stayed aged one year`);
if (young && grew / young < 0.8) bad(`only ${grew} of ${young} players aged 24 or less and below their potential grew`);
const first = Object.values(a.players).filter(p => p.tier === 1).length;
if (first !== a.teams.teams.reduce((n, t) => n + t.roster.length, 0)) bad('teams.json 一軍 rosters do not match players.json');
if (problems.length) { console.error('site_roll.check FAILED:\n  ' + problems.join('\n  ')); process.exit(1); }
console.log(`site_roll.check ok (${stayed} stayed, ${grew}/${young} young below potential grew, ${first} 一軍)`);
