/* #1093 part 6: the 覺醒 row on 我的球員 links to the public odds page (odds.html). Fails when
 *   - the row has no link to odds.html, or the link target file does not exist;
 *   - a player past ROLL_LAST_AGE (no row) or without effort still prints the link;
 *   - the row prints a potential number. Usage: node tests/roll_odds_link.check.mjs */
import { existsSync } from 'node:fs';
import { rollRow, ODDS_LINK } from '../ui/site/me.js';
import { ROLL_LAST_AGE } from '../league/training.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const html = rollRow({ age: 20, effort: 9 });
if (!html.includes('href="odds.html"')) bad('覺醒 row has no link to odds.html');
if (!html.includes(ODDS_LINK[0])) bad('link text missing');
if (!existsSync(new URL('../odds.html', import.meta.url))) bad('odds.html does not exist');
if (!html.includes('9 / 14')) bad('progress must still read 9 / 14');
if (/潛力|potential/i.test(html)) bad('row must not show potential');
if (rollRow({ age: ROLL_LAST_AGE, effort: 9 }) !== '') bad('no row (so no link) from ROLL_LAST_AGE');
if (rollRow({ age: 20 }) !== '') bad('no row without effort');
console.log('roll_odds_link ok');
