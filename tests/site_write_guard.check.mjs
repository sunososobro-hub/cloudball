/* #1310 part 4: league/tools/site.mjs --write must not undo a closed guild season. Fails when
 *   - closedSeasons does not list exactly the <N>.json files under <dir>/guilds/seasons/ (sorted, other names ignored, no folder = none);
 *   - writeGuard lets a write through over a closed season without `reset`, or refuses one with `reset` or with no closed season.
 * The `--write` CLI calls writeGuard(OUT_DIR, { reset: --reset }) before building any file.
 * Usage: node tests/site_write_guard.check.mjs */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { closedSeasons, writeGuard, CLOSED_DIR } from '../league/tools/site.mjs';

const problems = [], bad = m => problems.push(m);
const dir = mkdtempSync(path.join(tmpdir(), 'cb-site-guard-'));
try {
  if (closedSeasons(dir).length !== 0) bad('closedSeasons lists seasons for a dir without guilds/seasons');
  try { writeGuard(dir); } catch (e) { bad(`writeGuard refuses a dir with no closed season: ${e.message}`); }
  mkdirSync(path.join(dir, CLOSED_DIR), { recursive: true });
  for (const n of ['2.json', '1.json', '10.json', 'notes.txt', 'x.json']) writeFileSync(path.join(dir, CLOSED_DIR, n), '{}\n');
  const got = closedSeasons(dir);
  if (JSON.stringify(got) !== '[1,2,10]') bad(`closedSeasons = ${JSON.stringify(got)}, want [1,2,10]`);
  let refused = false;
  try { writeGuard(dir); } catch (e) { refused = /--reset/.test(e.message) && /1, 2, 10/.test(e.message); }
  if (!refused) bad('writeGuard lets --write through over closed seasons 1, 2, 10 (or its message names neither the seasons nor --reset)');
  try { if (JSON.stringify(writeGuard(dir, { reset: true })) !== '[1,2,10]') bad('writeGuard with reset does not return the closed seasons'); }
  catch (e) { bad(`writeGuard refuses with reset: ${e.message}`); }
} finally { rmSync(dir, { recursive: true, force: true }); }

if (problems.length) { console.error(`site write guard: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log('site write guard ok: closedSeasons lists guilds/seasons/<N>.json; --write over a closed season needs --reset');
