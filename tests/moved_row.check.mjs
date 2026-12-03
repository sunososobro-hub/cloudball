/* #1299 part e: the 友誼賽 "what moved" row (ui/moved_row.js): 汗水 bar, 球團賽 spot, 一軍 queue, for a 二軍 player, a guildless player
 * and a guild member. Fails when the spot is not read from the saved batting order / starter, a member outside the lineup is not 替補,
 * the 汗水 item is missing or not capped, or an item is a sentence instead of an icon + a few characters. Usage: node tests/moved_row.check.mjs */
import { mySpot, movedItems, ICONS } from '../ui/moved_row.js';
import { STATUS } from '../league/callup.js';
const bad = m => { console.error('FAIL', m); process.exit(1); };
const m = name => ({ member: name ? { name, ovr: 50, pos: 'SS' } : null });
const seats = { bat: [m('A'), m(null), m('Me'), m('B'), m(null), m(null), m(null), m(null), m(null)], sp: [m('P1'), m('P2'), m(null), m(null), m(null)] };
const order = [3, 2, 0, 1, 4, 5, 6, 7, 8];   /* seat 3 bats 1st, seat 2 (Me) bats 2nd */
if (JSON.stringify(mySpot(seats, order, 0, 'Me')) !== '{"bat":2}') bad(`batting order not read: ${JSON.stringify(mySpot(seats, order, 0, 'Me'))}`);
if (JSON.stringify(mySpot(seats, undefined, 0, 'Me')) !== '{"bat":3}') bad('no saved order must mean seat order');
if (JSON.stringify(mySpot(seats, order, 1, 'P2')) !== '{"sp":true}' || JSON.stringify(mySpot(seats, order, 0, 'P2')) !== '{"rot":2}') bad('starter / rotation slot');
if (JSON.stringify(mySpot(seats, order, 0, 'Nobody')) !== '{"bench":true}') bad('a member outside the lineup must be 替補');
if (mySpot(null, order, 0, 'Me') !== null || mySpot(seats, order, 0, '') !== null) bad('no seats / no name = no spot');
const keys = items => items.map(i => i.key).join();
/* guildless 自由市場 player: only 汗水 */
const free = movedItems({ sweat: 1, full: 3 });
if (keys(free) !== 'sweat' || free[0].text !== '1／3' || free[0].on || free[0].bar.value !== 1) bad(`guildless: ${JSON.stringify(free)}`);
/* 二軍 player waiting, not in a guild lineup */
const farm = movedItems({ sweat: 5, full: 3, callup: { status: STATUS.wait, queue: 4 } });
if (keys(farm) !== 'sweat,callup' || farm[0].text !== '3／3' || !farm[0].on || farm[1].text !== '#4' || farm[1].on) bad(`二軍: ${JSON.stringify(farm)}`);
/* guild member on the bench, and a starter who is 一軍 */
const bench = movedItems({ sweat: 0, full: 3, spot: { bench: true } }), star = movedItems({ sweat: 2, full: 3, spot: { bat: 4 }, callup: { status: STATUS.up } });
if (keys(bench) !== 'sweat,spot' || bench[1].ico !== ICONS.bench || bench[1].on) bad(`bench: ${JSON.stringify(bench)}`);
if (keys(star) !== 'sweat,spot,callup' || star[1].text !== '第4棒' || !star[1].on || star[2].text !== STATUS.up || !star[2].on) bad(`starter: ${JSON.stringify(star)}`);
if (movedItems({ full: 3, spot: { sp: true } })[1].text !== '先發' || movedItems({ full: 3, spot: { rot: 3 } })[1].text !== '輪值3') bad('pitcher spot text');
for (const it of [...free, ...farm, ...bench, ...star]) if ([...it.text].length > 4 || !it.ico) bad(`item must be an icon + a few characters: ${JSON.stringify(it)}`);
console.log('moved_row ok');
