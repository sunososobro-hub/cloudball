/* The words of the guild night page (night.html, #979 part 3). Pure: no DOM, network, clock or engine. Display only (rule 10), never official (rule 24).
 *   nightView({ none | wait | error | beacon | res, lock })  -> { text, rows: [line...], err? }
 *     none    no lock file in the last nights        wait    loading        error  a named failure (engine / players file / bad lock)
 *     beacon  a beaconLabel-style fetchBeacon result when the night file is not published yet: 延播 or "beacon is out, games not published"
 *     res     a night_replay result: delayed (延播) / ok (one row per game) / mismatch (reason, nothing shown as a result) */
import { DELAYED_LABEL } from './beacon.js';

const nameOf = (lock, id) => { const g = lock && Array.isArray(lock.guilds) ? lock.guilds.find(x => x.id === id) : null; return g && typeof g.name === 'string' ? g.name : id; };
export const gameRow = (lock, g) => `${nameOf(lock, g.away)} ${g.score[0]} : ${g.score[1]} ${nameOf(lock, g.home)}${g.replays ? `（延長重賽 ${g.replays} 次）` : ''}`;

export function nightView({ none, wait, error, beacon, res, lock } = {}) {
  if (none) return { text: '還沒有公會夜賽的名單。', rows: [] };
  if (wait) return { text: '讀取中…', rows: [] };
  if (error) return { text: `算不出來：${error}`, rows: [], err: true };
  if (beacon) return beacon.state === 'ok'
    ? { text: '開打的亂數已經出來了，比賽結果還沒公布。', rows: [] }
    : { text: `${DELAYED_LABEL}：開打的亂數還沒拿到，先不排比賽。`, rows: [] };
  if (!res) return { text: '還沒有公會夜賽的名單。', rows: [] };
  if (res.state === 'delayed') return { text: `${DELAYED_LABEL}：開打的亂數還沒拿到（${res.reason}），先不排比賽。`, rows: [] };
  if (res.state === 'mismatch') return { text: `公布的比賽和名單對不起來：${res.reason}。這一夜不顯示結果。`, rows: [], err: true };
  return { text: '這一夜的比賽（用公布的名單和開打亂數在這個瀏覽器裡算出來，和公布的一樣；只是顯示，不算正式戰績）：', rows: res.games.map(g => gameRow(lock, g)) };
}
