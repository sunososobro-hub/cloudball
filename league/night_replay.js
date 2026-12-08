/* Browser replay of a guild night from the public lock + the kickoff beacon (#979 part 2, comment A of #917). Pure: no clock, no DOM, no engine
 * import; `play` / `rosterOf` are injected (the engine's, rule 10: the engine decides every score, this file only redoes the seeds) and `fetch`
 * is injected for the beacon (league/beacon.js, no key, no paid API, rule 17). Never official (rule 24).
 *
 *   replayNight({ lockText, beacon, pairs?, night?, play, rosterOf })
 *       lockText = the bytes of league/site/guilds/lock-<date>.json (public before kickoff, carries `round`);
 *       beacon   = a beacon.fetchBeacon result ({ state, beacon }) or a 64-hex string;
 *       pairs    = [{ home, away }] to play; default = the lock's own `pairs` (guild_night.lockFile with a plan, #979 part 4), else the games of
 *                  `night` (the published night file, parsed), if given. With both the lock's pairs and `night`, the night file must list the same games.
 *     -> { state: 'delayed', label: 延播, reason, games: [] }   no beacon yet / relays down or disagree: nothing is guessed, nothing is played
 *        { state: 'ok', games }                               every game played from kickoffSeed(beacon, lockHash, commit, ...) (guild_night.playGame);
 *                                                             with `night` every seed, replay count and score equals the published one
 *        { state: 'mismatch', reason, games }                 the night file does not follow from this lock + beacon (round, lockHash, beacon,
 *                                                             or a game's seed / replays / score differ: games[i].ok === false)
 *        games[i] = { home, away, seed, replays, score, r, ok? }   r = the engine's full `play` result (score, players, pitchers) for the picture
 *   replayFromLock({ lockText, night?, pairs?, fetch, nowSec?, relays?, timeoutMs?, play, rosterOf })   async: fetchBeacon(lock.round) then replayNight
 *
 * Same lock bytes + same beacon + same engine = the same games, byte for byte (rule 11). */
import { playGame, withCpu } from './guild_night.js';
import { kickoffSeed, lockHash, isBeacon } from './kickoff_seed.js';
import { fetchBeacon, DELAYED_LABEL } from './beacon.js';

const delayed = reason => ({ state: 'delayed', label: DELAYED_LABEL, reason, games: [] });

function parseLock(lockText) {
  let lock;
  try { lock = JSON.parse(lockText); } catch (e) { throw new Error('replayNight: the lock is not JSON'); }
  if (!lock || !Array.isArray(lock.guilds)) throw new Error('replayNight: the lock has no guilds');
  if (!Number.isInteger(lock.round) || lock.round < 1) throw new Error('replayNight: the lock carries no kickoff round (an old public-seed night)');
  return lock;
}

const beaconOf = b => (typeof b === 'string' ? (isBeacon(b) ? b : null) : (b && b.state === 'ok' && isBeacon(b.beacon) ? b.beacon : null));

export function replayNight({ lockText, beacon, pairs, night, play, rosterOf }) {
  const lock = parseLock(lockText), hex = beaconOf(beacon);
  if (!hex) return delayed((beacon && beacon.reason) || 'no beacon');
  if (typeof play !== 'function' || typeof rosterOf !== 'function') throw new Error('replayNight: pass the engine play and rosterOf');
  const lh = lockHash(lockText);
  const list = pairs || (Array.isArray(lock.pairs) ? lock.pairs : null) || (night && Array.isArray(night.games) ? night.games : null);
  if (!list) throw new Error('replayNight: pass pairs or the night file');
  const byGuild = withCpu(Object.fromEntries(lock.guilds.map(g => [g.id, g])), list);   /* #1308: `cpu:<team>` sides are rebuilt from the pair */
  for (const { home, away } of list) if (!byGuild[home] || !byGuild[away]) throw new Error(`replayNight: ${away} v ${home} is not in the lock`);
  const seedOf = (home, away, n) => kickoffSeed({ beacon: hex, lockHash: lh, commit: lock.commit, home, away, replay: n });
  const games = list.map(({ home, away, vs }) => {
    const { seed, replays, r } = playGame({ home, away, byGuild, seedOf, play, rosterOf, standinSeed: lh });
    return { home, away, ...(vs === 'npc' ? { vs } : {}), seed, replays, score: r.score.slice(), r };
  });
  if (!night) return { state: 'ok', games };
  const same = list.length === night.games.length && list.every((g, i) => g.home === night.games[i].home && g.away === night.games[i].away && (g.vs || null) === (night.games[i].vs || null));
  const head = night.round !== lock.round ? 'round differs from the lock' : !same ? 'pairings differ from the night file' : night.lockHash !== lh ? 'lockHash differs from the lock bytes'
    : night.beacon !== hex ? 'beacon differs from the relays' : null;
  games.forEach((g, i) => { const p = night.games[i] || {}; g.ok = p.seed === g.seed && p.replays === g.replays && JSON.stringify(p.score) === JSON.stringify(g.score); });
  const off = games.filter(g => !g.ok).map(g => `${g.away} v ${g.home}`);
  if (head || off.length) return { state: 'mismatch', reason: head || `games differ: ${off.join(', ')}`, games };
  return { state: 'ok', games };
}

export async function replayFromLock({ lockText, night, pairs, fetch, nowSec, relays, timeoutMs, play, rosterOf }) {
  const lock = parseLock(lockText);
  const b = await fetchBeacon({ round: lock.round, fetch, nowSec, ...(relays ? { relays } : {}), ...(timeoutMs ? { timeoutMs } : {}) });
  return replayNight({ lockText, beacon: b, pairs, night, play, rosterOf });
}
