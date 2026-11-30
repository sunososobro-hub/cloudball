/* Guild record on the guild page (#800 part 8). Pure: no DOM, network, clock or randomness. Never official (rule 24).
 * Reads the published league/site/guilds/standings.json that league/guild_night.js writes (the engine's results, rule 10); this file only looks a guild up.
 *   STANDINGS_URL                 the published standings file
 *   guildRecord(standings, id)    { season, night, w, l, rf, ra, rank, of } of that guild, or null (no file, bad file, guild not in it)
 *   recordText(rec)               the line shown on the guild page (RECORD_NONE when rec is null) */
import { GUILD_DIR } from './guild_night.js';

export const STANDINGS_URL = `${GUILD_DIR}/standings.json`;
export const RECORD_NONE = '公會賽戰績：還沒有比賽紀錄。';
const whole = v => Number.isInteger(v) && v >= 0;

export function guildRecord(st, id) {
  if (!st || typeof st !== 'object' || !Array.isArray(st.rank) || !whole(st.season)) return null;
  const rows = st.rank.filter(r => r && typeof r === 'object' && typeof r.id === 'string' && ['w', 'l', 'rf', 'ra'].every(k => whole(r[k])));
  if (rows.length !== st.rank.length) return null;
  const i = rows.findIndex(r => r.id === id);
  if (i < 0) return null;
  const r = rows[i];
  return { season: st.season, night: whole(st.night) ? st.night : null, w: r.w, l: r.l, rf: r.rf, ra: r.ra, rank: i + 1, of: rows.length };
}

export const recordText = rec => (rec
  ? `公會賽戰績（試跑，第 ${rec.season} 季）：${rec.w} 勝 ${rec.l} 敗，得 ${rec.rf} 失 ${rec.ra}，第 ${rec.rank} 名（共 ${rec.of} 隊）。`
  : RECORD_NONE);

/* #1060: last night's game and the standings table on the guild page, from the published night-<date>.json and lock-<date>.json of the
 * standings' `date` (names come from the lock; the engine's scores, rule 10).
 *   nightUrl(date) / lockUrlOf(date)       the two files of that night
 *   lastNightText(night, lock, id)         one line: the guild's game ("<mine> 5 : 3 <theirs>，贏了"), or why it had none (輪空 / 休賽 ...); null = no night file
 *   standingsRows(st, lock, id, max)       the first `max` rows of `rank` plus the guild's own row when it is lower: [{ place, name, w, l, me }] */
export const STANDINGS_ROWS = 8;
export const nightUrl = date => `${GUILD_DIR}/night-${date}.json`;
export const lockUrlOf = date => `${GUILD_DIR}/lock-${date}.json`;
const MARK_TEXT = { bye: '這晚輪空', rest: '這晚休賽', dormant: '太久沒人上線，這晚休眠', off: '這晚沒排到比賽' };
const namesOf = lock => Object.fromEntries(((lock && Array.isArray(lock.guilds)) ? lock.guilds : []).filter(g => g && typeof g.id === 'string').map(g => [g.id, g.name || g.id]));

export function lastNightText(night, lock, id) {
  if (!night || typeof night !== 'object' || !Array.isArray(night.games) || typeof night.date !== 'string') return null;
  const name = namesOf(lock), head = `上一場公會賽（${night.date}）：`;
  const g = night.games.find(x => x && (x.home === id || x.away === id) && Array.isArray(x.score) && x.score.length === 2);
  if (!g) return `${head}${MARK_TEXT[night.marks && night.marks[id]] || MARK_TEXT.off}。`;
  const home = g.home === id, mine = g.score[home ? 1 : 0], theirs = g.score[home ? 0 : 1], opp = home ? g.away : g.home;
  return `${head}${name[id] || id} ${mine} : ${theirs} ${name[opp] || opp}，${mine > theirs ? '贏了' : '輸了'}${g.replays ? `（延長重賽 ${g.replays} 次）` : ''}。`;
}

export function standingsRows(st, lock, id, max = STANDINGS_ROWS) {
  if (!st || !Array.isArray(st.rank)) return [];
  const name = namesOf(lock), rows = st.rank.map((r, i) => ({ place: i + 1, name: name[r.id] || r.id, w: whole(r.w) ? r.w : 0, l: whole(r.l) ? r.l : 0, me: r.id === id }));
  const top = rows.slice(0, max), mine = rows.find(r => r.me);
  return mine && mine.place > max ? [...top, mine] : top;
}
