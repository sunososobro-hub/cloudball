/* render/ads.js: the outfield wall ad boards (#1564 part 6, #1570). Pure data, no DOM, no three.js: game.js's drawAds paints what boardsFor returns.
 * Six boards per park: the league board, the home team, one rival and three sponsors. The rival and the sponsors are picked from a seeded
 * shuffle keyed by the park id, so each of the four parks keeps its own wall every visit. Sponsors are invented (no real brands, TRADEMARKS.md)
 * and the text is Chinese game content (rule 21). No Math.random, no Date (rule 11 spirit; render only). */
export const AD_BOARDS = 6, AD_SPONSORS = 3;
/* name, board colour, text colour */
export const SPONSORS = [
  ['巷口豆花', '#f4e3b8', '#4a2a10'], ['泡麵研究所', '#d9342b', '#fff6d8'], ['夜市保險', '#14507a', '#ffffff'],
  ['珍奶補給站', '#7a4a2a', '#ffeccf'], ['阿嬤電器行', '#2f6b3a', '#fff8e0'], ['便當工程師', '#f08a1c', '#2a1608'],
  ['通勤快線', '#222a36', '#7fd6ff'], ['早餐不打烊', '#f7d84a', '#3a1d0b'], ['鳳梨酥工坊', '#e7b52a', '#2b1a05'],
  ['滷味大學', '#5a1e2a', '#ffe0c0'], ['豆漿加蛋', '#eef0e6', '#27402b'], ['剉冰俱樂部', '#59b8d6', '#06222f']];
/* FNV-1a over the park id, then a small LCG: the same id always gives the same stream */
function seedOf(id) { let h = 2166136261; for (const ch of String(id)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
function shuffled(list, seed) { const a = list.slice(); let s = seed || 1; for (let i = a.length - 1; i > 0; i--) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; const j = (s >>> 8) % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/* parkId: the home team id; teams: [{name, css}] of the league; pad: the park's vinyl colour
 * -> [{text, bg, fg}] x AD_BOARDS in wall order: league, home, sponsor, rival, sponsor, sponsor. fg of a team board is dark on a light colour. */
export function boardsFor(parkId, teams, pad, darkLum = .5) {
  const team = T => { const c = parseInt(T.css.slice(1), 16), lum = (.2126 * (c >> 16) + .7152 * (c >> 8 & 255) + .0722 * (c & 255)) / 255; return { text: T.name, bg: T.css, fg: lum > darkLum ? '#06231f' : '#ffffff' }; };
  const seed = seedOf(parkId), home = teams.find(t => t.id === parkId) || teams[0], rivals = shuffled(teams.filter(t => t !== home), seed);
  const sp = shuffled(SPONSORS, seed ^ 0x9e3779b9).slice(0, AD_SPONSORS).map(([text, bg, fg]) => ({ text, bg, fg }));
  return [{ text: '雲端職棒', bg: pad, fg: '#f2c230' }, team(home), sp[0], team(rivals[0]), sp[1], sp[2]];
}
