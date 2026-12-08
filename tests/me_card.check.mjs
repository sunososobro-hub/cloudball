/* #1450 part 3: 我的 draws the player as a ball card (layer one: 綜合 bar + ability bars) and keeps the numbers, stats and switch behind 細節 (layer two).
 * Usage: node tests/me_card.check.mjs */
import { view, OVR_LO, OVR_HI, MORE_LABEL } from '../ui/site/me.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const players = { a: { name: '甲', role: 'B', age: 22, overall: 60, tier: 3, team: null, place: 'free', pos: 'C', abilities: { con: 70, pow: 55, eye: 40, spd: 85, arm: 60, pot: 99 } },
  b: { name: '乙', role: 'B', age: 22, overall: 200, tier: 3, team: null, place: 'free', pos: 'C', abilities: {} } };
const d = { players, teams: [] };
const h = view(d, 'a'), card = h.slice(h.indexOf('class="ballcard"'), h.indexOf('<details'));
if (!card || h.indexOf('ballcard') > h.indexOf('<dl>')) bad('the ball card must come before the numbers table');
const w = (OVR_HI - OVR_LO) ? Math.round(100 * (60 - OVR_LO) / (OVR_HI - OVR_LO)) : -1;
if (!card.includes(`class="obar"`) || !card.includes(`style="width:${w}%"`)) bad(`綜合 60 must draw ${w}% on the ${OVR_LO}-${OVR_HI} scale`);
if ((card.match(/class="abar"/g) || []).length !== 5 || card.includes('潛力') || /99/.test(card)) bad('five ability bars, and the potential (pot) is never shown');
if (!card.includes('style="width:85%"')) bad('an ability bar is on the 1-100 scale');
const dl = h.slice(h.indexOf('<details')); if (!dl.includes(MORE_LABEL) || !dl.includes('<dl>') || !dl.includes('data-act="switch"')) bad('the numbers table and 換球員 / 解約 live in the closed 細節');
if (/<details[^>]* open/.test(h)) bad('layer two starts closed');
if (!view(d, 'b').includes('style="width:100%"') || view(d, 'b').includes('bc-abil')) bad('a number past the scale is clamped; no abilities = no ability list');
console.log('me_card ok');
