/* One guild night game as a play.html replay (#1636 part 1). Pure: no DOM, clock, randomness or engine import (rules 10, 11); the engine, the file
 * loader and the beacon fetch are injected. Display only, never official (rule 24).
 *
 *   nightGameParam(date, k) / nightGameUrl(date, k)   `play.html?ng=<YYYY-MM-DD>-<k>`: game k (0-based, the night page's row order) of that night
 *   parseNightGame(s)                                 { date, k } | null
 *   nightGameOpening(s, { engine, load, fetch, nowSec })   async: what play.html needs for `?ng=`:
 *       { status: 'ok', opening: { seed, game, night: s }, rec: { seed, teams, opts: { rosters, starters, agents? } }, row, names: [away, home] guild names (#1636 part 3) }
 *       { status: 'unknown' | 'delayed' | 'unavailable' | 'mismatch', opening: null, reason }
 *     engine = { simGame, boxFromStream, TEAMS }; load(path) -> text | null; fetch = the beacon relays' fetch.
 *     The night is replayed exactly as night.html does (league/night_replay.js + night_play.js), then game k is simulated once more from its own
 *     record; its score must equal the night page's score, else 'mismatch'. */
import { replayFromLock } from './night_replay.js';
import { makeNightPlay } from './night_play.js';
import { GUILD_DIR, sideName } from './guild_night.js';
import { nightView } from './night_view.js';

export const NG_RE = /^(\d{4}-\d{2}-\d{2})-(\d{1,3})$/;
export const nightGameParam = (date, k) => `${date}-${k}`;
export const nightGameUrl = (date, k) => `play.html?ng=${nightGameParam(date, k)}`;

export function parseNightGame(s) {
  const m = typeof s === 'string' ? NG_RE.exec(s) : null;
  return m ? { date: m[1], k: Number(m[2]) } : null;
}

const fail = (status, reason) => ({ status, opening: null, rec: null, reason });

export async function nightGameOpening(s, { engine, load, fetch, nowSec }) {
  const p = parseNightGame(s);
  if (!p) return fail('unknown', `not a guild night game: ${s}`);
  const get = async path => { try { return await load(path); } catch (e) { return null; } };
  const [lockText, playersText, nightText] = await Promise.all([get(`${GUILD_DIR}/lock-${p.date}.json`), get('league/site/players.json'), get(`${GUILD_DIR}/night-${p.date}.json`)]);
  if (!lockText) return fail('unknown', `no lock for ${p.date}`);
  if (!playersText) return fail('unavailable', 'players.json did not load');
  let lock, night;
  try { lock = JSON.parse(lockText); } catch (e) { return fail('unknown', 'the lock is not JSON'); }
  try { night = nightText ? JSON.parse(nightText) : undefined; } catch (e) { night = undefined; }
  const { play, rosterOf } = makeNightPlay(engine, JSON.parse(playersText));
  const pairs = night || Array.isArray(lock.pairs) ? undefined : [];   /* same rule as ui/night.js */
  let res;
  try { res = await replayFromLock({ lockText, night, pairs, fetch, nowSec, play, rosterOf }); }
  catch (e) { return fail('unavailable', (e && e.message) || String(e)); }
  if (res.state === 'delayed') return fail('delayed', res.reason || 'no beacon');
  const g = res.games[p.k];
  if (!g) return fail('unknown', `night ${p.date} has no game ${p.k}`);
  const rec = g.r && g.r.rec;
  if (!rec) return fail('unavailable', 'the play gave no record');
  let game;
  try { game = engine.simGame(rec.seed, {}, rec.opts); } catch (e) { return fail('unavailable', (e && e.message) || String(e)); }
  const score = engine.boxFromStream(game.stream).score;
  if (JSON.stringify(score) !== JSON.stringify(g.score)) return fail('mismatch', `score ${score.join('-')} != night ${g.score.join('-')}`);
  const row = nightView(res, lock).rows[p.k];
  const gname = Object.fromEntries((lock.guilds || []).map(x => [x.id, x.name || x.id]));
  const names = [sideName(gname, g.away), sideName(gname, g.home)];   /* rec.teams = [0, 1] = [away, home]: what the picture should call them */
  return { status: 'ok', opening: { seed: rec.seed, game, night: s }, rec, row, names, reason: res.state === 'mismatch' ? res.reason || '' : '' };
}
