/* The guild night page's logic (#979 part 3). Pure: no DOM, clock, randomness, network or engine (rules 10, 11); `load` and `replay` are injected.
 * Never official (rule 24): nothing here writes anything.
 *
 *   newestRoundLock(day, load)   async: the newest lock of the last LOCK_LOOKBACK nights that carries a kickoff `round` -> { path, text, lock } | null;
 *                                `load(path)` -> text | null (the caller's fetch). The page needs the BYTES (the seed hashes them), not a re-serialised lock.
 *   nightView(res, lock)         what the page shows for a replayNight result: { state, label, note, rows }
 *       'delayed'   label 延播, note = why, no rows (nothing is guessed, nothing is played)
 *       'ok'        label '', rows = [{ text }] one line per game: "<away name> <away runs> : <home runs> <home name>" (+ "（延長重賽 n 次）");
 *                   a computer team side (`cpu:<team>`, #1308) shows its league name + 🖥 (guild_night.js sideName)
 *       'mismatch'  label '', note = reason, rows as 'ok' (the published night does not follow from this lock + beacon: show it, say so)
 *       'none'      no lock to replay: note only
 *   ownLine(box, name, pitching) #1636 part 3: the batting line of the viewer's own player in one game's box (boxFromStream); part 5: his pitching line from
 *                                `pitching` (player_stats.js pitchingFromStream of the same stream) when he faced a batter, after the batting line if he has
 *                                both; null when he neither batted nor pitched there (a bench seat, another name); display only, the counts are the engine's (rule 10) */
import { lockPaths } from './practice_lock.js';
import { sideName } from './guild_night.js';
import { inningsText } from './player_stats.js';

export const NONE_NOTE = '還沒有今晚的球團名單。';

export async function newestRoundLock(day, load) {
  for (const path of lockPaths(day)) {
    let text = null;
    try { text = await load(path); } catch (e) { text = null; }
    if (text == null) continue;
    try { const lock = JSON.parse(text); if (lock && Array.isArray(lock.guilds) && Number.isInteger(lock.round) && lock.round >= 1) return { path, text, lock }; } catch (e) { /* broken file: the night before */ }
  }
  return null;
}

export function nightView(res, lock) {
  if (!res || !lock) return { state: 'none', label: '', note: NONE_NOTE, rows: [] };
  const name = Object.fromEntries((lock.guilds || []).map(g => [g.id, g.name || g.id]));
  if (res.state === 'delayed') return { state: 'delayed', label: res.label || '延播', note: res.reason || '', rows: [] };
  const rows = (res.games || []).map(g => ({ text: `${sideName(name, g.away)} ${g.score[0]} : ${g.score[1]} ${sideName(name, g.home)}${g.replays ? `（延長重賽 ${g.replays} 次）` : ''}` }));
  return { state: res.state, label: '', note: res.state === 'mismatch' ? res.reason || '' : '', rows };
}

/* "<name> 4打數 2安打 1全壘打 3打點 1三振"; zero counts of the optional pieces are left out. Both sides are searched: a name plays on one side only (guild_night gameAgents).
 * A pitcher: "<name> 投6局 失2分 7三振 1保送" (innings as 6 / 6.1 / 6.2; 失0分 is said, a zero 三振 / 保送 is left out); bf > 0 = he faced a batter. */
export function ownLine(box, name, pitching) {
  if (typeof name !== 'string' || !name) return null;
  const part = (n, unit) => (n ? ` ${n}${unit}` : '');
  const s = box && Array.isArray(box.players) ? box.players.map(side => side && side[name]).find(x => x && x.pa > 0) : null;
  const p = Array.isArray(pitching) ? pitching.map(side => side && side[name]).find(x => Array.isArray(x) && x[0] > 0) : null;
  const bat = s ? `${s.ab}打數 ${s.h}安打${part(s.hr, '全壘打')}${part(s.rbi, '打點')}${part(s.bb, '保送')}${part(s.k, '三振')}` : '';
  const pit = p ? `投${inningsText(p[1])}局 失${p[4]}分${part(p[2], '三振')}${part(p[3], '保送')}` : '';
  return bat || pit ? `${name} ${[bat, pit].filter(Boolean).join('　')}` : null;
}
