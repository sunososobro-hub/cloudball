/* 自由市場 block of guild.html (#1062 part 3). Pure: the `market` object of GET /api/guild in, plain rows out (no DOM, network or clock).
 * `market` = { days, after, wanted: [{id,name,base,system,seat}], recommend: [...] } (functions/lib/guild.js marketOf). Display only:
 * a join is always the player's own tap (POST /api/guild/join, the server judges the seat again). */
export const WANTED_TITLE = '想要你的球團', RECOMMEND_TITLE = '推薦球團', WANTED_NONE = '現在沒有球團缺你的位置，晚點再來看。';
export const WAIT_TEXT = days => `自由市場只是等候室，你已經等了 ${days} 天。`;
const rowOf = g => ({ id: g.id, name: g.name, seat: g.seat, text: `${g.name}・${g.seat}${g.system ? '（系統工會）' : ''}` });
const list = a => (Array.isArray(a) ? a.filter(g => g && typeof g.id === 'string' && typeof g.name === 'string' && typeof g.seat === 'string') : []);
export function marketView(m) {
  if (!m || typeof m !== 'object') return null;
  const days = Number.isFinite(m.days) ? Math.max(0, Math.floor(m.days)) : 0, after = Number.isFinite(m.after) ? m.after : Infinity;
  /* 推薦球團 is shown only when the server sent it AND the wait is long enough (never before `after` days) */
  const recommend = days >= after ? list(m.recommend).map(rowOf) : [];
  return { days, wait: WAIT_TEXT(days), wanted: list(m.wanted).map(rowOf), recommend };
}
