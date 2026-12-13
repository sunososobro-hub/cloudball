/* play.html entry 今晚 digits (#1450 part 12): date digits only when the poster's pairing really is tonight's; '' otherwise.
 * Usage: node tests/tonight.check.mjs */
import { tonightDigits } from '../ui/tonight.js';
import { readFileSync } from 'node:fs';

const problems = [], bad = m => problems.push(m);
const g = (home, away) => ({ home, away, starters: ['a', 'b'], score: [1, 0] });
const file = { trial: true, start: '2026-11-01', engine: { commit: 'abcdef0', version: '1' }, seasons: [{ n: 1 }],
  nights: [{ day: 0, season: 1, phase: 'season', games: [g('owls', 'pheasants')] }, { day: 1, season: 1, phase: 'season', games: [g('muntjacs', 'macaques')] }], champion: null };
const eq = (got, want, what) => { if (got !== want) bad(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
eq(tonightDigits(file, '2026-11-01', 'pheasants', 'owls'), '11/01', 'tonight pairing matches the poster');
eq(tonightDigits(file, '2026-11-02', 'macaques', 'muntjacs'), '11/02', 'next night');
eq(tonightDigits(file, '2026-11-01', 'macaques', 'muntjacs'), '', 'poster teams are not playing tonight');
eq(tonightDigits(file, '2026-11-01', 'owls', 'pheasants'), '', 'home and away swapped is another game');
eq(tonightDigits(file, '2026-11-03', 'pheasants', 'owls'), '', 'run is over');
eq(tonightDigits(null, '2026-11-01', 'pheasants', 'owls'), '', 'no file');
eq(tonightDigits(file, '', 'pheasants', 'owls'), '', 'no today');
const html = readFileSync(new URL('../play.html', import.meta.url), 'utf8');
if (!/id="tonight"[^>]*\bhidden\b/.test(html)) bad('play.html: #tonight must start hidden (first screen needs no data)');
if (!html.includes("./ui/tonight.js")) bad('play.html does not import ui/tonight.js');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('tonight.check ok');
