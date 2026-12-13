/* Guard for the phone landscape hint (#299, ui/landhint.js). Fails when
 *   - desktop (not a coarse pointer) or a landscape phone gets any hint;
 *   - a portrait Android phone lacks the entry line with the 橫向 button, or the in-game chip, or the chip stays after dismissing;
 *   - an iPhone gets a button (it cannot lock orientation) or a text other than 「請把手機轉橫」;
 *   - the entry line can be dismissed away (it must show on every visit) or line and chip show together;
 *   - #1457 part b: one dismissal is not kept in the browser's storage (or a broken storage throws);
 *   - the portrait scorebug strip is not on the bottom edge, does not stay above a shown player bar, or a tap does not open / close it
 *     (and opens it outside portrait or while the layout editor is on).
 * Usage: node tests/landhint.check.mjs */
import { createRequire } from 'node:module';
const { decide, TEXT_LOCK, TEXT_ROTATE, wasDismissed, rememberDismiss, STRIP_MQ, bug } = createRequire(import.meta.url)('../ui/landhint.js');
const problems = [], bad = m => problems.push(m);
const phone = o => ({ coarse: true, portrait: true, ios: false, intro: false, dismissed: false, ...o });
const same = (name, got, want) => { for (const k in want) if (got[k] !== want[k]) bad(`${name}: ${k} is ${got[k]}, want ${want[k]}`) };

same('desktop intro', decide(phone({ coarse: false, intro: true })), { line: false, chip: false, button: false });
same('desktop playing', decide(phone({ coarse: false })), { line: false, chip: false, button: false });
same('landscape intro', decide(phone({ portrait: false, intro: true })), { line: false, chip: false });
same('landscape playing', decide(phone({ portrait: false })), { line: false, chip: false });
same('android intro', decide(phone({ intro: true })), { line: true, chip: false, button: true, text: TEXT_LOCK });
same('android playing', decide(phone()), { line: false, chip: true, button: true, text: TEXT_LOCK });
same('android dismissed', decide(phone({ dismissed: true })), { chip: false });
same('android intro ignores dismissed', decide(phone({ intro: true, dismissed: true })), { line: true });
same('iphone intro', decide(phone({ ios: true, intro: true })), { line: true, button: false, text: TEXT_ROTATE });
same('iphone playing', decide(phone({ ios: true })), { chip: true, button: false, text: TEXT_ROTATE });
if (TEXT_ROTATE !== '請把手機轉橫') bad('iphone text changed');
if (decide(undefined).line) bad('no env must show nothing');

/* sticky dismissal, through a fake Storage, and storages that throw or are missing */
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) } };
const st = mem();
if (wasDismissed(st)) bad('fresh storage must not be dismissed');
rememberDismiss(st);
if (!wasDismissed(st)) bad('dismissal not remembered');
same('android after a remembered dismissal', decide(phone({ dismissed: wasDismissed(st) })), { chip: false });
same('entry line after a remembered dismissal', decide(phone({ intro: true, dismissed: wasDismissed(st) })), { line: true });
const boom = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } };
try { if (wasDismissed(boom)) bad('throwing storage must read as not dismissed'); rememberDismiss(boom); wasDismissed(null); rememberDismiss(null) } catch (e) { bad('storage error escaped: ' + e.message) }

/* portrait scorebug strip */
if (!/portrait/.test(STRIP_MQ) || !/max-width:700px/.test(STRIP_MQ)) bad('strip query must be portrait phones only: ' + STRIP_MQ);
if (bug.bottom({ strip: true, playerShown: false, playerTop: 0, zoom: 1 }) !== 0) bad('strip must sit on the bottom edge');
if (bug.bottom({ strip: false, playerShown: false, playerTop: 0, zoom: 1 }) !== 20) bad('box keeps its 20 px gap');
if (bug.bottom({ strip: true, playerShown: true, playerTop: 120, zoom: 1 }) !== 128) bad('strip must stay above a shown player bar');
if (bug.bottom({ strip: false, playerShown: true, playerTop: 120, zoom: 0.8 }) !== 160) bad('bottom is in the zoomed px of the bug');
if (bug.tap({ strip: true, editing: false, full: false }) !== true) bad('a tap on the strip must open the fuller box');
if (bug.tap({ strip: true, editing: false, full: true }) !== false) bad('a second tap must close it');
if (bug.tap({ strip: false, editing: false, full: false }) !== false) bad('no fuller-box toggle outside portrait');
if (bug.tap({ strip: true, editing: true, full: false }) !== false) bad('no toggle while the layout editor is on');

if (problems.length) { console.error('landhint FAIL\n' + problems.map(p => ' - ' + p).join('\n')); process.exit(1) }
console.log('landhint ok (11 cases + sticky dismissal + bug strip)');
