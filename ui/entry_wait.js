/* play.html entry card for a 熱身賽 night that is not over yet (#1632). Pure: gate in, texts and links out (the page fills the DOM).
 *   waitCard(gate)  null unless gate.state is 'tonight' / 'later' (league/hero_game.js entryGate), else
 *     { line, links: [{ href, text, go }] }   line = whose night and when its replay opens (Taipei); links = last night's replay
 *                                             (only when a night has been played) and the demo game under its own name. */
import { trialUrl, parseTrial } from '../league/trial_games.js';

export const DEMO_HREF = 'play.html', DEMO_TEXT = '看示範賽', LAST_TEXT = '看昨晚的重播';
const md = s => String(s).replace('-', '/');

export function waitCard(gate) {
  if (!gate || (gate.state !== 'tonight' && gate.state !== 'later')) return null;
  const last = parseTrial(gate.last), links = [];
  if (last) links.push({ href: trialUrl(last.day, last.slot), text: LAST_TEXT, go: true });
  links.push({ href: DEMO_HREF, text: DEMO_TEXT, go: !last });
  return { line: `${gate.state === 'tonight' ? '今晚 ' : ''}${md(gate.date)} 的比賽還沒打完，${md(gate.opens)} 00:00 開放重播`, links };
}

/* #1632: the line that names the game on screen: the entry card and the in-game tag (any gate with a date and both teams).
 *   gameLine(gate, nameOf)  'MM/DD 客隊 VS 主隊' (nameOf = team id -> name, falls back to the id); '' for an unknown gate. */
export function gameLine(gate, nameOf = id => id) {
  if (!gate || !gate.date || !gate.away || !gate.home) return '';
  return `${md(gate.date)} ${nameOf(gate.away)} VS ${nameOf(gate.home)}`;
}

/* #1632: the demo game (the locked 2026-11-21 replay, seed #704) under its own honest label on a bare play.html (no t= / f= / x=).
 *   demoLine(nameA, nameB)  '示範賽 11/21 客隊 VS 主隊'. */
export const DEMO_DATE = '2026-11-21';
export const demoLine = (a, b) => `示範賽 ${md(DEMO_DATE.slice(5))} ${a} VS ${b}`;
