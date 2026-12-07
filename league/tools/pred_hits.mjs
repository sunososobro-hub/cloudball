/* The nightly 預測 recompute (#1208 part 5, T6a): replay every locked pick of one UTC+8 day and write league/site/preds/hits-<date>.json.
 * No model call, no paid API (rule 17): the export file the nightly job already fetched, the engine, 2-3 free drand relays.
 * Never written to cloudball-league (rule 24); display only until #1232 folds the shard (rule 10).
 *
 *   node league/tools/pred_hits.mjs --export <file> --date <YYYY-MM-DD UTC+8> --commit <engine commit> [--dir <site dir>] [--sims N] [--write]
 *     --commit = the commit of the engine/ this checkout runs (scripts/guild_nightly.sh: the last commit that touched engine/); a lock made
 *     with another engine commit is void, never replayed on a different engine (rule 11).
 *     Without --write the shard goes to stdout.
 *
 *   hitsOf({ pages, date, commit, engine, beaconOf, lockFiles, players, teamIds, sims? })   the shard (exported for tests/pred_hits_tool.check.mjs)
 *     pages = the export pages, beaconOf(round) -> 64-hex randomness or null (async), lockFiles = { '<date>': lock json } of league/site/guilds,
 *     players = league/site/players.json. Per lock, as the browser box built it (ui/guild.js friendlyBox):
 *       exportView(the lock's guild in the export) + oppPick(pick.game.opp) + versusOpponents(the lock file in force at lockedAt)
 *       + tierMedian(players, 一軍) -> friendlyLink(seed 0) -> matchupOf -> replayLock (void when any step fails).
 *     Lock file in force at lockedAt = lock-<d> of the newest night d whose kickoff (20:00 Taipei) is at or before lockedAt. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { locksOf, replayLock, hitsShard } from '../pred_hits.js';
import { exportView, oppPick, friendlyLink } from '../friendly_link.js';
import { FREE_GUILD_PREFIX, isFreeGuildId } from '../friendly_free.js';
import { versusOpponents } from '../guild_versus.js';
import { tierMedian } from '../guild_base.js';
import { FIRST_TIER } from '../callup.js';
import { KICKOFF_UTC_HOUR, TAIPEI_OFFSET_SEC } from '../guild_nightly.js';
import { utc8Day } from '../effort.js';
import { matchupOf } from '../../ui/friendly_pick.js';
import { ROSTERS } from '../players.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOCK_RE = /^lock-(\d{4}-\d{2}-\d{2})\.json$/;
const LINK_SEED = 0;   /* ui/guild.js predictBox: the matchup comes from linkFor(0); the game seed is predSeed, not the link's */
export const PREDS_DIR = 'league/site/preds';

const day0Ms = date => Date.parse(`${date}T00:00:00Z`) - TAIPEI_OFFSET_SEC * 1000;   /* 00:00 Taipei of date, UTC ms */
export const kickoffMs = date => day0Ms(date) + (KICKOFF_UTC_HOUR * 3600 + TAIPEI_OFFSET_SEC) * 1000;

export function lockInForce(lockFiles, lockedAt) {
  let best = null;
  for (const d of Object.keys(lockFiles || {})) if (DATE_RE.test(d) && kickoffMs(d) <= lockedAt && (!best || d > best)) best = d;
  return best ? lockFiles[best] : null;
}

const guildsOf = pages => {
  const m = new Map();
  /* #1307 part 3a: page-level `free` = one-member entries of guildless players (league/friendly_free.js freeExport), keyed 'free-<pid>' */
  for (const pg of Array.isArray(pages) ? pages : [pages]) for (const e of [...((pg && pg.guilds) || []), ...((pg && pg.free) || [])]) {
    if (e && typeof e.id === 'string' && !m.has(e.id) && (!e.id.startsWith(FREE_GUILD_PREFIX) || isFreeGuildId(e.id))) m.set(e.id, e);
  }
  return m;
};

export async function hitsOf({ pages, date, commit, engine, beaconOf, lockFiles, players, teamIds, sims }) {
  if (!DATE_RE.test(String(date))) throw new Error('hitsOf: date must be YYYY-MM-DD');
  const guilds = guildsOf(pages), median = players ? tierMedian(players, FIRST_TIER) : undefined, beacons = new Map(), entries = [];
  for (const lock of locksOf(pages, utc8Day(day0Ms(date)))) {
    const g = exportView(lock.guildId == null ? null : guilds.get(lock.guildId)), pick = oppPick(lock.pick && lock.pick.game && lock.pick.game.opp);
    let matchup = null;
    if (g && pick) {
      const opps = pick.kind === 'guild' ? versusOpponents(lockInForce(lockFiles, lock.lockedAt), g) : [];
      const r = friendlyLink({ g, pick, opps, median, seed: LINK_SEED, commit, teamIds });
      matchup = r && r.link ? matchupOf(r.link, ROSTERS) : null;
    }
    if (!beacons.has(lock.round)) beacons.set(lock.round, await beaconOf(lock.round));
    entries.push(replayLock(lock, { engine, commit, beacon: beacons.get(lock.round), matchup, ...(sims ? { sims } : {}) }));
  }
  return hitsShard(date, commit, entries);
}

export function readLockFiles(guildDir) {
  const out = {};
  if (!existsSync(guildDir)) return out;
  for (const f of readdirSync(guildDir)) {
    const m = LOCK_RE.exec(f);
    if (m) { try { out[m[1]] = JSON.parse(readFileSync(path.join(guildDir, f), 'utf8')); } catch (e) { /* a bad file = no lock that night */ } }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), arg = k => (a.includes(k) ? a[a.indexOf(k) + 1] : undefined);
  const date = arg('--date'), commit = arg('--commit'), exp = arg('--export');
  if (!exp || !DATE_RE.test(String(date)) || !/^[0-9a-f]{40}$/.test(String(commit))) {
    console.error('usage: node league/tools/pred_hits.mjs --export <file> --date YYYY-MM-DD --commit <40-hex> [--dir <site dir>] [--sims N] [--write]');
    process.exit(2);
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const site = arg('--dir') ? path.resolve(arg('--dir')) : path.join(root, 'league/site');
  const engine = await import('../../engine/index.js');
  const { TEAMS } = await import('../teams.js');
  const { fetchBeacon } = await import('../beacon.js');
  const playersFile = path.join(site, 'players.json');
  const shard = await hitsOf({
    pages: JSON.parse(readFileSync(exp, 'utf8')), date, commit, engine, lockFiles: readLockFiles(path.join(site, 'guilds')),
    players: existsSync(playersFile) ? JSON.parse(readFileSync(playersFile, 'utf8')) : null, teamIds: TEAMS.map(t => t.id),
    sims: arg('--sims') ? Number(arg('--sims')) : undefined,
    beaconOf: async round => { const r = await fetchBeacon({ round, fetch: globalThis.fetch, nowSec: Date.now() / 1000 }); return r.state === 'ok' ? r.beacon : null; },
  });
  const text = `${JSON.stringify(shard, null, 1)}\n`;
  if (a.includes('--write')) {
    const dir = path.join(site, 'preds');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, `hits-${date}.json`), text);
    console.error(`preds: hits-${date}.json, ${Object.keys(shard.players).length} player(s)`);
  } else process.stdout.write(text);
}
