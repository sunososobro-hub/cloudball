/* #1392 part 2: the 創教練 door of the 「我的」 tab opens guild.html#coach. A 總教練 is not created: the 領隊 hands the seat to a member
 * (POST /api/guild/coach), so a fan with no guild is told that once, in one short line, above the join choices. Pure. */
export const COACH_HASH = '#coach';
export const COACH_NOTE = '總教練由領隊交棒：先加入一支球團，領隊把總教練交給你。';
export const coachNote = (hash, hasGuild) => (hash === COACH_HASH && !hasGuild ? COACH_NOTE : '');
