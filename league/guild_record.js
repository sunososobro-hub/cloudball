/* Guild record on the guild page (#800 part 8). Pure: no DOM, network, clock or randomness. Never official (rule 24).
 * Reads the published league/site/guilds/standings.json that league/guild_night.js writes (the engine's results, rule 10); this file only looks a guild up.
 *   STANDINGS_URL                 the published standings file
 *   guildRecord(standings, id)    { season, night, w, l, rf, ra, rank, of } of that guild, or null (no file, bad file, guild not in it)
 *   recordText(rec)               the line shown on the guild page (RECORD_NONE when rec is null) */
import { GUILD_DIR, sideName } from './guild_night.js';

export const STANDINGS_URL = `${GUILD_DIR}/standings.json`;
export const RECORD_NONE = '球團賽：還沒出賽。';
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
  ? `球團賽戰績（熱身賽季）：${rec.w} 勝 ${rec.l} 敗，得 ${rec.rf} 失 ${rec.ra}，第 ${rec.rank} 名（共 ${rec.of} 隊）。`
  : RECORD_NONE);

/* #1377 B3: one icon line, every member sees it: the guild plays the nightly 公會戰 by default (#1308), only the 領隊's 休賽 switch (view `rest`) sits a night out */
export const ENTERED_LINE = '⚾ 公會戰：出賽', REST_STATUS_LINE = '💤 公會戰：休賽';
export const entryText = g => (g && g.rest ? REST_STATUS_LINE : ENTERED_LINE);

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
  const name = namesOf(lock), head = `上一場球團賽（${night.date}）：`;
  const g = night.games.find(x => x && (x.home === id || x.away === id) && Array.isArray(x.score) && x.score.length === 2);
  if (!g) return `${head}${MARK_TEXT[night.marks && night.marks[id]] || MARK_TEXT.off}。`;
  const home = g.home === id, mine = g.score[home ? 1 : 0], theirs = g.score[home ? 0 : 1], opp = home ? g.away : g.home;
  return `${head}${name[id] || id} ${mine} : ${theirs} ${sideName(name, opp)}，${mine > theirs ? '贏了' : '輸了'}${g.replays ? `（延長重賽 ${g.replays} 次）` : ''}。`;
}

/* #1636 part 2: which game of that night was the guild's, as the night page's row index k (`play.html?ng=<date>-<k>`, league/night_game.js).
 * The night page plays the lock's `pairs` when it has them, else the night file's games (league/night_replay.js), so k counts in that list.
 *   lastNightGameIndex(night, lock, id)    k, or -1 (no night file, no scored game for the guild, the guild not in the played list) */
export function lastNightGameIndex(night, lock, id) {
  if (!night || typeof night !== 'object' || !Array.isArray(night.games)) return -1;
  if (!night.games.some(x => x && (x.home === id || x.away === id) && Array.isArray(x.score) && x.score.length === 2)) return -1;
  const list = lock && Array.isArray(lock.pairs) ? lock.pairs : night.games;
  return list.findIndex(x => x && (x.home === id || x.away === id));
}

export function standingsRows(st, lock, id, max = STANDINGS_ROWS) {
  if (!st || !Array.isArray(st.rank)) return [];
  const name = namesOf(lock), rows = st.rank.map((r, i) => ({ place: i + 1, name: name[r.id] || r.id, w: whole(r.w) ? r.w : 0, l: whole(r.l) ? r.l : 0, me: r.id === id }));
  const top = rows.slice(0, max), mine = rows.find(r => r.me);
  return mine && mine.place > max ? [...top, mine] : top;
}

/* #1310 part 8: the season's end on the guild page. On the season's last night standings.json carries `champion` (league/guild_night.js);
 * from the next night on standings.json is the new season and the closed one lives in seasons/<season - 1>.json (names from the lock of its
 * `closed` date). Only the engine's results are read (rule 10); nothing here is official (rule 24).
 *   seasonUrl(n)                                  the closed season file of season n
 *   closedSeasonOf(st)                            the season whose file the page fetches (st.season - 1), or null (first season, last night, bad file)
 *   seasonEndText(st, lock, closed, closedLock, id)  one line or null:
 *     last night   (st.champion)                        `🏆 第 N 季打完，冠軍：<name>。明晚第 N+1 季開打，戰績從 0 勝 0 敗重算。`
 *     next season  (closed = seasons/<N-1>.json)        `🏆 上一季（第 N-1 季）冠軍：<name>。現在是第 N 季第 K 晚。`
 *     `（就是我們！）` after the name when the champion is this guild. */
export const seasonUrl = n => `${GUILD_DIR}/seasons/${n}.json`;
const champName = (lock, cid, id) => `${sideName(namesOf(lock), cid)}${cid === id ? '（就是我們！）' : ''}`;

export function closedSeasonOf(st) {
  if (!st || typeof st !== 'object' || !whole(st.season) || st.season < 2 || typeof st.champion === 'string') return null;
  return st.season - 1;
}

export function seasonEndText(st, lock, closed, closedLock, id) {
  if (!st || typeof st !== 'object' || !whole(st.season)) return null;
  if (typeof st.champion === 'string' && st.champion)
    return `🏆 第 ${st.season} 季打完，冠軍：${champName(lock, st.champion, id)}。明晚第 ${st.season + 1} 季開打，戰績從 0 勝 0 敗重算。`;
  const n = closedSeasonOf(st);
  if (n === null || !closed || typeof closed !== 'object' || closed.season !== n || typeof closed.champion !== 'string' || !closed.champion) return null;
  return `🏆 上一季（第 ${n} 季）冠軍：${champName(closedLock, closed.champion, id)}。現在是第 ${st.season} 季${whole(st.night) ? `第 ${st.night + 1} 晚` : ''}。`;
}
