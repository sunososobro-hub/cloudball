/* #1299 part d2: 「看覺醒」. A counted 友誼賽's clip link is kept under his growth day + game number (ui/roll_clip.js), the same
 * { day, n } league/growth.js rollGame puts on a roll; 我的球員 (ui/site/me.js view) links a win to it, and only then.
 * Builds a real 友誼賽 link (league/practice_guild.js practiceLink) and runs the clip id play.html uses. Usage: node tests/roll_clip.check.mjs */
import { CLIPS_KEY, CLIPS_KEEP_DAYS, growthDayAt, gameClip, keepClip, rollClip, readBook } from '../ui/roll_clip.js';
import { view, historyBox, revealBox, CLIP_BTN } from '../ui/site/me.js';
import { mergeCreated } from '../ui/site/shared.js';
import { practiceLink, memberSeatId } from '../league/practice_guild.js';
import { HL_CLIP_PARAM } from '../render/pa_start.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const DAY = 86400000;

/* growth day = the server's whole days since creation */
if (growthDayAt(1000, 1000) !== 0 || growthDayAt(1000, 1000 + DAY - 1) !== 0 || growthDayAt(1000, 1000 + 3 * DAY) !== 3) bad('growthDayAt whole days');
if (growthDayAt(null, 5) !== null || growthDayAt(5, NaN) !== null) bad('growthDayAt bad input = null');

/* a real guild 友誼賽 link: the clip names his seat, the same id play.html builds from x / m / me */
import { ROSTERS } from '../league/players.js';
const members = [
  { player: { name: 'Ann Tester', kind: 'bat', pos: ROSTERS[1].bat[3].pos, ovr: 77 } },
  { player: { name: 'Bo Tester', kind: 'pit', pos: 'SP', ovr: 70 } },
  { player: { name: 'Cy Tester', kind: 'bat', pos: ROSTERS[1].bat[5].pos, ovr: 60 } },
];
const made = practiceLink({ members, base: 1, opp: 2, sp: 1, seed: 7, commit: 'a'.repeat(40) });
if (!made || typeof made.link !== 'string' || !made.link.includes('x=')) bad(`practiceLink: ${JSON.stringify(made)}`);
{
  const href = `${made.link}&me=2`, q = new URLSearchParams(href.split('?')[1]), id = memberSeatId(q.get('x'), q.get('m'), '2');
  const clip = gameClip(href, 2);
  if (!id || !clip.endsWith(`&${HL_CLIP_PARAM}=${encodeURIComponent(id)}`) || !clip.startsWith(href)) bad(`clip link names his seat: ${clip}`);
  if (gameClip(href, 99) !== '' || gameClip('', 0) !== '') bad('no seat / no link = no clip');
  const book = keepClip({}, 4, 2, clip);
  if (rollClip(book, { k: 1, won: 2, game: { day: 4, n: 2 } }) !== clip) bad(`kept clip found by the roll game key: ${clip}`);
}

/* the book: keep, find, drop old days, refuse junk */
const A = 'play.html?x=1-2-0-0-5&m=0~a&me=0&hl=practice-1%3A0', B = 'play.html?x=1-2-0-0-6&m=0~a&me=0&hl=practice-1%3A0';
let book = keepClip({}, 10, 1, A);
book = keepClip(book, 10, 3, B);
if (rollClip(book, { game: { day: 10, n: 1 } }) !== A || rollClip(book, { game: { day: 10, n: 3 } }) !== B) bad('two games of one day');
if (rollClip(book, { game: { day: 10, n: 2 } }) !== '' || rollClip(book, { game: { day: 9, n: 1 } }) !== '') bad('a game not kept = no link');
if (rollClip(book, { k: 1, won: 3 }) !== '' || rollClip(book, null) !== '') bad('a roll without game (old row) = no link');
const later = keepClip(book, 10 + CLIPS_KEEP_DAYS + 1, 1, A);
if (later[10] || !later[10 + CLIPS_KEEP_DAYS + 1]) bad('days older than CLIPS_KEEP_DAYS are dropped');
if (keepClip(book, 10, 2, 'javascript:alert(1)') !== book || keepClip(book, -1, 1, A) !== book || keepClip(book, 10, 0, A) !== book) bad('junk input leaves the book');
if (rollClip({ 10: { 1: 'https://evil.example/x' } }, { game: { day: 10, n: 1 } }) !== '') bad('a stored non play.html href is never linked');
if (JSON.stringify(readBook('nope')) !== '{}' || JSON.stringify(readBook(null)) !== '{}' || JSON.stringify(readBook('[1]')) !== '{}') bad('readBook bad text = {}');
if (rollClip(readBook(JSON.stringify(book)), { game: { day: 10, n: 3 } }) !== B) bad('book survives a JSON round trip');
if (!CLIPS_KEY.startsWith('cloudball.')) bad('key prefix');

/* the site row keeps the roll's game key (mergeCreated), and 我的球員 links a win to its kept clip */
const created = { id: 'p1', name: 'A', role: null, pos: 'C', age: 20, train: { con: 50 }, effort: 9, lift: 2,
  rolls: [{ k: 1, won: 2, jack: false, name: 'pow', game: { day: 10, n: 1 } }, { k: 2, won: 0, jack: false, name: 'pow', game: { day: 10, n: 3 } }, { k: 3, won: 1, jack: false, name: 'con' }] };
const row = mergeCreated({ players: {} }, [{ id: 'p1', player: created, ratings: { ovr: 50, con: 50 } }]).players.p1;
if (!row || !Array.isArray(row.rolls)) bad('mergeCreated keeps the rolls');
if (!row.rolls[0].game || row.rolls[0].game.day !== 10 || row.rolls[0].game.n !== 1 || 'game' in row.rolls[2]) bad(`mergeCreated keeps { day, n } only where present: ${JSON.stringify(row.rolls)}`);
const p = { name: 'A', role: 'B', age: 20, overall: 50, tier: 3, team: null, place: 'free', pos: 'C', effort: 9, lift: 2, rolls: created.rolls };
const hist = historyBox(p, book);
if (!hist.includes(`href="${A.replace(/&/g, '&amp;')}"`) || (hist.match(new RegExp(CLIP_BTN, 'g')) || []).length !== 1) bad(`history links only the kept win: ${hist}`);
if (historyBox(p, {}).includes(CLIP_BTN) || historyBox(p).includes(CLIP_BTN)) bad('no kept clips = no button');
if (!revealBox(p, 0, book).includes(CLIP_BTN) || revealBox(p, 3, book) !== '') bad('reveal carries the button, seen wins none');
const page = view({ players: { p1: p }, rollSeen: 0, rollClips: book }, 'p1');
if ((page.match(new RegExp(CLIP_BTN, 'g')) || []).length !== 2) bad('我的球員: reveal + 覺醒紀錄 each link the kept win');
if (view({ players: { p1: p }, rollSeen: 0 }, 'p1').includes(CLIP_BTN)) bad('我的球員 without a book has no button');
console.log('roll_clip: ok');
