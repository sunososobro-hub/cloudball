/* #1093 part 4: the 覺醒 reveal on 我的球員 shows each win once, not again after a reload, and never a potential number.
 * Runs ui/site/me.js `view` on a fake player and the same seen-store steps as ui/site-page.js `draw` on a fake localStorage. Usage: node tests/roll_reveal.check.mjs */
import { existsSync } from 'node:fs';
import { view, winText, unseenWins, lastRoll, historyBox, SEEN_KEY, ODDS_PAGE, ODDS_LINK } from '../ui/site/me.js';
import { mergeCreated } from '../ui/site/shared.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const rolls = [{ k: 1, won: 0, jack: false, name: 'pow' }, { k: 2, won: 3, jack: false, name: 'pow' }, { k: 3, won: 19, jack: true, name: 'con' }, { k: 4, won: 2, jack: false, name: null }];
const mk = rs => ({ players: { p1: { name: 'A', role: 'B', age: 20, overall: 50, tier: 3, team: null, place: 'free', pos: 'C', effort: 9, lift: 2, rolls: rs } } });
if (winText(rolls[1]) !== '長打覺醒 +3') bad(`named win text: ${winText(rolls[1])}`);
if (winText(rolls[2]) !== '大覺醒 +19') bad(`jackpot text: ${winText(rolls[2])}`);
if (winText(rolls[3]) !== '覺醒！+2') bad(`unnamed win text: ${winText(rolls[3])}`);
/* a fake browser: the same steps as site-page.js draw() */
const ls = new Map(), store = { load: k => ls.get(k) ?? null, save: (k, v) => ls.set(k, v) };
const draw = d => {
  const p = d.players.p1, seenK = Number(store.load(SEEN_KEY + 'p1'));
  d.rollSeen = Number.isFinite(seenK) ? seenK : 0;
  const html = view(d, 'p1');
  if (lastRoll(p) > d.rollSeen) { d.rollSeen = lastRoll(p); store.save(SEEN_KEY + 'p1', String(d.rollSeen)); }
  return html;
};
const first = draw(mk(rolls));
if (!first.includes('class="reveal"') || !first.includes('長打覺醒 +3') || !first.includes('大覺醒 +19') || !first.includes('覺醒！+2')) bad('first visit must show every win');
if (first.includes('+0')) bad('a lost roll must not show');
if (!first.includes(' 9 / 14 <a class="odds-link"')) bad('progress 9 / 14 at 9 effort days');
/* #1093 part 6: the 覺醒 row links the public odds page, and that page exists */
if (!first.includes(`<a class="odds-link" href="${ODDS_PAGE}">${ODDS_LINK}</a></dd>`)) bad('the 覺醒 row must link the odds page');
if (!existsSync(new URL(`../${ODDS_PAGE}`, import.meta.url))) bad(`${ODDS_PAGE} is missing`);
const reload = draw(mk(rolls));
if (reload.includes('class="reveal"')) bad('a reload must not show the reveal again');
const next = draw(mk([...rolls, { k: 5, won: 1, jack: false, name: 'spd' }]));
const rev = s => (s.match(/<p class="reveal"[^>]*>.*?<\/p>/) || [''])[0];
if (!rev(next).includes('速度覺醒 +1') || rev(next).includes('長打覺醒')) bad('only the new win shows');
if (unseenWins(mk(rolls).players.p1, 4).length !== 0) bad('seen = newest k hides all');
if (view(mk([]), 'p1').includes('class="reveal"') || view(mk(undefined), 'p1').includes('class="reveal"')) bad('no rolls, no reveal');
if (/潛力|pot\b/.test(first)) bad('page prints the potential');
/* #1093 part 5: the 覺醒紀錄 lists every win, oldest first, also after the reveal was seen; no lost roll, no potential */
const hist = s => (s.match(/<section class="roll-log">.*?<\/section>/) || [''])[0];
const h = hist(reload);
if (!h.includes('覺醒紀錄')) bad('the history must stay after a reload');
const items = [...h.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]);
if (JSON.stringify(items) !== JSON.stringify(['第 2 抽　長打覺醒 +3', '第 3 抽　大覺醒 +19', '第 4 抽　覺醒！+2'])) bad(`history rows: ${JSON.stringify(items)}`);
if (!hist(draw(mk([{ k: 5, won: 1, jack: false, name: 'spd' }, ...rolls]))).endsWith('第 5 抽　速度覺醒 +1</li></ol></section>')) bad('history must be oldest first');
if (historyBox(mk([rolls[0]]).players.p1) !== '' || historyBox(mk(undefined).players.p1) !== '') bad('no win, no history');
/* the public player keeps the wins (k, won, jack, name) and nothing else of the roll */
const merged = mergeCreated({ players: {} }, { 'p9': { player: { name: 'B', num: 1, age: 20, role: 'B', pos: 'C', hand: 'R', rolls: [{ k: 1, won: 2, jack: false, name: 'con', secret: 7 }] }, ratings: { ovr: 50, con: 50 } } });
const got = merged.players && merged.players.p9;
if (got && JSON.stringify(got.rolls) !== JSON.stringify([{ k: 1, won: 2, jack: false, name: 'con' }])) bad(`mergeCreated rolls: ${JSON.stringify(got.rolls)}`);
console.log('roll_reveal ok: wins show once, not after a reload, history lists every win, no potential');
