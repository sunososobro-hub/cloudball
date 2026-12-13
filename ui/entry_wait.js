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
