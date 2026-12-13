/* #1449 part 1 (F1 / F2): the 我的 tab leads a new player straight to 友誼賽. Renders the real view: one 打友誼賽 link to guild.html#friendly,
 * placed before the player's numbers, and no 訓練 (九宮格) link. Usage: node tests/friendly_cta.check.mjs */
import { view } from '../ui/site/me.js';
import { FRIENDLY_HREF, FRIENDLY_CTA, FRIENDLY_ANCHOR } from '../ui/friendly_cta.js';
const problems = [], bad = m => problems.push(m);
const P = { b1: { name: 'A', role: 'B', age: 20, overall: 50, tier: 3, team: null, place: 'second', pos: 'SS' } };
for (const [label, d] of [['guildless', { players: P }], ['member', { players: P, myGuild: { id: 'g2', name: '紅雀團', lead: false } }]]) {
  const h = view(d, 'b1'), at = h.indexOf(`href="${FRIENDLY_HREF}"`);
  if (h.split(`href="${FRIENDLY_HREF}"`).length !== 2) bad(`${label}: exactly one 打友誼賽 link`);
  if (!h.includes(FRIENDLY_CTA)) bad(`${label}: the link says ${FRIENDLY_CTA}`);
  if (at < 0 || at > h.indexOf('<dl>')) bad(`${label}: 打友誼賽 comes before the player's numbers`);
  if (h.includes('#me/train') || />訓練</.test(h)) bad(`${label}: no 訓練 entry (F2)`);
}
if (view({ players: {} }, '').includes(FRIENDLY_HREF)) bad('no player: no 打友誼賽 link (nothing to play with)');
if (FRIENDLY_HREF !== `guild.html#${FRIENDLY_ANCHOR}`) bad('the link must land on the guild page block id');
if (problems.length) { for (const p of problems) console.error('FAIL', p); process.exit(1); }
console.log('friendly_cta: ok');
