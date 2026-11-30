/* The nightly 公會賽 runner's two helpers (#1060), called by scripts/guild_nightly.sh; the games themselves are league/tools/guild_night.mjs.
 *
 *   node league/tools/guild_nightly.mjs fetch --base <site url> --out <file>   every page of GET /api/guilds/export into <file> (free, our own site; rule 17)
 *   node league/tools/guild_nightly.mjs when [--now <unix sec>] [--dir <site dir>]
 *       prints shell lines for `eval`: DATE SEASON NIGHT ROUND KICKOFF (league/guild_nightly.js kickoffOf + nextNight on <dir>/guilds/standings.json),
 *       or DATE and SKIP=1 when the standings already hold that night (a second run the same day does nothing). */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kickoffOf, nextNight, fetchExport } from '../guild_nightly.js';

const SITE_DIR = fileURLToPath(new URL('../site/', import.meta.url));

export function whenLines(nowSec, dir = SITE_DIR) {
  const f = path.join(dir, 'guilds/standings.json');
  let st = null;
  if (existsSync(f)) { try { st = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { st = null; } }
  const k = kickoffOf(nowSec), n = nextNight(st, k.date);
  if (!n) return [`DATE=${k.date}`, 'SKIP=1'];
  return [`DATE=${k.date}`, `SEASON=${n.season}`, `NIGHT=${n.night}`, `ROUND=${k.round}`, `KICKOFF=${k.kickoff}`];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...a] = process.argv.slice(2), arg = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  if (cmd === 'fetch' && arg('--base') && arg('--out')) {
    const pages = await fetchExport(arg('--base'), globalThis.fetch);
    writeFileSync(arg('--out'), JSON.stringify(pages));
    console.error(`export: ${pages.length} page(s), ${pages.reduce((n, p) => n + p.guilds.length, 0)} guild(s)`);
  } else if (cmd === 'when') {
    const now = arg('--now') === undefined ? Date.now() / 1000 : Number(arg('--now'));
    console.log(whenLines(now, arg('--dir') ? path.resolve(arg('--dir')) : SITE_DIR).join('\n'));
  } else {
    console.error('usage: node league/tools/guild_nightly.mjs fetch --base <url> --out <file> | when [--now sec] [--dir dir]');
    process.exit(2);
  }
}
