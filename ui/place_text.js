/* Start place copy (#438, #1307 part 4a): one constant for the create step (ui/agent.js) and 我的球員 (ui/site/me.js). Pure, no DOM.
 * Owner direction 2026-12-03 (#1307): 自由市場 may stay a choice only if it says in one short line what it lacks; icons first (#1296).
 *   PLACE_TEXT          { place: [name, short line] }
 *   FREE_LACKS          what 自由市場 lacks next to 二軍: [icon, label] (二軍 nightly games, 成績單, the only path to 一軍)
 *   placeLabel(place)   the name only (chips and buttons, #1296); the line is the long form behind a tooltip / ⓘ
 *   lacksHtml(place)    the crossed-out icon line for 自由市場, '' for 二軍 (labels are constants, no user text) */
export const PLACE_TEXT = { second: ['二軍', '明天開始出賽，每場都有成績單。'], free: ['自由市場', '等球隊來挑。'] };
/* #1449 F10: what happens tomorrow, one plain line per place (the maker's 去向 step) */
export const PLACE_TOMORROW = { second: '二軍：明天起每晚出賽，有成績單，打得好可以升一軍。', free: '自由市場：明天不出賽、沒有成績單，等球隊來挑；想打球隨時可以改去二軍。' };
export const FREE_LACKS = [['🌙', '每晚比賽'], ['📋', '成績單'], ['⬆️', '升一軍']];
export const LACKS_LABEL = '沒有';
export const placeLabel = p => PLACE_TEXT[p][0];
export const lacksHtml = p => p !== 'free' ? ''
  : `<span class="place-lacks" aria-label="${LACKS_LABEL}${FREE_LACKS.map(x => x[1]).join('、')}">${FREE_LACKS.map(([i, t]) => `<s title="${t}">${i}${t}</s>`).join(' ')}</span>`;
