/* #1392 part 2: the 創教練 door lands on guild.html#coach; a guildless fan gets the one-line 交棒 note, nobody else does. */
import { coachNote, COACH_NOTE, COACH_HASH } from '../ui/guild_coach.js';
import { view, DOOR_COACH, GUILD_PAGE } from '../ui/site/me.js';
let bad = 0; const fail = m => { console.log('FAIL', m); bad++; };
if (coachNote(COACH_HASH, false) !== COACH_NOTE) fail('note missing for a guildless fan on #coach');
if (coachNote(COACH_HASH, true) !== '') fail('a fan with a guild must not get the note');
if (coachNote('', false) !== '' || coachNote('#x', false) !== '') fail('note only on #coach');
if (!COACH_NOTE.includes('領隊') || !COACH_NOTE.includes('總教練')) fail('note must name 領隊 and 總教練');
const html = view({ players: {} }, null);
if (html.includes(`href="${GUILD_PAGE}${COACH_HASH}"`) || html.includes(DOOR_COACH[0])) fail('我的 empty state must not show the 創教練 door (MVP, owner 2026-12-06)');
console.log(bad ? 'guild_coach: FAIL' : 'guild_coach: ok'); process.exit(bad ? 1 : 0);
